import DOMPurify from 'dompurify';

interface PurifierInstance {
  sanitize: (source: string, config?: Record<string, unknown>) => string;
  addHook?: (hookName: string, cb: (node: Element, data: any) => void) => void;
  removeHook?: (hookName: string) => void;
}

const ALLOWED_TAGS = [
  'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'nav',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'span', 'strong', 'em', 'b', 'i', 'u', 'small', 'mark', 'br', 'hr',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'a', 'img', 'figure', 'figcaption', 'picture', 'source',
  'blockquote', 'code', 'pre',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'button',
];

const FORBID_TAGS = [
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed',
  'applet', 'form', 'input', 'textarea', 'select', 'option',
  'svg', 'math', 'meta', 'link', 'base', 'template', 'slot',
];

const ALLOWED_ATTR = [
  'class', 'id', 'dir', 'lang', 'role', 'title', 'alt',
  'href', 'target', 'rel', 'src', 'srcset', 'sizes', 'width', 'height',
  'loading', 'decoding', 'type',
  'aria-label', 'aria-hidden', 'aria-expanded', 'aria-controls',
  'data-block-action', 'data-testid',
];

const FORBID_ATTR = [
  'style', 'srcdoc', 'formaction', 'xlink:href', 'xmlns',
];

const resolvePurifier = (): PurifierInstance | null => {
  if (typeof DOMPurify?.sanitize === 'function') {
    return DOMPurify as unknown as PurifierInstance;
  }
  if (typeof DOMPurify === 'function' && typeof window !== 'undefined') {
    return (DOMPurify as unknown as (win: Window) => PurifierInstance)(window);
  }
  const defaultExport = (DOMPurify as unknown as { default?: unknown })?.default;
  if (defaultExport && typeof (defaultExport as PurifierInstance).sanitize === 'function') {
    return defaultExport as PurifierInstance;
  }
  if (typeof defaultExport === 'function' && typeof window !== 'undefined') {
    return (defaultExport as (win: Window) => PurifierInstance)(window);
  }
  return null;
};

export const isSafeDeveloperHrefOrSrc = (rawUrl: string): boolean => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 600 || /\s/.test(trimmed) || trimmed.includes('..')) {
    return false;
  }
  if (/^(javascript|vbscript|data):/i.test(trimmed)) {
    return false;
  }
  return (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    /^https:\/\//i.test(trimmed)
  );
};

/**
 * Strict Fail-Closed HTML sanitizer for external developer Declarative Blocks.
 * Returns `""` if DOMPurify is unavailable or throws.
 */
export const sanitizeDeveloperBlockHtml = (html?: string | null): string => {
  if (typeof html !== 'string' || !html.trim()) {
    return '';
  }

  try {
    const purifier = resolvePurifier();
    if (!purifier || typeof purifier.sanitize !== 'function') {
      return '';
    }

    const cleaned = purifier.sanitize(html, {
      ALLOWED_TAGS,
      FORBID_TAGS,
      ALLOWED_ATTR,
      FORBID_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_UNKNOWN_PROTOCOLS: false,
      RETURN_TRUSTED_TYPE: false,
    });

    if (typeof document === 'undefined') {
      return cleaned;
    }

    const template = document.createElement('template');
    template.innerHTML = cleaned;
    const elements = template.content.querySelectorAll('a, img, source, button');
    elements.forEach((el) => {
      if (el.tagName === 'BUTTON') {
        el.setAttribute('type', 'button');
      }
      for (const attrName of ['href', 'src', 'srcset']) {
        const val = el.getAttribute(attrName);
        if (val !== null && !isSafeDeveloperHrefOrSrc(val.split(/\s+/)[0] || '')) {
          el.removeAttribute(attrName);
        }
      }
      if (el.tagName === 'A' && el.getAttribute('target') === '_blank') {
        el.setAttribute('rel', 'noopener noreferrer');
      }
    });

    return template.innerHTML;
  } catch {
    return '';
  }
};
