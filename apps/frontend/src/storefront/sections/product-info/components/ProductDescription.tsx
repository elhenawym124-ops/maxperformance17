import React, { useMemo } from 'react';
import { buildOptimizedStorefrontImageUrl } from '../../../utils/productImages';
import { sanitizeStorefrontHtml } from '../../../utils/html';

const IMG_TAG_REGEX = /<img\b([^>]*?)(\/?)>/gi;
const SRC_ATTR_REGEX = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
const BLOCK_HTML_TAG_REGEX = /<\s*(?:p|div|ul|ol|li|h[1-6]|br|table|blockquote|section|article|img)\b/i;

const escapeHtmlText = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Format plain-text / lightweight Markdown descriptions (headings, bullet lists, paragraphs) into safe HTML. */
export const formatPlainOrMarkdownDescription = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed || BLOCK_HTML_TAG_REGEX.test(trimmed)) {
    return raw;
  }

  const lines = trimmed.replace(/\r\n?/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let listItems: string[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    htmlParts.push(`<p>${paragraphLines.map(escapeHtmlText).join('<br />')}</p>`);
    paragraphLines = [];
  };

  const flushList = () => {
    if (listItems.length === 0) return;
    htmlParts.push(`<ul>${listItems.map((item) => `<li>${escapeHtmlText(item)}</li>`).join('')}</ul>`);
    listItems = [];
  };

  for (const line of lines) {
    const clean = line.trim();
    if (!clean) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(clean);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = Math.min(4, Math.max(2, headingMatch[1]!.length));
      htmlParts.push(`<h${level}>${escapeHtmlText(headingMatch[2]!)}</h${level}>`);
      continue;
    }

    const bulletMatch = /^(?:[-*•])\s+(.+)$/.exec(clean);
    if (bulletMatch) {
      flushParagraph();
      listItems.push(bulletMatch[1]!);
      continue;
    }

    flushList();
    paragraphLines.push(clean);
  }

  flushParagraph();
  flushList();
  return sanitizeStorefrontHtml(htmlParts.join(''));
};

export const optimizeDescriptionHtmlImages = (html: string): string => {
  if (!html || !/<img\b/i.test(html)) {
    return html;
  }

  return html.replace(IMG_TAG_REGEX, (fullMatch, rawAttrs: string, selfClose: string) => {
    let nextAttrs = rawAttrs || '';
    const srcMatch = nextAttrs.match(SRC_ATTR_REGEX);

    if (srcMatch) {
      const rawSrc = (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? '').trim();
      if (rawSrc) {
        const decodedSrc = rawSrc.replace(/&amp;/gi, '&');
        if (/\/uploads\//i.test(decodedSrc)) {
          const optimizedSrc = buildOptimizedStorefrontImageUrl(decodedSrc, {
            width: 720,
            quality: 78,
          });
          if (optimizedSrc && optimizedSrc !== decodedSrc) {
            nextAttrs = nextAttrs.replace(
              SRC_ATTR_REGEX,
              `src="${optimizedSrc.replace(/"/g, '&quot;')}"`,
            );
          }
        }
      }
    }

    if (!/\bloading\s*=/i.test(nextAttrs)) {
      nextAttrs += ' loading="lazy"';
    }
    if (!/\bdecoding\s*=/i.test(nextAttrs)) {
      nextAttrs += ' decoding="async"';
    }

    const closingSlash = selfClose ? ' /' : '';
    return `<img${nextAttrs}${closingSlash}>`;
  });
};

export const ProductDescription = ({
  safeDescription,
  emptyText = 'لا يوجد وصف متاح لهذا المنتج حالياً.',
}: {
  safeDescription: string;
  emptyText?: string;
}) => {
  const optimizedHtml = useMemo(
    () =>
      safeDescription
        ? optimizeDescriptionHtmlImages(formatPlainOrMarkdownDescription(safeDescription))
        : '',
    [safeDescription],
  );

  return optimizedHtml ? (
    <div
      className="product-rich-description w-full max-w-none text-base leading-relaxed text-foreground/90 prose prose-base dark:prose-invert"
      dangerouslySetInnerHTML={{ __html: optimizedHtml }}
    />
  ) : (
    <p className="text-base leading-relaxed text-muted-foreground/90">
      {emptyText}
    </p>
  );
};

ProductDescription.displayName = 'ProductDescription';
export default ProductDescription;
