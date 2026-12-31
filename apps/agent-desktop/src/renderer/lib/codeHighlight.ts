/**
 * Zero-dependency syntax highlighter and streaming markdown repair helper.
 * Emits semantic `.tok-*` token classes styled via CSS variables in `tokens.css` (zero raw hex).
 */

export type TokenKind = 'plain' | 'kw' | 'str' | 'num' | 'cm' | 'fn' | 'prop';

export interface CodeToken {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'def', 'default',
  'delete', 'elif', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'from',
  'function', 'if', 'import', 'in', 'interface', 'let', 'new', 'none', 'null', 'pass', 'private',
  'public', 'raise', 'return', 'select', 'where', 'group', 'order', 'by', 'limit', 'join', 'on',
  'insert', 'into', 'update', 'set', 'values', 'create', 'table', 'and', 'or', 'not', 'as',
  'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined',
  'var', 'void', 'while', 'with', 'yield',
]);

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\b[A-Za-z_$][\w$]*(?=\s*\()|\b[A-Za-z_$][\w$]*(?=\s*:)|\b[A-Za-z_$][\w$]*\b)/g;

/** Tokenizes a code snippet into lightweight semantic spans for syntax highlighting. */
export function tokenizeCode(code: string, lang = ''): CodeToken[] {
  if (!code) return [];
  const isJson = lang === 'json' || lang === 'jsonc';
  const tokens: CodeToken[] = [];
  let last = 0;

  for (let match = TOKEN_RE.exec(code); match; match = TOKEN_RE.exec(code)) {
    if (match.index > last) {
      tokens.push({ kind: 'plain', text: code.slice(last, match.index) });
    }
    const raw = match[0];
    let kind: TokenKind = 'plain';
    if (raw.startsWith('//') || raw.startsWith('/*') || raw.startsWith('--') || (!isJson && raw.startsWith('#'))) {
      kind = 'cm';
    } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) {
      const after = code.slice(match.index + raw.length).trimStart();
      kind = isJson && after.startsWith(':') ? 'prop' : 'str';
    } else if (/^\d/.test(raw)) {
      kind = 'num';
    } else if (KEYWORDS.has(raw.toLowerCase())) {
      kind = 'kw';
    } else if (code[match.index + raw.length] === '(' || /^\s*\(/.test(code.slice(match.index + raw.length, match.index + raw.length + 4))) {
      kind = 'fn';
    } else if (code[match.index + raw.length] === ':') {
      kind = 'prop';
    }
    tokens.push({ kind, text: raw });
    last = match.index + raw.length;
  }

  if (last < code.length) {
    tokens.push({ kind: 'plain', text: code.slice(last) });
  }
  TOKEN_RE.lastIndex = 0;
  return tokens;
}

/**
 * Stabilizes incomplete markdown emitted mid-stream (inspired by Hermes's `remend`):
 * - Auto-closes an unclosed triple-backtick code fence so the block renders cleanly while streaming.
 * - Trims dangling unmatched `**` at the tail so raw asterisks do not flash in Arabic prose.
 */
export function repairStreamingMarkdown(text: string): string {
  if (!text) return text;
  const fences = (text.match(/```/g) || []).length;
  if (fences % 2 === 1) {
    return `${text}\n\`\`\``;
  }
  const tail = text.slice(-40);
  if ((tail.match(/\*\*/g) || []).length % 2 === 1 && !tail.includes('`')) {
    return `${text}**`;
  }
  return text;
}
