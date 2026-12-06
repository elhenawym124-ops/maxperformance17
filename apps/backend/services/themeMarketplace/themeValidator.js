'use strict';

/**
 * Pure-JS storefront theme validator (zero dependencies).
 *
 * Mirrors the platform gates (apps/frontend/src/storefront/scripts/validate-theme-file.ts
 * and validate-theme-schema.mjs) so an uploaded theme JSON can be machine-checked
 * on the backend before it ever reaches a storefront.
 *
 * Returns { valid, errors, warnings, score, summary }.
 */

const REQUIRED_ROOT_KEYS = ['id', 'name', 'tokens', 'pages'];

const REQUIRED_PAGES = ['home', 'shop', 'pdp', 'cart'];

const REQUIRED_COLORS = [
  'primary', 'primaryForeground', 'secondary', 'secondaryForeground',
  'accent', 'accentForeground', 'background', 'foreground',
  'muted', 'mutedForeground', 'border', 'card', 'cardForeground', 'ring',
];

const REQUIRED_TYPOGRAPHY = ['headingFont', 'bodyFont', 'baseSize'];
const REQUIRED_SHAPE = ['borderRadius', 'buttonRadius'];

const MAX_SECTIONS_PER_PAGE = 20;
const WARN_JSON_BYTES = 16 * 1024;
const ERROR_JSON_BYTES = 64 * 1024;

// Section types registered in the MaxP storefront section registry.
// Keep in sync with apps/frontend/src/storefront/sections/manifest.ts.
const SECTION_TYPES = new Set([
  'academy-interactive-lab', 'academy-story-stage', 'add-to-cart', 'affiliate-article-seo',
  'affiliate-breadcrumbs', 'affiliate-disclosure', 'affiliate-faq', 'affiliate-pro-tip',
  'affiliate-quiz', 'affiliate-sources', 'affiliate-toc', 'affiliate-top-picks',
  'article-grid', 'automotive-bento', 'back-in-stock', 'background-video',
  'bazaar-home', 'before-after', 'bought-together', 'bulk-savings',
  'button', 'car-model-matcher', 'cart-items', 'cart-items-element',
  'cart-totals', 'checkout-button', 'checkout-form', 'cod-badge',
  'collection-tab', 'combined-listing', 'compare', 'contact-form',
  'container', 'conversion-stack', 'cookie-consent', 'countdown',
  'countdown-banner', 'coupon', 'delivery-proof', 'dental-3d-showcase',
  'dental-sample-kit', 'divider', 'featured-collections', 'featured-product',
  'featured-products', 'features-bar', 'filters-sidebar', 'heading',
  'hero-banner', 'hero-sidebar', 'hover-cards', 'hyper-home',
  'icon', 'image', 'image-hotspot', 'info-content',
  'journal-strip', 'look-mosaic', 'look-planner', 'look-progress',
  'lookbook-showcase', 'loop', 'lottie', 'low-stock',
  'marketing-consent', 'marketplace-magazine', 'marquee', 'member-registration',
  'newsletter', 'noor-home', 'offer-bento', 'order-confirmation',
  'order-summary', 'payment', 'payment-methods', 'pdp-checkout',
  'pharmacy-branches', 'pre-order', 'privacy-policy', 'product-gallery',
  'product-grid', 'product-info', 'product-options', 'product-price',
  'product-rating', 'product-stock', 'promo-strip', 'purchase-fomo',
  'quantity-offers', 'recently-viewed', 'related-products', 'review-circle',
  'reviews', 'richtext', 'scrolling-cards', 'services-grid',
  'shipping-partners', 'shoe-fit-finder', 'shofy-banners', 'shofy-offers-banner',
  'shofy-poster-grid', 'shofy-quick-links', 'shop-command-bar', 'shop-featured-collection',
  'shop-hero', 'shop-product-grid', 'shop-promo-rail', 'shop-the-look',
  'shopping-intents', 'size-guide', 'social-gallery', 'sold-counter',
  'spacer', 'story-parallax', 'tech-grid', 'terms-of-use',
  'text', 'tiktok-feed', 'trusted-badges', 'video',
  'viewer-counter', 'warehouse-about', 'warehouse-blog-posts', 'warehouse-brands-strip',
  'warehouse-category-bento', 'warehouse-collection-list', 'warehouse-featured-product',
  'warehouse-hero-cascade', 'warehouse-new-tvs', 'warehouse-our-stores',
  'warehouse-product-tabs', 'warehouse-promo-mosaic', 'warehouse-searched-collections',
  'warehouse-static-trust', 'warehouse-top-rated', 'warehouse-urgency-bento',
  'warehouse-value-props', 'whatsapp-cta', 'wishlist',
]);

const BLOCKED_HOSTS = [
  'cdn.shopify.com', 'myshopify.com', 'wordpress', 'envato',
  's3.amazonaws.com', 'wp.com', 'salla.sa', 'zid.store', 'easyorders',
];

const BRAND_TOKENS = [
  'dawn', 'woodmart', 'flatsome', 'astra', 'oceanwp', 'generatepress',
  'shopify', 'salla', 'zid', 'hyper', 'elessi', 'fastly',
];

const DANGEROUS_PATTERNS = [
  { re: /javascript\s*:/i, label: 'javascript: URL' },
  { re: /data\s*:\s*text\/html/i, label: 'data:text/html URL' },
  { re: /vbscript\s*:/i, label: 'vbscript: URL' },
  { re: /<script/i, label: '<script tag' },
  { re: /<iframe/i, label: '<iframe tag' },
  { re: /on(error|click|load|mouseover)\s*=/i, label: 'inline event handler' },
  { re: /srcdoc\s*=/i, label: 'iframe srcdoc' },
  { re: /expression\s*\(/i, label: 'CSS expression()' },
];

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

const sectionTypeOf = (section) => {
  if (isNonEmptyString(section)) return section.trim();
  if (isRecord(section) && isNonEmptyString(section.type)) return section.type.trim();
  return '';
};

const sectionVariantOf = (section) => {
  if (!isRecord(section)) return null;
  if (isNonEmptyString(section.variant)) return section.variant.trim();
  if (isRecord(section.settings) && isNonEmptyString(section.settings.variant)) {
    return section.settings.variant.trim();
  }
  return null;
};

function walkStrings(value, visit, path = '') {
  if (typeof value === 'string') {
    visit(value, path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => walkStrings(item, visit, `${path}[${i}]`));
    return;
  }
  if (isRecord(value)) {
    Object.entries(value).forEach(([k, v]) => walkStrings(v, visit, path ? `${path}.${k}` : k));
  }
}

function validateThemePayload(raw) {
  const errors = [];
  const warnings = [];

  if (!isRecord(raw)) {
    return { valid: false, errors: ['Theme payload must be a JSON object.'], warnings, score: 0, summary: {} };
  }

  // 1. Root keys
  for (const key of REQUIRED_ROOT_KEYS) {
    if (!(key in raw)) errors.push(`Missing required root key "${key}".`);
  }

  // 2. Direction
  if (!['ltr', 'rtl'].includes(raw.direction)) {
    errors.push(`direction must be "ltr" or "rtl", got "${String(raw.direction)}".`);
  }

  // 3. Colors
  const colors = isRecord(raw.tokens?.colors) ? raw.tokens.colors : {};
  for (const key of REQUIRED_COLORS) {
    if (!isNonEmptyString(colors[key])) errors.push(`Missing color token "tokens.colors.${key}".`);
  }

  // 4. Typography
  const typography = isRecord(raw.tokens?.typography) ? raw.tokens.typography : {};
  for (const key of REQUIRED_TYPOGRAPHY) {
    if (!isNonEmptyString(typography[key])) errors.push(`Missing typography token "tokens.typography.${key}".`);
  }

  // 5. Shape
  const shape = isRecord(raw.tokens?.shape) ? raw.tokens.shape : {};
  for (const key of REQUIRED_SHAPE) {
    if (!isNonEmptyString(shape[key])) errors.push(`Missing shape token "tokens.shape.${key}".`);
  }

  // 6. Pages
  const pages = isRecord(raw.pages) ? raw.pages : {};
  for (const key of REQUIRED_PAGES) {
    const page = pages[key];
    const sections = isRecord(page) ? page.sections : null;
    if (!Array.isArray(sections) || sections.length === 0) {
      errors.push(`Page "${key}" must define a non-empty "sections" array.`);
    }
  }

  let totalSections = 0;
  const validateSectionNode = (section, pageKey, depth, variantKeys) => {
    if (depth > 10) {
      errors.push(`Page "${pageKey}" section tree exceeds the maximum depth (10).`);
      return;
    }
    const type = sectionTypeOf(section);
    if (!type) {
      errors.push(`Page "${pageKey}" contains an invalid section (missing "type").`);
      return;
    }
    totalSections += 1;
    if (!SECTION_TYPES.has(type)) {
      errors.push(`Page "${pageKey}" uses unknown section "${type}".`);
    }

    const variant = sectionVariantOf(section);
    if (variant) {
      if (!/^[a-z0-9-]{1,64}$/i.test(variant)) {
        errors.push(`Page "${pageKey}" section "${type}" has an invalid variant "${variant}".`);
      } else {
        const variantKey = `${type}:${variant}`;
        if (variantKeys.has(variantKey)) {
          warnings.push(`Page "${pageKey}" repeats section variant "${variantKey}".`);
        }
        variantKeys.add(variantKey);
      }
    }

    if (!isRecord(section)) return;
    if (section.children !== undefined && !Array.isArray(section.children)) {
      errors.push(`Page "${pageKey}" section "${type}" must use an array for "children".`);
      return;
    }
    if (Array.isArray(section.children)) {
      section.children.forEach((child) =>
        validateSectionNode(child, pageKey, depth + 1, variantKeys),
      );
    }
  };

  for (const [pageKey, page] of Object.entries(pages)) {
    if (!isRecord(page) || !Array.isArray(page.sections)) continue;
    if (page.sections.length > MAX_SECTIONS_PER_PAGE) {
      warnings.push(`Page "${pageKey}" has ${page.sections.length} sections (> ${MAX_SECTIONS_PER_PAGE}).`);
    }
    const variantKeys = new Set();
    page.sections.forEach((section) =>
      validateSectionNode(section, pageKey, 0, variantKeys),
    );
  }

  // 7. Security scan
  walkStrings(raw, (value, path) => {
    const lower = value.toLowerCase();
    for (const { re, label } of DANGEROUS_PATTERNS) {
      if (re.test(value)) {
        errors.push(`Security: ${label} in "${path}".`);
      }
    }
    for (const host of BLOCKED_HOSTS) {
      if (lower.includes(host)) {
        errors.push(`Security: blocked external host "${host}" in "${path}".`);
      }
    }
  });

  // 8. Brand hygiene on id/slug/name/description
  const identityFields = [
    ['id', String(raw.id || '').toLowerCase()],
    ['name', String(raw.name || '').toLowerCase()],
    ['description', String(raw.description || '').toLowerCase()],
  ];
  for (const [field, value] of identityFields) {
    for (const token of BRAND_TOKENS) {
      if (value.includes(token)) {
        errors.push(`Brand: ${field} contains competitor token "${token}".`);
      }
    }
  }

  // 9. Size budget
  const jsonBytes = Buffer.byteLength(JSON.stringify(raw), 'utf8');
  if (jsonBytes > ERROR_JSON_BYTES) {
    errors.push(`Theme JSON is ${(jsonBytes / 1024).toFixed(1)}KB (> ${ERROR_JSON_BYTES / 1024}KB).`);
  } else if (jsonBytes > WARN_JSON_BYTES) {
    warnings.push(`Theme JSON is ${(jsonBytes / 1024).toFixed(1)}KB (> ${WARN_JSON_BYTES / 1024}KB).`);
  }

  const score = Math.max(0, 100 - errors.length * 6 - warnings.length * 2);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    score,
    summary: {
      id: isNonEmptyString(raw.id) ? raw.id : null,
      name: isNonEmptyString(raw.name) ? raw.name : null,
      direction: raw.direction || null,
      pageCount: Object.keys(pages).length,
      totalSections,
      jsonBytes,
    },
  };
}

function getDeveloperSpec() {
  return {
    requiredRootKeys: [...REQUIRED_ROOT_KEYS],
    requiredPages: [...REQUIRED_PAGES],
    requiredColors: [...REQUIRED_COLORS],
    requiredTypography: [...REQUIRED_TYPOGRAPHY],
    requiredShape: [...REQUIRED_SHAPE],
    sectionTypes: Array.from(SECTION_TYPES).sort(),
    maxSectionsPerPage: MAX_SECTIONS_PER_PAGE,
    warnJsonBytes: WARN_JSON_BYTES,
    errorJsonBytes: ERROR_JSON_BYTES,
    blockedHosts: [...BLOCKED_HOSTS],
    brandTokens: [...BRAND_TOKENS],
  };
}

module.exports = {
  validateThemePayload,
  getDeveloperSpec,
  REQUIRED_ROOT_KEYS,
  REQUIRED_PAGES,
  REQUIRED_COLORS,
  REQUIRED_TYPOGRAPHY,
  REQUIRED_SHAPE,
  MAX_SECTIONS_PER_PAGE,
  WARN_JSON_BYTES,
  ERROR_JSON_BYTES,
  SECTION_TYPES,
  BLOCKED_HOSTS,
  BRAND_TOKENS,
};
