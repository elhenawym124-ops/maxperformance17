'use strict';

/**
 * Pure-JS, zero-dependency CSS security sanitizer and AST-like rule scoper
 * for developer themes (`customCss`) and declarative custom blocks.
 */

const DEFAULT_MAX_CSS_BYTES = 32 * 1024;
const MAX_FIXED_Z_INDEX = 40;
const MAX_ANY_Z_INDEX = 900;

const FORBIDDEN_CSS_PATTERNS = [
  { re: /<\/?script/i, label: '<script tag' },
  { re: /<\/?style/i, label: '<style tag' },
  { re: /@import\b/i, label: '@import directive' },
  { re: /@charset\b/i, label: '@charset directive' },
  { re: /@namespace\b/i, label: '@namespace directive' },
  { re: /expression\s*\(/i, label: 'CSS expression()' },
  { re: /javascript\s*:/i, label: 'javascript: URI' },
  { re: /vbscript\s*:/i, label: 'vbscript: URI' },
  { re: /behavior\s*:/i, label: 'IE behavior directive' },
  { re: /-moz-binding\s*:/i, label: '-moz-binding directive' },
];

const BLOCKED_SELECTOR_PATTERNS = [
  { re: /storefront-preview-banner/i, label: 'preview banner selector' },
  { re: /data-storefront-page\s*=\s*["']?checkout/i, label: 'checkout page selector' },
  { re: /\b(iframe|script|object|embed)\b/i, label: 'unsafe element selector' },
];

/**
 * Decode CSS backslash escapes (e.g. `\6a ` -> `j`) so obfuscated
 * payloads cannot bypass security checks.
 */
function decodeCssEscapes(input) {
  return String(input || '').replace(
    /\\([0-9a-fA-F]{1,6})\s?|\\([^\r\n\f0-9a-fA-F])/g,
    (_m, hex, ch) => {
      if (ch) return ch;
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      return String.fromCodePoint(code);
    },
  );
}

/**
 * Strip CSS comments (`/* ... *\/`) while respecting quoted strings.
 */
function stripCssComments(input) {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < input.length) {
    const ch = input[i];
    const next = input[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < input.length) {
        out += input[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = input.indexOf('*/', i + 2);
      if (end === -1) {
        return { error: 'Unclosed CSS comment.', css: '' };
      }
      i = end + 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  if (quote) {
    return { error: 'Unclosed CSS string literal.', css: '' };
  }
  return { error: null, css: out };
}

function isSafeCssAssetUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.includes('..') || /\s/.test(trimmed)) return false;
  const decoded = decodeCssEscapes(trimmed).toLowerCase();
  if (/javascript:|vbscript:|data:/i.test(decoded)) return false;
  return trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/');
}

function splitTopLevel(text, separator) {
  const parts = [];
  let cur = '';
  let quote = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && i + 1 < text.length) {
        cur += text[i + 1];
        i += 1;
        continue;
      }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;

    if (ch === separator && parenDepth === 0 && bracketDepth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/**
 * Parse CSS into top-level nodes (`rule` or `atrule`) with balanced `{ ... }` blocks.
 */
function parseCssBlocks(cssText) {
  const nodes = [];
  let i = 0;
  const len = cssText.length;

  const readUntilBlockOrSemi = () => {
    let buf = '';
    let quote = '';
    while (i < len) {
      const ch = cssText[i];
      if (quote) {
        buf += ch;
        if (ch === '\\' && i + 1 < len) {
          buf += cssText[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = '';
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
        i += 1;
        continue;
      }
      if (ch === '{' || ch === ';' || ch === '}') {
        return { header: buf.trim(), delimiter: ch };
      }
      buf += ch;
      i += 1;
    }
    return { header: buf.trim(), delimiter: '' };
  };

  const readBalancedBlock = () => {
    // Assumes cssText[i] === '{'
    i += 1;
    let depth = 1;
    let buf = '';
    let quote = '';
    while (i < len && depth > 0) {
      const ch = cssText[i];
      if (quote) {
        buf += ch;
        if (ch === '\\' && i + 1 < len) {
          buf += cssText[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = '';
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
        i += 1;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;

      if (depth > 0) {
        buf += ch;
      }
      i += 1;
    }
    if (depth !== 0) {
      return { error: 'Unbalanced "{" in CSS.', body: '' };
    }
    return { error: null, body: buf };
  };

  while (i < len) {
    while (i < len && /\s/.test(cssText[i])) i += 1;
    if (i >= len) break;

    const { header, delimiter } = readUntilBlockOrSemi();
    if (delimiter === '}') {
      return { error: 'Unexpected "}" in CSS.', nodes: [] };
    }
    if (!header && !delimiter) break;
    if (delimiter === ';') {
      i += 1;
      if (header.startsWith('@')) {
        nodes.push({ type: 'atrule', prelude: header, block: null });
      }
      continue;
    }
    if (delimiter === '{') {
      const block = readBalancedBlock();
      if (block.error) return { error: block.error, nodes: [] };
      if (header.startsWith('@')) {
        nodes.push({ type: 'atrule', prelude: header, block: block.body });
      } else {
        nodes.push({ type: 'rule', selector: header, declarations: block.body });
      }
      continue;
    }
    if (header) {
      return { error: 'Incomplete CSS rule missing "{ ... }".', nodes: [] };
    }
  }

  return { error: null, nodes };
}

function validateDeclarations(declarationsText, errors) {
  const decls = splitTopLevel(declarationsText, ';');
  let hasFixed = false;
  let zIndexVal = null;

  for (const decl of decls) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decodeCssEscapes(decl.slice(0, colonIdx)).trim().toLowerCase();
    const val = decodeCssEscapes(decl.slice(colonIdx + 1)).trim();

    if (prop === 'position' && /^fixed\b/i.test(val)) {
      hasFixed = true;
    }
    if (prop === 'z-index') {
      const num = Number.parseInt(val, 10);
      if (Number.isFinite(num)) {
        zIndexVal = num;
        if (num > MAX_ANY_Z_INDEX) {
          errors.push(`Security: z-index (${num}) exceeds maximum allowed (${MAX_ANY_Z_INDEX}) in customCss.`);
        }
      }
    }
  }

  if (hasFixed && zIndexVal !== null && zIndexVal > MAX_FIXED_Z_INDEX) {
    errors.push(
      `Security: position: fixed with z-index (${zIndexVal}) > ${MAX_FIXED_Z_INDEX} is blocked in customCss.`,
    );
  }
}

function scopeSelector(rawSelector, scopePrefix, errors) {
  const parts = splitTopLevel(rawSelector, ',');
  const scoped = [];

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const decoded = decodeCssEscapes(trimmed);

    for (const { re, label } of BLOCKED_SELECTOR_PATTERNS) {
      if (re.test(decoded)) {
        errors.push(`Security: ${label} is not allowed in customCss.`);
      }
    }

    if (/^(:root|html|body)$/i.test(trimmed)) {
      scoped.push(scopePrefix);
    } else if (/^(:root|html|body)\s+/i.test(trimmed)) {
      scoped.push(trimmed.replace(/^(:root|html|body)\s+/i, `${scopePrefix} `));
    } else if (trimmed.startsWith(scopePrefix)) {
      scoped.push(trimmed);
    } else {
      scoped.push(`${scopePrefix} ${trimmed}`);
    }
  }

  return scoped.join(', ');
}

function processCssNodes(cssText, scopePrefix, errors) {
  const parsed = parseCssBlocks(cssText);
  if (parsed.error) {
    errors.push(`Invalid CSS syntax: ${parsed.error}`);
    return '';
  }

  const out = [];
  for (const node of parsed.nodes) {
    if (node.type === 'atrule') {
      const lowerPrelude = decodeCssEscapes(node.prelude).toLowerCase();
      if (/^@(import|charset|namespace)\b/.test(lowerPrelude)) {
        errors.push(`Security: ${node.prelude.split(/\s+/)[0]} directive is not allowed in customCss.`);
        continue;
      }
      if (node.block === null) {
        out.push(`${node.prelude};`);
        continue;
      }
      if (/^@(-webkit-)?keyframes\b/.test(lowerPrelude)) {
        const innerParsed = parseCssBlocks(node.block);
        if (innerParsed.error) {
          errors.push(`Invalid @keyframes syntax: ${innerParsed.error}`);
          continue;
        }
        const safeFrames = [];
        for (const frameNode of innerParsed.nodes) {
          if (frameNode.type !== 'rule') continue;
          validateDeclarations(frameNode.declarations, errors);
          if (frameNode.declarations.trim()) {
            safeFrames.push(`${frameNode.selector} { ${frameNode.declarations.trim()} }`);
          }
        }
        if (safeFrames.length > 0) {
          out.push(`${node.prelude} { ${safeFrames.join(' ')} }`);
        }
        continue;
      }
      const innerCss = processCssNodes(node.block, scopePrefix, errors);
      if (innerCss) {
        out.push(`${node.prelude} { ${innerCss} }`);
      }
      continue;
    }

    validateDeclarations(node.declarations, errors);
    const scopedSelector = scopeSelector(node.selector, scopePrefix, errors);
    if (scopedSelector && node.declarations.trim()) {
      out.push(`${scopedSelector} { ${node.declarations.trim()} }`);
    }
  }

  return out.join('\n');
}

function buildThemeCssScope(themeSlug) {
  const slug = String(themeSlug || '').trim();
  if (slug && /^[a-z0-9][a-z0-9-]{0,120}$/i.test(slug)) {
    return `.storefront-shell[data-storefront-theme="${slug}"]`;
  }
  return '.storefront-shell';
}

function sanitizeAndScopeCss(rawCss, options = {}) {
  if (rawCss === undefined || rawCss === null || rawCss === '') {
    return { valid: true, errors: [], css: '' };
  }
  if (typeof rawCss !== 'string') {
    return { valid: false, errors: ['Theme "customCss" must be a string.'], css: '' };
  }

  const maxBytes = Number(options.maxBytes) || DEFAULT_MAX_CSS_BYTES;
  const trimmed = rawCss.trim();
  if (!trimmed) {
    return { valid: true, errors: [], css: '' };
  }

  const errors = [];
  if (Buffer.byteLength(trimmed, 'utf8') > maxBytes) {
    errors.push(`Theme "customCss" exceeds maximum size (${Math.round(maxBytes / 1024)}KB).`);
  }

  const stripped = stripCssComments(trimmed);
  if (stripped.error) {
    errors.push(`Invalid CSS syntax: ${stripped.error}`);
    return { valid: false, errors, css: '' };
  }

  const decodedForScan = decodeCssEscapes(stripped.css);
  for (const { re, label } of FORBIDDEN_CSS_PATTERNS) {
    if (re.test(decodedForScan) || re.test(stripped.css)) {
      errors.push(`Security: ${label} is not allowed in "customCss".`);
    }
  }

  const urlMatches = decodedForScan.match(/url\s*\(([^)]*)\)/gi) || [];
  for (const match of urlMatches) {
    const inner = match
      .replace(/^url\s*\(/i, '')
      .replace(/\)$/, '')
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (inner && !isSafeCssAssetUrl(inner)) {
      errors.push(
        `Security: external or unsafe url() "${inner.slice(0, 80)}" is blocked in "customCss" (only /uploads/ or /assets/ allowed).`,
      );
    }
  }

  const scopePrefix = options.scopeSelector || buildThemeCssScope(options.themeId);
  const scopedCss = processCssNodes(stripped.css, scopePrefix, errors);

  return {
    valid: errors.length === 0,
    errors: Array.from(new Set(errors)),
    css: errors.length === 0 ? scopedCss : '',
  };
}

module.exports = {
  sanitizeAndScopeCss,
  buildThemeCssScope,
  decodeCssEscapes,
  isSafeCssAssetUrl,
  DEFAULT_MAX_CSS_BYTES,
};
