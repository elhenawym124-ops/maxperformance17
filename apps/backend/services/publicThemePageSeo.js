'use strict';

/**
 * SEO metadata for the public theme store on the MaxP apex domain.
 *
 * Mirrors `apps/frontend/src/seo/themeSeo.ts` (client) and
 * `apps/frontend/scripts/prerender-public-routes.mjs` (build shells) so the
 * three layers agree. Used by publicThemePageController, which serves
 * /themes and /themes/:themeId when Nginx has no prerendered shell on disk
 * (a theme published after the last build) and answers a real 404 for ids the
 * public catalog does not contain.
 */

const THEME_STORE_PATH = '/themes';
const THEME_STORE_TITLE = 'قوالب متجر جاهزة، عربية أولاً وسريعة | MaxP Themes';
const THEME_STORE_DESCRIPTION =
  'اختر التصميم الذي يناسب نشاطك، عاينه، وابدأ البيع — قوالب متجر عربية أولاً وسريعة من MaxP، وكل قالب يخضع لفحص الجودة والأداء قبل النشر.';
const THEME_NOT_FOUND_TITLE = 'القالب غير موجود | MaxP';
const THEME_NOT_FOUND_DESCRIPTION = 'قد يكون الرابط غير صحيح أو تم حذف القالب.';
const DEFAULT_ORIGIN = 'https://maxp.online';

const normalizeText = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildThemePageSeo = (theme, { origin = DEFAULT_ORIGIN } = {}) => {
  const themeId = normalizeText(theme?.themeId || theme?.slug);
  const name = normalizeText(theme?.name);
  if (!themeId || !name) {
    return null;
  }
  const description =
    normalizeText(theme?.description) || `${name} — قالب متجر جاهز على MaxP`;
  const image = normalizeText(theme?.preview?.imageUrl);
  const imageUrl = image
    ? image.startsWith('http')
      ? image
      : `${origin}${image.startsWith('/') ? '' : '/'}${image}`
    : null;

  return {
    title: `${name} | قوالب متجر MaxP`,
    description,
    canonicalUrl: `${origin}${THEME_STORE_PATH}/${encodeURIComponent(themeId)}`,
    image: imageUrl,
    ogType: 'product',
    noindex: false,
    h1: name,
  };
};

const buildThemeStoreSeo = ({ origin = DEFAULT_ORIGIN } = {}) => ({
  title: THEME_STORE_TITLE,
  description: THEME_STORE_DESCRIPTION,
  canonicalUrl: `${origin}${THEME_STORE_PATH}`,
  image: null,
  ogType: 'website',
  noindex: false,
  h1: 'قوالب متجر جاهزة، عربية أولاً، وسريعة.',
});

const buildThemeNotFoundSeo = () => ({
  title: THEME_NOT_FOUND_TITLE,
  description: THEME_NOT_FOUND_DESCRIPTION,
  canonicalUrl: null,
  image: null,
  ogType: 'website',
  noindex: true,
  h1: 'القالب غير موجود',
});

const upsertTitle = (html, title) =>
  html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);

const upsertMeta = (html, attr, key, value) => {
  if (!value) return html;
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<meta[^>]+${attr}=["']${escapedKey}["'][^>]*>`, 'i');
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : html.replace('</head>', `  ${tag}\n</head>`);
};

const upsertCanonical = (html, url) => {
  const pattern = /<link[^>]+rel=["']canonical["'][^>]*>/i;
  if (!url) {
    return html.replace(pattern, '').replace(/\n{3,}/g, '\n\n');
  }
  const tag = `<link rel="canonical" href="${escapeHtml(url)}" />`;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : html.replace('</head>', `  ${tag}\n</head>`);
};

const SR_ONLY_ROOT_RE =
  /<div id="root">\s*<div class="sr-only"[^>]*>[\s\S]*?<\/div>\s*<\/div>/i;
const EMPTY_ROOT_RE = /<div id="root"\s*><\/div>/i;

const injectSemanticSnippet = (html, h1, description) => {
  const snippet =
    `<div class="sr-only" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0" aria-hidden="true">` +
    `<h1>${escapeHtml(h1)}</h1><p>${escapeHtml(description)}</p></div>`;

  if (SR_ONLY_ROOT_RE.test(html)) {
    return html.replace(SR_ONLY_ROOT_RE, `<div id="root">${snippet}</div>`);
  }
  if (EMPTY_ROOT_RE.test(html)) {
    return html.replace(EMPTY_ROOT_RE, `<div id="root">${snippet}</div>`);
  }
  return html;
};

/**
 * Rewrites the built index.html shell so a non-JS crawler and the SPA tab agree
 * with the theme catalog. `seo` comes from buildThemePageSeo/buildThemeStoreSeo/
 * buildThemeNotFoundSeo.
 */
const injectThemeShellSeo = (html, seo) => {
  if (!html || !seo) return html;
  let next = upsertTitle(html, seo.title);
  next = upsertMeta(next, 'name', 'description', seo.description);
  next = upsertMeta(next, 'property', 'og:title', seo.title);
  next = upsertMeta(next, 'property', 'og:description', seo.description);
  next = upsertMeta(next, 'property', 'og:type', seo.ogType);
  next = upsertMeta(next, 'property', 'og:url', seo.canonicalUrl || '');
  next = upsertMeta(next, 'name', 'twitter:title', seo.title);
  next = upsertMeta(next, 'name', 'twitter:description', seo.description);
  if (seo.image) {
    next = upsertMeta(next, 'property', 'og:image', seo.image);
    next = upsertMeta(next, 'name', 'twitter:image', seo.image);
    next = upsertMeta(next, 'name', 'twitter:card', 'summary_large_image');
  }
  if (seo.noindex) {
    next = upsertMeta(next, 'name', 'robots', 'noindex, nofollow');
  }
  next = upsertCanonical(next, seo.canonicalUrl);
  return injectSemanticSnippet(next, seo.h1 || seo.title, seo.description);
};

module.exports = {
  DEFAULT_ORIGIN,
  THEME_NOT_FOUND_DESCRIPTION,
  THEME_NOT_FOUND_TITLE,
  THEME_STORE_DESCRIPTION,
  THEME_STORE_PATH,
  THEME_STORE_TITLE,
  buildThemeNotFoundSeo,
  buildThemePageSeo,
  buildThemeStoreSeo,
  escapeHtml,
  injectThemeShellSeo,
  normalizeText,
};
