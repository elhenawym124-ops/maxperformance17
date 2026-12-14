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

const {
  sanitizeAndScopeCss,
  DEFAULT_MAX_CSS_BYTES,
} = require('./cssSanitizer');
const sectionRegistry = require('./generated/section-registry.json');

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
const MAX_PRESETS = 6;
const MAX_CUSTOM_BLOCKS = 10;
const MAX_CUSTOM_BLOCK_TEMPLATE_BYTES = 16 * 1024;
const MAX_GALLERY_IMAGES = 6;
const MAX_HIGHLIGHTS = 8;
const MAX_SHOWCASE_URLS = 4;
const MAX_CUSTOM_CSS_BYTES = DEFAULT_MAX_CSS_BYTES;
const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const MIN_PAID_THEME_PRICE = 50;
const MAX_PAID_THEME_PRICE = 50000;
const THEME_CURRENCY = 'EGP';
const SUPPORTED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SAFE_PRESET_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/i;
const CUSTOM_BLOCK_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'number',
  'url',
  'image',
  'color',
  'select',
  'checkbox',
]);

// Single source of truth generated from apps/frontend/src/storefront/sections/manifest.ts
// via apps/frontend/scripts/export-section-registry.mjs.
const SECTION_TYPES = new Set([
  ...(Array.isArray(sectionRegistry.sectionTypes) ? sectionRegistry.sectionTypes : []),
  'declarative-block',
]);
const ALLOWED_PAGES_BY_SECTION = sectionRegistry.allowedPages || {};
const ALLOWED_VARIANTS_BY_SECTION = sectionRegistry.allowedVariants || {};
const VARIANT_ALIASES_BY_SECTION = sectionRegistry.variantAliases || {};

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
  { re: /\bon(?:abort|animation\w*|blur|change|click|contextmenu|copy|cut|dblclick|drag\w*|drop|error|focus\w*|input|invalid|key\w*|load\w*|mouse\w*|paste|pointer\w*|reset|resize|scroll|search|select|submit|toggle|touch\w*|transition\w*|wheel)\s*=/i, label: 'inline event handler' },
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

const sanitizeThemeAssetUrl = (value) => {
  if (!isNonEmptyString(value)) return null;
  const trimmed = value.trim().slice(0, 600);
  if (trimmed.includes('..') || /\s/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  for (const { re } of DANGEROUS_PATTERNS) {
    if (re.test(trimmed)) return null;
  }
  for (const host of BLOCKED_HOSTS) {
    if (lower.includes(host)) return null;
  }
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/') ||
    /^https:\/\//i.test(trimmed) ||
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
};

const sanitizePresetTokens = (rawTokens) => {
  if (!isRecord(rawTokens)) return undefined;
  const next = {};
  if (isRecord(rawTokens.colors)) {
    const colors = {};
    for (const [k, v] of Object.entries(rawTokens.colors)) {
      if (isNonEmptyString(v)) colors[k] = v.trim().slice(0, 80);
    }
    if (Object.keys(colors).length > 0) next.colors = colors;
  }
  if (isRecord(rawTokens.typography)) {
    const typography = {};
    for (const [k, v] of Object.entries(rawTokens.typography)) {
      if (isNonEmptyString(v)) typography[k] = v.trim().slice(0, 80);
    }
    if (Object.keys(typography).length > 0) next.typography = typography;
  }
  if (isRecord(rawTokens.shape)) {
    const shape = {};
    for (const [k, v] of Object.entries(rawTokens.shape)) {
      if (isNonEmptyString(v)) shape[k] = v.trim().slice(0, 40);
    }
    if (Object.keys(shape).length > 0) next.shape = shape;
  }
  return Object.keys(next).length > 0 ? next : undefined;
};

const sanitizePresetList = (rawPresets, fallbackColors = {}) => {
  if (!Array.isArray(rawPresets)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of rawPresets) {
    if (!isRecord(entry)) continue;
    const id = isNonEmptyString(entry.id) ? entry.id.trim() : '';
    const name = isNonEmptyString(entry.name) ? entry.name.trim().slice(0, 80) : '';
    if (!SAFE_PRESET_ID_RE.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const tokens = sanitizePresetTokens(entry.tokens);
    const mergedColors = isRecord(tokens?.colors) ? { ...fallbackColors, ...tokens.colors } : fallbackColors;
    const previewColors = [
      mergedColors.primary,
      mergedColors.secondary,
      mergedColors.accent,
    ].filter(isNonEmptyString);
    const previewImage = sanitizeThemeAssetUrl(entry.previewImage);
    out.push({
      id,
      name,
      ...(isNonEmptyString(entry.description)
        ? { description: entry.description.trim().slice(0, 240) }
        : {}),
      ...(previewImage ? { previewImage } : {}),
      ...(previewColors.length > 0 ? { colors: previewColors } : {}),
      ...(tokens ? { tokens } : {}),
    });
    if (out.length >= MAX_PRESETS) break;
  }
  return out;
};

const validateCustomCss = (rawCss, themeId = '') =>
  sanitizeAndScopeCss(rawCss, {
    themeId,
    maxBytes: MAX_CUSTOM_CSS_BYTES,
  });

const sanitizeCustomCss = (rawCss, themeId = '') => {
  const result = validateCustomCss(rawCss, themeId);
  return result.valid ? result.css : '';
};

const FORBIDDEN_TEMPLATE_TAG_RE = /<\/?(script|style|iframe|frame|object|embed|form|input|textarea|select|svg|math|meta|link|base)\b/i;
const SAFE_FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const FORBIDDEN_FIELD_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

const validateCustomBlocks = (rawBlocks, themeId = '') => {
  const errors = [];
  const blockMap = new Map();
  if (rawBlocks === undefined || rawBlocks === null) {
    return { valid: true, errors, blockMap };
  }
  if (!Array.isArray(rawBlocks)) {
    return { valid: false, errors: ['Theme "customBlocks" must be an array.'], blockMap };
  }
  if (rawBlocks.length > MAX_CUSTOM_BLOCKS) {
    errors.push(`Theme defines ${rawBlocks.length} customBlocks (max ${MAX_CUSTOM_BLOCKS}).`);
  }

  rawBlocks.forEach((block, idx) => {
    if (!isRecord(block)) {
      errors.push(`Custom block at index ${idx} must be an object.`);
      return;
    }
    const blockId = isNonEmptyString(block.id) ? block.id.trim() : '';
    if (!SAFE_PRESET_ID_RE.test(blockId)) {
      errors.push(`Custom block at index ${idx} must define a valid slug "id".`);
      return;
    }
    if (blockMap.has(blockId)) {
      errors.push(`Duplicate custom block id "${blockId}".`);
      return;
    }
    if (!isNonEmptyString(block.label)) {
      errors.push(`Custom block "${blockId}" must define a non-empty "label".`);
    }
    if (!isNonEmptyString(block.template)) {
      errors.push(`Custom block "${blockId}" must define a non-empty "template".`);
    } else {
      if (Buffer.byteLength(block.template, 'utf8') > MAX_CUSTOM_BLOCK_TEMPLATE_BYTES) {
        errors.push(`Custom block "${blockId}" template exceeds ${MAX_CUSTOM_BLOCK_TEMPLATE_BYTES / 1024}KB.`);
      }
      if (FORBIDDEN_TEMPLATE_TAG_RE.test(block.template)) {
        errors.push(`Security: forbidden HTML tag in custom block "${blockId}" template.`);
      }
    }
    if (block.allowedPages !== undefined) {
      if (!Array.isArray(block.allowedPages)) {
        errors.push(`Custom block "${blockId}" field "allowedPages" must be an array.`);
      } else if (block.allowedPages.includes('checkout')) {
        errors.push(`Security: custom block "${blockId}" cannot target "checkout" page.`);
      }
    }
    if (block.fields !== undefined) {
      if (!Array.isArray(block.fields)) {
        errors.push(`Custom block "${blockId}" field "fields" must be an array.`);
      } else {
        block.fields.forEach((f, fIdx) => {
          if (!isRecord(f) || !isNonEmptyString(f.key) || !isNonEmptyString(f.label)) {
            errors.push(`Custom block "${blockId}" field #${fIdx} must define "key" and "label".`);
          } else {
            const fieldKey = f.key.trim();
            if (!SAFE_FIELD_KEY_RE.test(fieldKey) || FORBIDDEN_FIELD_KEYS.has(fieldKey)) {
              errors.push(`Custom block "${blockId}" field "${fieldKey}" has an invalid or unsafe "key".`);
            }
            const fieldType = String(f.type || '').trim();
            if (!CUSTOM_BLOCK_FIELD_TYPES.has(fieldType)) {
              errors.push(`Custom block "${blockId}" field "${fieldKey}" has unsupported type "${f.type}".`);
            } else if (
              fieldType === 'select' &&
              (!Array.isArray(f.options) || f.options.length === 0)
            ) {
              errors.push(`Custom block "${blockId}" select field "${fieldKey}" must define a non-empty "options" array.`);
            }
          }
        });
      }
    }
    if (block.css !== undefined) {
      const cssCheck = sanitizeAndScopeCss(block.css, {
        scopeSelector: `[data-custom-block="${themeId || 'theme'}:${blockId}"]`,
        maxBytes: 16 * 1024,
      });
      if (!cssCheck.valid) {
        errors.push(...cssCheck.errors.map((e) => `Custom block "${blockId}": ${e}`));
      }
    }
    blockMap.set(blockId, block);
  });

  return { valid: errors.length === 0, errors, blockMap };
};

const sanitizeShowcaseUrl = (rawUrl) => {
  if (!isNonEmptyString(rawUrl)) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length > 300) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isMaxpHost = host === 'maxp.online' || host.endsWith('.maxp.online');
    if (parsed.protocol === 'https:' && isMaxpHost) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

const sanitizeShowcaseUrls = (rawUrls) => {
  if (!Array.isArray(rawUrls)) return [];
  return Array.from(new Set(rawUrls.map(sanitizeShowcaseUrl).filter(Boolean))).slice(
    0,
    MAX_SHOWCASE_URLS,
  );
};

const sanitizeThemeManifest = (rawManifest, themeJson) => {
  const manifest = isRecord(rawManifest) ? rawManifest : {};
  const galleryImages = Array.isArray(manifest.galleryImages)
    ? Array.from(
        new Set(
          manifest.galleryImages.map(sanitizeThemeAssetUrl).filter(Boolean),
        ),
      ).slice(0, MAX_GALLERY_IMAGES)
    : [];
  const fallbackColors = isRecord(themeJson?.tokens?.colors) ? themeJson.tokens.colors : {};
  const rawPresets = Array.isArray(themeJson?.presets)
    ? themeJson.presets
    : manifest.presets;
  const presets = sanitizePresetList(rawPresets, fallbackColors);
  const highlights = Array.isArray(manifest.highlights)
    ? Array.from(
        new Set(
          manifest.highlights
            .filter(isNonEmptyString)
            .map((h) => h.trim().slice(0, 120)),
        ),
      ).slice(0, MAX_HIGHLIGHTS)
    : [];
  const showcaseUrls = sanitizeShowcaseUrls(manifest.showcaseUrls);
  const category = isNonEmptyString(manifest.category)
    ? manifest.category.trim().slice(0, 60)
    : null;
  const pricing = sanitizePricing(manifest.pricing || themeJson?.pricing);

  if (
    galleryImages.length === 0 &&
    presets.length === 0 &&
    highlights.length === 0 &&
    showcaseUrls.length === 0 &&
    !category &&
    !pricing
  ) {
    return null;
  }

  return {
    ...(galleryImages.length > 0 ? { galleryImages } : {}),
    ...(presets.length > 0 ? { presets } : {}),
    ...(highlights.length > 0 ? { highlights } : {}),
    ...(showcaseUrls.length > 0 ? { showcaseUrls } : {}),
    ...(category ? { category } : {}),
    ...(pricing ? { pricing } : {}),
  };
};

const sanitizePricing = (rawPricing) => {
  if (!isRecord(rawPricing)) return null;
  const rawModel = String(rawPricing.pricingModel || '').trim().toUpperCase();
  const numericPrice = Number(rawPricing.monthlyPrice ?? rawPricing.price ?? 0);
  if (rawModel === 'FREE' || !rawModel) {
    return {
      pricingModel: 'FREE',
      monthlyPrice: 0,
      currency: THEME_CURRENCY,
    };
  }
  if (['ONE_TIME', 'PAID', 'SUBSCRIPTION'].includes(rawModel)) {
    const rounded = Math.round(numericPrice * 100) / 100;
    if (!Number.isFinite(rounded) || rounded < MIN_PAID_THEME_PRICE || rounded > MAX_PAID_THEME_PRICE) {
      return null;
    }
    return {
      pricingModel: 'ONE_TIME',
      monthlyPrice: rounded,
      currency: THEME_CURRENCY,
    };
  }
  return null;
};

const validateThemePricing = (rawPricing) => {
  if (rawPricing === undefined || rawPricing === null) {
    return { valid: true, error: null, pricing: null };
  }
  if (!isRecord(rawPricing)) {
    return { valid: false, error: 'بيانات تسعير القالب غير صالحة', pricing: null };
  }
  const rawModel = String(rawPricing.pricingModel || 'FREE').trim().toUpperCase();
  if (rawModel === 'FREE') {
    return {
      valid: true,
      error: null,
      pricing: { pricingModel: 'FREE', monthlyPrice: 0, currency: THEME_CURRENCY },
    };
  }
  if (!['ONE_TIME', 'PAID', 'SUBSCRIPTION'].includes(rawModel)) {
    return { valid: false, error: 'نوع تسعير القالب غير مدعوم', pricing: null };
  }
  const amount = Math.round(Number(rawPricing.monthlyPrice ?? rawPricing.price ?? 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_PAID_THEME_PRICE || amount > MAX_PAID_THEME_PRICE) {
    return {
      valid: false,
      error: `سعر القالب المدفوع يجب أن يكون بين ${MIN_PAID_THEME_PRICE} و ${MAX_PAID_THEME_PRICE} ج.م`,
      pricing: null,
    };
  }
  return {
    valid: true,
    error: null,
    pricing: { pricingModel: 'ONE_TIME', monthlyPrice: amount, currency: THEME_CURRENCY },
  };
};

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

  const customBlocksCheck = validateCustomBlocks(raw.customBlocks, raw.id);
  if (!customBlocksCheck.valid) {
    errors.push(...customBlocksCheck.errors);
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
    } else {
      const allowedPages = ALLOWED_PAGES_BY_SECTION[type];
      if (Array.isArray(allowedPages) && allowedPages.length > 0 && !allowedPages.includes(pageKey)) {
        errors.push(`Page "${pageKey}" cannot use section "${type}".`);
      }
    }

    const variant = sectionVariantOf(section);
    if (type === 'declarative-block') {
      if (pageKey === 'checkout') {
        errors.push(`Security: Page "checkout" cannot use "declarative-block".`);
      }
      const blockId =
        (isRecord(section) && isRecord(section.settings) && isNonEmptyString(section.settings.blockId)
          ? section.settings.blockId.trim()
          : variant) || '';
      if (!blockId) {
        errors.push(`Page "${pageKey}" "declarative-block" must specify "variant" or "settings.blockId".`);
      } else {
        const blockDef = customBlocksCheck.blockMap.get(blockId);
        if (!blockDef) {
          errors.push(`Page "${pageKey}" references undeclared custom block "${blockId}".`);
        } else if (
          Array.isArray(blockDef.allowedPages) &&
          blockDef.allowedPages.length > 0 &&
          !blockDef.allowedPages.includes(pageKey)
        ) {
          errors.push(`Page "${pageKey}" cannot use custom block "${blockId}".`);
        }
      }
    } else if (variant) {
      if (!/^[a-z0-9-]{1,64}$/i.test(variant)) {
        errors.push(`Page "${pageKey}" section "${type}" has an invalid variant "${variant}".`);
      } else {
        const rawLower = variant.toLowerCase();
        const aliased = VARIANT_ALIASES_BY_SECTION[type]?.[rawLower] || rawLower;
        const allowedVariants = ALLOWED_VARIANTS_BY_SECTION[type];
        const isAllowedVariant =
          !Array.isArray(allowedVariants) || allowedVariants.length === 0
            ? aliased === 'default' || aliased === 'standard'
            : allowedVariants.includes(aliased);
        if (!isAllowedVariant && SECTION_TYPES.has(type)) {
          errors.push(`Page "${pageKey}" section "${type}" uses unsupported variant "${variant}".`);
        }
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
      const tokenRe = new RegExp(`\\b${token}\\b`, 'i');
      if (tokenRe.test(value)) {
        errors.push(`Brand: ${field} contains competitor token "${token}".`);
      }
    }
  }

  // 9. Optional style presets validation (Shopify-style multi-preset support)
  if (raw.presets !== undefined) {
    if (!Array.isArray(raw.presets)) {
      errors.push('Theme "presets" must be an array.');
    } else {
      if (raw.presets.length > MAX_PRESETS) {
        errors.push(`Theme defines ${raw.presets.length} presets (max ${MAX_PRESETS}).`);
      }
      const seenPresets = new Set();
      raw.presets.forEach((preset, idx) => {
        if (!isRecord(preset)) {
          errors.push(`Preset at index ${idx} must be an object.`);
          return;
        }
        const presetId = isNonEmptyString(preset.id) ? preset.id.trim() : '';
        if (!SAFE_PRESET_ID_RE.test(presetId)) {
          errors.push(`Preset at index ${idx} must have a valid slug "id".`);
        } else if (seenPresets.has(presetId)) {
          errors.push(`Duplicate preset id "${presetId}".`);
        } else {
          seenPresets.add(presetId);
        }
        if (!isNonEmptyString(preset.name)) {
          errors.push(`Preset "${presetId || idx}" must define a non-empty "name".`);
        }
        if (preset.previewImage !== undefined && !sanitizeThemeAssetUrl(preset.previewImage)) {
          errors.push(`Preset "${presetId || idx}" has an invalid "previewImage" URL.`);
        }
      });
    }
  }

  // 9b. Optional sandboxed customCss validation
  if (raw.customCss !== undefined) {
    const cssValidation = validateCustomCss(raw.customCss, raw.id);
    if (!cssValidation.valid) {
      errors.push(...cssValidation.errors);
    }
  }

  // 10. Size budget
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
    maxPresets: MAX_PRESETS,
    maxGalleryImages: MAX_GALLERY_IMAGES,
    maxHighlights: MAX_HIGHLIGHTS,
    maxShowcaseUrls: MAX_SHOWCASE_URLS,
    maxCustomCssBytes: MAX_CUSTOM_CSS_BYTES,
    maxImageUploadBytes: MAX_IMAGE_UPLOAD_BYTES,
    supportedImageMimeTypes: [...SUPPORTED_IMAGE_MIME_TYPES],
    minPaidThemePrice: MIN_PAID_THEME_PRICE,
    maxPaidThemePrice: MAX_PAID_THEME_PRICE,
    currency: THEME_CURRENCY,
  };
}

module.exports = {
  validateThemePayload,
  getDeveloperSpec,
  sanitizeThemeAssetUrl,
  sanitizePresetList,
  sanitizeThemeManifest,
  sanitizePricing,
  validateThemePricing,
  validateCustomCss,
  sanitizeCustomCss,
  sanitizeShowcaseUrl,
  sanitizeShowcaseUrls,
  MAX_CUSTOM_CSS_BYTES,
  MAX_SHOWCASE_URLS,
  MIN_PAID_THEME_PRICE,
  MAX_PAID_THEME_PRICE,
  THEME_CURRENCY,
  REQUIRED_ROOT_KEYS,
  REQUIRED_PAGES,
  REQUIRED_COLORS,
  REQUIRED_TYPOGRAPHY,
  REQUIRED_SHAPE,
  MAX_SECTIONS_PER_PAGE,
  MAX_PRESETS,
  MAX_GALLERY_IMAGES,
  MAX_HIGHLIGHTS,
  MAX_IMAGE_UPLOAD_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  WARN_JSON_BYTES,
  ERROR_JSON_BYTES,
  SECTION_TYPES,
  BLOCKED_HOSTS,
  BRAND_TOKENS,
};
