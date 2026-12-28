'use strict';

/** Pure helpers for the storefront design agent (colours, contrast, sections, validation). */

const sectionCatalog = require('./themeMarketplace/generated/section-catalog.json');
const { REQUIRED_COLORS, validateThemePayload } = require('./themeMarketplace/themeValidator');

const EDITABLE_PAGES = ['home', 'shop', 'pdp', 'cart'];
const PAGE_LABELS = { home: 'الرئيسية', shop: 'المتجر', pdp: 'صفحة المنتج', cart: 'السلة' };
const MAX_SECTION_OPS = 20;
const MAX_TEXT_LENGTH = 500;
const REQUIRED_COLOR_SET = new Set(REQUIRED_COLORS);
const ALLOWED_FONTS = [
  'Cairo', 'Tajawal', 'Almarai', 'Alexandria', 'IBM Plex Sans Arabic', 'Noto Kufi Arabic',
  'Noto Naskh Arabic', 'Noto Sans Arabic', 'Reem Kufi', 'El Messiri', 'Changa', 'Rubik',
  'Amiri', 'Aref Ruqaa Ink', 'Readex Pro', 'Lalezar', 'Baloo Bhaijaan 2',
];
const CONTRAST_PAIRS = [
  ['foreground', 'background'], ['primaryForeground', 'primary'], ['accentForeground', 'accent'],
  ['cardForeground', 'card'], ['mutedForeground', 'background'],
];
const ESSENTIAL_PATTERNS = {
  shop: (t) => t === 'product-grid' || t === 'featured-products' || /product-grid|featured-collection|shop-grid/.test(t) || /-shop$/.test(t),
  pdp: (t) => t === 'product-info' || /buybox/.test(t) || /-product$/.test(t) || t === 'pdp-checkout' || /-pdp$/.test(t),
  cart: (t) => t === 'cart-items' || /cart-items/.test(t) || /-cart$/.test(t),
};

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const deepClone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const fmt = (value, digits = 2) => String(Number(Number(value).toFixed(digits)));

/* ---------------------------------- colours ---------------------------------- */

const hexToRgb = (hex) => {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) };
};

const rgbToHsl = ({ r, g, b }) => {
  const nr = r / 255; const ng = g / 255; const nb = b / 255;
  const max = Math.max(nr, ng, nb); const min = Math.min(nr, ng, nb);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === nr ? (ng - nb) / d + (ng < nb ? 6 : 0) : max === ng ? (nb - nr) / d + 2 : (nr - ng) / d + 4;
  return { h: (h * 60) % 360, s: s * 100, l: l * 100 };
};

const hslToRgb = ({ h, s, l }) => {
  const sn = s / 100; const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = ln - c / 2;
  let rgb = [0, 0, 0];
  if (hp < 1) rgb = [c, x, 0];
  else if (hp < 2) rgb = [x, c, 0];
  else if (hp < 3) rgb = [0, c, x];
  else if (hp < 4) rgb = [0, x, c];
  else if (hp < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgb.map((v) => Math.max(0, Math.min(255, Math.round((v + m) * 255))));
};

const rgbToHex = (rgb) =>
  '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

const parseHslTriplet = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  if (!match) return null;
  const h = Number(match[1]); const s = Number(match[2]); const l = Number(match[3]);
  if (![h, s, l].every(Number.isFinite) || s < 0 || s > 100 || l < 0 || l > 100 || h < 0 || h > 360) return null;
  return { h, s, l };
};

const formatHsl = ({ h, s, l }) => `${fmt(h)} ${fmt(s)}% ${fmt(l)}%`;

const normalizeHex = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  let raw = match[1].toLowerCase();
  if (raw.length === 3) raw = raw.split('').map((c) => c + c).join('');
  return `#${raw}`;
};

const parseColorInput = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const hex = normalizeHex(trimmed);
  if (hex) return { hex, hsl: formatHsl(rgbToHsl(hexToRgb(hex))) };
  const hsl = parseHslTriplet(trimmed);
  if (!hsl) return null;
  return { hex: rgbToHex(hslToRgb(hsl)), hsl: formatHsl(hsl) };
};

const colorToHex = (value) => {
  const parsed = parseColorInput(value);
  return parsed ? parsed.hex : null;
};

const buildEffectiveColorMap = (tokens, theme) => {
  const base = isRecord(theme?.tokens?.colors) ? theme.tokens.colors : {};
  const overrides = isRecord(tokens?.colors) ? tokens.colors : {};
  const map = {};
  for (const key of REQUIRED_COLORS) {
    const raw = overrides[key] !== undefined ? overrides[key] : base[key];
    if (typeof raw === 'string' && raw.trim()) map[key] = raw.trim();
  }
  return map;
};

const buildEffectiveColorsHex = (tokens, theme) => {
  const out = {};
  for (const [key, raw] of Object.entries(buildEffectiveColorMap(tokens, theme))) {
    const hex = colorToHex(raw);
    if (hex) out[key] = hex;
  }
  return out;
};

const relativeLuminance = (hex) => {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const contrastRatio = (hexA, hexB) => {
  const la = relativeLuminance(hexA); const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb); const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};

const checkContrast = (effectiveHexColors, touchedKeys = []) => {
  const touched = new Set(Array.isArray(touchedKeys) ? touchedKeys : []);
  const errors = []; const warnings = [];
  for (const [fg, bg] of CONTRAST_PAIRS) {
    if (!touched.has(fg) && !touched.has(bg)) continue;
    const fgHex = effectiveHexColors[fg]; const bgHex = effectiveHexColors[bg];
    if (!fgHex || !bgHex) continue;
    const ratio = contrastRatio(fgHex, bgHex);
    const rounded = Number(ratio.toFixed(2));
    if (ratio < 3) errors.push(`تباين الألوان بين "${fg}" و"${bg}" منخفض جدًا (${rounded}:1). الحد الأدنى المقبول هو 3:1.`);
    else if (ratio < 4.5) warnings.push(`تباين الألوان بين "${fg}" و"${bg}" أقل من الموصى به (${rounded}:1). يفضل 4.5:1 أو أعلى.`);
  }
  return { errors, warnings };
};

/* ------------------------------- tokens helpers ------------------------------ */

const normalizeFontName = (value) => {
  if (typeof value !== 'string') return null;
  const primary = value.split(',')[0].replace(/["']/g, '').trim();
  if (!primary) return null;
  return ALLOWED_FONTS.find((font) => font.toLowerCase() === primary.toLowerCase()) || null;
};

const normalizeFontSize = (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim().replace(/px$/i, '');
  if (!text || !/^\d+(?:\.\d+)?$/.test(text)) return null;
  const num = Number(text);
  return Number.isFinite(num) && num >= 14 && num <= 20 ? num : null;
};

const normalizeRadius = (value) => {
  if (typeof value === 'number') value = `${value}px`;
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(px|rem)?$/);
  if (!match) return null;
  const num = Number(match[1]); const unit = match[2] || 'px';
  if (!Number.isFinite(num) || num < 0) return null;
  if (unit === 'rem') return num * 16 > 32 ? null : `${fmt(num)}rem`;
  if (num === 999) return '999px';
  return num > 32 ? null : `${fmt(num)}px`;
};

const getEffectiveTypography = (tokens, theme) => {
  const base = isRecord(theme?.tokens?.typography) ? theme.tokens.typography : {};
  const over = isRecord(tokens?.typography) ? tokens.typography : {};
  const merged = { ...base, ...over };
  const baseFontSize = normalizeFontSize(merged.baseFontSize) || normalizeFontSize(merged.baseSize) || 16;
  return {
    headingFont: String(merged.headingFont || merged.fontFamily || ''),
    bodyFont: String(merged.bodyFont || merged.fontFamily || ''),
    baseFontSize,
  };
};

const getEffectiveShape = (tokens, theme) => ({
  ...(isRecord(theme?.tokens?.shape) ? theme.tokens.shape : {}),
  ...(isRecord(tokens?.shape) ? tokens.shape : {}),
});

const applyColors = (tokens, input) => {
  const working = deepClone(tokens);
  const errors = []; const touchedKeys = [];
  if (!isRecord(input)) return { tokens: working, errors: ['صيغة الألوان يجب أن تكون كائنًا.'], touchedKeys };
  working.colors = isRecord(working.colors) ? { ...working.colors } : {};
  for (const [key, rawValue] of Object.entries(input)) {
    if (!REQUIRED_COLOR_SET.has(key)) {
      errors.push(`مفتاح اللون "${key}" غير معروف. الألوان المتاحة: ${REQUIRED_COLORS.join('، ')}.`);
      continue;
    }
    const parsed = parseColorInput(rawValue);
    if (!parsed) {
      errors.push(`قيمة اللون "${key}" غير صالحة. استخدم #rrggbb أو ثلاثية HSL مثل "24 26% 16%".`);
      continue;
    }
    working.colors[key] = parsed.hsl;
    touchedKeys.push(key);
  }
  return { tokens: working, errors, touchedKeys };
};

const applyTypography = (tokens, input) => {
  const working = deepClone(tokens);
  const errors = [];
  if (!isRecord(input)) return { tokens: working, errors: ['صيغة الخطوط يجب أن تكون كائنًا.'] };
  working.typography = isRecord(working.typography) ? { ...working.typography } : {};
  let fontChanged = false;
  for (const field of ['headingFont', 'bodyFont']) {
    if (input[field] === undefined) continue;
    const canonical = normalizeFontName(input[field]);
    if (!canonical) {
      errors.push(`الخط "${String(input[field])}" غير متاح. الخطوط المتاحة: ${ALLOWED_FONTS.join('، ')}.`);
      continue;
    }
    working.typography[field] = canonical;
    fontChanged = true;
  }
  if (input.baseFontSize !== undefined) {
    const size = normalizeFontSize(input.baseFontSize);
    if (size === null) errors.push('حجم الخط الأساسي يجب أن يكون رقمًا بين 14 و20.');
    else { working.typography.baseFontSize = size; working.typography.baseSize = `${size}px`; }
  }
  if (fontChanged) {
    const legacy = working.typography.bodyFont || working.typography.headingFont;
    if (legacy) working.typography.fontFamily = legacy;
  }
  return { tokens: working, errors };
};

const applyShape = (tokens, input) => {
  const working = deepClone(tokens);
  const errors = [];
  if (!isRecord(input)) return { tokens: working, errors: ['صيغة الشكل يجب أن تكون كائنًا.'] };
  working.shape = isRecord(working.shape) ? { ...working.shape } : {};
  for (const key of ['borderRadius', 'buttonRadius']) {
    if (input[key] === undefined) continue;
    const normalized = normalizeRadius(input[key]);
    if (!normalized) {
      errors.push(`قيمة "${key}" غير صالحة. استخدم من 0 إلى 32px أو 999px أو ما يعادلها بـ rem.`);
      continue;
    }
    working.shape[key] = normalized;
  }
  return { tokens: working, errors };
};

/* --------------------------------- sections ---------------------------------- */

const sectionTypeOf = (section) => {
  if (typeof section === 'string') return section.trim();
  return isRecord(section) && typeof section.type === 'string' ? section.type.trim() : '';
};

const sectionVariantOf = (section) => {
  if (!isRecord(section)) return null;
  if (typeof section.variant === 'string' && section.variant.trim()) return section.variant.trim();
  if (isRecord(section.settings) && typeof section.settings.variant === 'string' && section.settings.variant.trim()) {
    return section.settings.variant.trim();
  }
  return null;
};

const sectionSettingsOf = (section) => (isRecord(section) && isRecord(section.settings) ? section.settings : {});

const toSectionObject = (section) => {
  if (typeof section === 'string') return { type: section.trim() };
  if (!isRecord(section)) return { type: '' };
  return { ...section, ...(isRecord(section.settings) ? { settings: { ...section.settings } } : {}) };
};

/**
 * Same order as the live store (`extractPageOverrides` in themeResolverCore.ts): a page can be saved
 * under `pages`, `pageOverrides` or both, and when both hold it the longer list is shown.
 */
const resolvePageSections = (tokens, theme, page) => {
  const saved = [tokens?.pageOverrides, tokens?.pages]
    .map((source) => (isRecord(source) && isRecord(source[page]) ? source[page].sections : null))
    .filter(Array.isArray);
  if (saved.length > 0) {
    return {
      source: 'custom',
      sections: saved.length > 1 && saved[1].length > saved[0].length ? saved[1] : saved[0],
    };
  }
  const themeSections = theme?.pages?.[page]?.sections;
  return { source: 'theme', sections: Array.isArray(themeSections) ? themeSections : [] };
};

const getSectionEntry = (type) => (
  Object.prototype.hasOwnProperty.call(sectionCatalog, type) ? sectionCatalog[type] : null
);
const getCatalogLabel = (type) => getSectionEntry(type)?.label || type;
const isEssentialType = (page, type) => Boolean(type && ESSENTIAL_PATTERNS[page] && ESSENTIAL_PATTERNS[page](type));
const isUrlLikeKey = (key, field) => {
  if (field?.type === 'url') return true;
  if (field && !['text', 'textarea'].includes(field.type)) return false;
  return /(link|url|image|href|src)$/i.test(String(key || ''));
};

const kindOf = (value) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value);

/** A list or object may only be replaced by one built like it: sections read these keys blindly. */
const sameShape = (current, next) => {
  if (kindOf(current) !== kindOf(next)) return false;
  if (Array.isArray(current)) {
    return next.every((item) => current.some((sample) => sameShape(sample, item)));
  }
  if (!isRecord(current)) return true;
  return Object.entries(next).every(
    ([key, value]) => Object.prototype.hasOwnProperty.call(current, key) && sameShape(current[key], value),
  );
};

const isSafeUrlValue = (value) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true; // clears the link or picture
  if (/[\s\\]/.test(trimmed)) return false;
  return /^\/(?!\/)/.test(trimmed) || /^https:\/\/./i.test(trimmed);
};

const validateSettingValue = (key, value, field, path, errors, depth = 0) => {
  if (value === undefined || value === null) return;
  if (typeof value === 'string' && value.length > MAX_TEXT_LENGTH) {
    errors.push(`قيمة الحقل "${path}" أطول من ${MAX_TEXT_LENGTH} حرف.`);
    return;
  }
  if (field && (Array.isArray(value) || isRecord(value))) {
    errors.push(`قيمة الحقل "${path}" غير صالحة.`);
    return;
  }
  if (field && (field.type === 'text' || field.type === 'textarea') && typeof value !== 'string') {
    errors.push(`قيمة الحقل "${path}" يجب أن تكون نصًا.`);
    return;
  }
  if (Array.isArray(value) || isRecord(value)) {
    if (depth >= 6) { errors.push(`القيمة في "${path}" متداخلة أكثر من اللازم.`); return; }
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        if (typeof item === 'string' && isUrlLikeKey(key, field) && !isSafeUrlValue(item)) {
          errors.push(`الرابط في "${path}[${i}]" يجب أن يبدأ بـ / أو https://.`);
        } else {
          validateSettingValue(key, item, null, `${path}[${i}]`, errors, depth + 1);
        }
      });
    } else {
      Object.entries(value).forEach(([childKey, childValue]) =>
        validateSettingValue(childKey, childValue, null, `${path}.${childKey}`, errors, depth + 1));
    }
    return;
  }
  if (isUrlLikeKey(key, field)) {
    if (!isSafeUrlValue(value)) errors.push(`الرابط في "${path}" يجب أن يبدأ بـ / أو https://.`);
    return;
  }
  if (!field) return;
  if (field.type === 'select') {
    const options = Array.isArray(field.options) ? field.options : [];
    if (!options.some((option) => String(option.value) === String(value))) {
      errors.push(`القيمة "${String(value)}" غير مسموحة للحقل "${path}". الخيارات المتاحة: ${options.map((o) => String(o.value)).join('، ')}.`);
    }
  } else if (field.type === 'checkbox') {
    if (typeof value !== 'boolean' && value !== 'true' && value !== 'false') {
      errors.push(`قيمة الحقل "${path}" يجب أن تكون نعم أو لا.`);
    }
  } else if (field.type === 'number') {
    const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)));
    if (!numeric) errors.push(`قيمة الحقل "${path}" يجب أن تكون رقمًا.`);
  }
};

const validateSettings = ({ type, settings, existingSettings = {} }) => {
  const errors = [];
  if (!isRecord(settings)) return ['إعدادات القسم يجب أن تكون كائنًا.'];
  const entry = getSectionEntry(type);
  const fields = new Map((entry?.fields || []).map((field) => [field.key, field]));
  const existingKeys = new Set(isRecord(existingSettings) ? Object.keys(existingSettings) : []);
  const validKeys = Array.from(new Set([...fields.keys(), ...existingKeys])).sort();
  for (const [key, value] of Object.entries(settings)) {
    const field = fields.get(key) || null;
    if (!field && !existingKeys.has(key)) {
      errors.push(validKeys.length
        ? `الحقل "${key}" غير معروف في القسم "${type}". الحقول المتاحة: ${validKeys.join('، ')}.`
        : `الحقل "${key}" غير معروف في القسم "${type}" ولا توجد حقول قابلة للتعديل.`);
      continue;
    }
    const current = existingKeys.has(key) ? existingSettings[key] : undefined;
    if (Array.isArray(current) || isRecord(current)) {
      if (!sameShape(current, value)) {
        errors.push(`الحقل "${key}" قائمة منظمة. ابعت القائمة كاملة بنفس شكل عناصرها الحالية.`);
        continue;
      }
      validateSettingValue(key, value, null, key, errors);
      continue;
    }
    validateSettingValue(key, value, field, key, errors);
  }
  return errors;
};

const applySectionOps = (tokens, theme, sectionOps) => {
  const working = deepClone(tokens);
  const errors = []; const changes = [];
  if (!Array.isArray(sectionOps)) {
    return { tokens: working, errors: ['قائمة تعديلات الأقسام يجب أن تكون مصفوفة.'], changes };
  }
  if (sectionOps.length > MAX_SECTION_OPS) errors.push(`عدد تعديلات الأقسام أكبر من ${MAX_SECTION_OPS}.`);

  const pageStates = new Map();
  const getPageState = (page) => {
    if (!pageStates.has(page)) {
      const sections = deepClone(resolvePageSections(working, theme, page).sections).map(toSectionObject);
      pageStates.set(page, {
        sections,
        dirty: false,
        baseEssential: sections.some((section) => isEssentialType(page, section.type)),
      });
    }
    return pageStates.get(page);
  };
  const normalizeOpPage = (rawPage) => {
    if (typeof rawPage !== 'string' || !rawPage.trim()) { errors.push('يجب تحديد الصفحة المطلوبة للتعديل.'); return ''; }
    const page = rawPage.trim();
    if (page === 'checkout') { errors.push('صفحة إتمام الطلب غير قابلة للتعديل.'); return ''; }
    if (!EDITABLE_PAGES.includes(page)) {
      errors.push(`الصفحة "${page}" غير مدعومة للتعديل. الصفحات المتاحة: ${EDITABLE_PAGES.join('، ')}.`);
      return '';
    }
    return page;
  };
  const checkExpectType = (page, index, arr, expectType) => {
    if (typeof expectType !== 'string' || !expectType.trim()) {
      errors.push(`يجب تحديد expectType للتعديل على القسم رقم ${index + 1} في صفحة "${page}".`);
      return null;
    }
    const actual = arr[index]?.type || '';
    if (actual !== expectType.trim()) {
      errors.push(`القسم رقم ${index + 1} في صفحة "${page}" نوعه "${actual || 'غير معروف'}" وليس "${expectType.trim()}".`);
      return null;
    }
    return actual;
  };
  const checkIndex = (page, index, arr, allowEnd = false) => {
    const max = allowEnd ? arr.length : arr.length - 1;
    if (!Number.isInteger(index) || index < 0 || index > max) {
      errors.push(`الفهرس ${index} غير صالح في صفحة "${page}".`);
      return false;
    }
    return true;
  };
  const pickChanged = (settings, patch) => {
    const source = isRecord(settings) ? settings : {};
    const out = {};
    for (const key of Object.keys(isRecord(patch) ? patch : {})) {
      if (source[key] !== undefined) out[key] = source[key];
    }
    return out;
  };

  sectionOps.forEach((rawOp, opIndex) => {
    if (!isRecord(rawOp)) { errors.push(`التعديل رقم ${opIndex + 1} غير صالح.`); return; }
    const op = typeof rawOp.op === 'string' ? rawOp.op.trim().toLowerCase() : '';
    const page = normalizeOpPage(rawOp.page);
    if (!page) return;
    if (!['update', 'add', 'remove', 'move'].includes(op)) {
      errors.push(`نوع التعديل "${rawOp.op || ''}" غير معروف.`);
      return;
    }
    const state = getPageState(page);
    const arr = state.sections;

    if (op === 'update') {
      if (!checkIndex(page, rawOp.index, arr)) return;
      const index = rawOp.index;
      const actualType = checkExpectType(page, index, arr, rawOp.expectType);
      if (!actualType) return;
      if (rawOp.variant !== undefined && (typeof rawOp.variant !== 'string' || !rawOp.variant.trim())) {
        errors.push(`نمط القسم "${actualType}" غير صالح.`);
        return;
      }
      const patch = rawOp.settings === undefined ? null : rawOp.settings;
      if (patch !== null) {
        if (!isRecord(patch)) { errors.push('إعدادات القسم يجب أن تكون كائنًا.'); return; }
        const settingErrors = validateSettings({ type: actualType, settings: patch, existingSettings: sectionSettingsOf(arr[index]) });
        if (settingErrors.length) { errors.push(...settingErrors); return; }
      }
      const current = arr[index];
      const before = { type: actualType, variant: current.variant || null, settings: pickChanged(current.settings, patch) };
      if (rawOp.variant !== undefined) current.variant = rawOp.variant.trim();
      if (patch) current.settings = { ...sectionSettingsOf(current), ...deepClone(patch) };
      state.dirty = true;
      changes.push({
        label: `sections.${page}[${index}]`, before,
        after: { type: actualType, variant: current.variant || null, settings: pickChanged(current.settings, patch) },
      });
      return;
    }

    if (op === 'add') {
      const type = typeof rawOp.type === 'string' ? rawOp.type.trim() : '';
      const entry = getSectionEntry(type);
      if (!entry) { errors.push(`القسم "${type || ''}" غير متاح للإضافة.`); return; }
      if (Array.isArray(entry.pages) && entry.pages.length > 0 && !entry.pages.includes(page)) {
        errors.push(`القسم "${type}" لا يمكن استخدامه في صفحة "${page}".`);
        return;
      }
      const index = rawOp.index === undefined || rawOp.index === null ? arr.length : rawOp.index;
      if (!checkIndex(page, index, arr, true)) return;
      if (rawOp.variant !== undefined && (typeof rawOp.variant !== 'string' || !rawOp.variant.trim())) {
        errors.push(`نمط القسم "${type}" غير صالح.`);
        return;
      }
      const settingsInput = rawOp.settings === undefined ? {} : rawOp.settings;
      if (!isRecord(settingsInput)) { errors.push('إعدادات القسم يجب أن تكون كائنًا.'); return; }
      const settingErrors = validateSettings({ type, settings: settingsInput, existingSettings: {} });
      if (settingErrors.length) { errors.push(...settingErrors); return; }
      const section = { type };
      if (rawOp.variant !== undefined) section.variant = rawOp.variant.trim();
      if (Object.keys(settingsInput).length > 0) section.settings = deepClone(settingsInput);
      arr.splice(index, 0, section);
      state.dirty = true;
      changes.push({ label: `sections.${page}.add`, before: null, after: type });
      return;
    }

    if (op === 'remove') {
      if (!checkIndex(page, rawOp.index, arr)) return;
      const actualType = checkExpectType(page, rawOp.index, arr, rawOp.expectType);
      if (!actualType) return;
      arr.splice(rawOp.index, 1);
      state.dirty = true;
      changes.push({ label: `sections.${page}.remove`, before: actualType, after: null });
      return;
    }

    if (op === 'move') {
      if (!checkIndex(page, rawOp.index, arr)) return;
      const actualType = checkExpectType(page, rawOp.index, arr, rawOp.expectType);
      if (!actualType) return;
      if (!Number.isInteger(rawOp.toIndex) || rawOp.toIndex < 0 || rawOp.toIndex >= arr.length) {
        errors.push(`الموضع الجديد ${rawOp.toIndex} غير صالح في صفحة "${page}".`);
        return;
      }
      const [item] = arr.splice(rawOp.index, 1);
      arr.splice(rawOp.toIndex, 0, item);
      state.dirty = true;
      changes.push({ label: `sections.${page}.move`, before: rawOp.index, after: rawOp.toIndex });
    }
  });

  for (const [page, state] of pageStates) {
    if (!state.dirty) continue;
    if (state.baseEssential && !state.sections.some((section) => isEssentialType(page, section.type))) {
      errors.push(`لا يمكن حذف آخر قسم أساسي من صفحة "${PAGE_LABELS[page] || page}".`);
    }
    const overrides = isRecord(working.pageOverrides) ? { ...working.pageOverrides } : {};
    const existingPage = isRecord(overrides[page]) ? { ...overrides[page] } : {};
    existingPage.sections = state.sections;
    overrides[page] = existingPage;
    working.pageOverrides = overrides;
    // A longer copy left under `pages` would win on the live store and undo a removal.
    if (isRecord(working.pages) && isRecord(working.pages[page])) {
      working.pages = { ...working.pages, [page]: { ...working.pages[page], sections: state.sections } };
    }
  }
  return { tokens: working, errors, changes };
};

/* ----------------------------- page serialization ---------------------------- */

const summarizeSettingValue = (value) => {
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 199)}…` : value;
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (isRecord(value)) return `{${Object.keys(value).length} fields}`;
  return value;
};

const MAX_DETAIL_CHARS = 3000;

const summarizeSettings = (settings, detailed = false) => {
  const out = {};
  if (!isRecord(settings)) return out;
  if (detailed && JSON.stringify(settings).length <= MAX_DETAIL_CHARS) return deepClone(settings);
  for (const [key, value] of Object.entries(settings)) out[key] = summarizeSettingValue(value);
  return out;
};

/** `detailed` returns whole lists, so they can be edited; the all-pages view only counts them. */
const listDesignPage = (tokens, theme, page, { detailed = false } = {}) => {
  const resolved = resolvePageSections(tokens, theme, page);
  return {
    source: resolved.source,
    sections: resolved.sections.map((section, index) => {
      const type = sectionTypeOf(section);
      return {
        index, type, label: getCatalogLabel(type),
        variant: sectionVariantOf(section), settings: summarizeSettings(sectionSettingsOf(section), detailed),
      };
    }),
  };
};

/* ---------------------------- synthetic validation --------------------------- */

const buildSyntheticTheme = ({ themeId, theme, tokens }) => {
  const themeTokens = isRecord(theme?.tokens) ? theme.tokens : {};
  const colors = {
    ...(isRecord(themeTokens.colors) ? themeTokens.colors : {}),
    ...(isRecord(tokens?.colors) ? tokens.colors : {}),
  };
  const typographyMerged = {
    ...(isRecord(themeTokens.typography) ? themeTokens.typography : {}),
    ...(isRecord(tokens?.typography) ? tokens.typography : {}),
  };
  const baseSizeRaw = typographyMerged.baseFontSize ?? typographyMerged.baseSize ?? '16px';
  const baseSize = /px$/i.test(String(baseSizeRaw)) ? String(baseSizeRaw) : `${baseSizeRaw}px`;
  const shape = {
    ...(isRecord(themeTokens.shape) ? themeTokens.shape : {}),
    ...(isRecord(tokens?.shape) ? tokens.shape : {}),
  };
  const pages = {};
  for (const page of EDITABLE_PAGES) {
    pages[page] = { sections: deepClone(resolvePageSections(tokens, theme, page).sections) };
  }
  return {
    id: themeId, name: theme?.name || themeId, direction: theme?.direction || 'rtl',
    tokens: { ...themeTokens, colors, typography: { ...typographyMerged, baseSize }, shape },
    pages,
    ...(theme?.customBlocks !== undefined ? { customBlocks: deepClone(theme.customBlocks) } : {}),
  };
};

const translateValidatorError = (message) => {
  const text = String(message || '');
  let m;
  if (/^Theme JSON is /.test(text)) return 'حجم التصميم أكبر من الحد المسموح به.';
  if ((m = text.match(/^Missing color token "([^"]+)"/))) return `اللون المطلوب "${m[1]}" غير موجود.`;
  if ((m = text.match(/^Missing typography token "([^"]+)"/))) return `إعداد الخط المطلوب "${m[1]}" غير موجود.`;
  if ((m = text.match(/^Missing shape token "([^"]+)"/))) return `إعداد الشكل المطلوب "${m[1]}" غير موجود.`;
  if ((m = text.match(/^Page "([^"]+)" must define a non-empty "sections" array/))) {
    return `الصفحة "${m[1]}" يجب أن تحتوي على قسم واحد على الأقل.`;
  }
  if ((m = text.match(/^Page "([^"]+)" uses unknown section "([^"]+)"/))) return `القسم "${m[2]}" غير معروف في صفحة "${m[1]}".`;
  if ((m = text.match(/^Page "([^"]+)" cannot use section "([^"]+)"/))) return `القسم "${m[2]}" لا يمكن استخدامه في صفحة "${m[1]}".`;
  if ((m = text.match(/^Page "([^"]+)" section "([^"]+)" uses unsupported variant "([^"]+)"/))) {
    return `النمط "${m[3]}" غير مدعوم للقسم "${m[2]}" في صفحة "${m[1]}".`;
  }
  if (/^Security:/.test(text)) return 'تم رفض محتوى أو رابط غير آمن في إعدادات التصميم.';
  if (/^Brand:/.test(text)) return 'اسم التصميم يحتوي على كلمة غير مسموحة.';
  if (/^direction must/.test(text)) return 'اتجاه القالب غير صالح.';
  if (/^Page "([^"]+)" contains an invalid section/.test(text)) return 'أحد الأقسام غير صالح لعدم وجود نوع له.';
  return 'إعدادات التصميم تحتوي على قيمة غير صالحة.';
};

const validatePayloadAgainstBase = (basePayload, nextPayload) => {
  const base = validateThemePayload(basePayload);
  const next = validateThemePayload(nextPayload);
  const isSizeError = (message) => /^Theme JSON is /.test(String(message || ''));
  const baseHasSizeError = base.errors.some(isSizeError);
  const counts = new Map();
  for (const error of base.errors) counts.set(error, (counts.get(error) || 0) + 1);
  const fresh = [];
  for (const error of next.errors) {
    if (isSizeError(error)) {
      if (!baseHasSizeError) fresh.push(error);
      continue;
    }
    const remaining = counts.get(error) || 0;
    if (remaining > 0) { counts.set(error, remaining - 1); continue; }
    fresh.push(error);
  }
  return Array.from(new Set(fresh.map(translateValidatorError)));
};

module.exports = {
  EDITABLE_PAGES, PAGE_LABELS, MAX_SECTION_OPS, MAX_TEXT_LENGTH, ALLOWED_FONTS, REQUIRED_COLORS,
  sectionCatalog, isRecord, deepClone, parseColorInput, colorToHex, normalizeHex, parseHslTriplet,
  formatHsl, contrastRatio, checkContrast, buildEffectiveColorMap, buildEffectiveColorsHex,
  getEffectiveTypography, getEffectiveShape, applyColors, applyTypography, applyShape,
  normalizeFontName, normalizeRadius, resolvePageSections, getSectionEntry, getCatalogLabel,
  isEssentialType, isSafeUrlValue, validateSettings, applySectionOps, summarizeSettings,
  listDesignPage, buildSyntheticTheme, validatePayloadAgainstBase, translateValidatorError,
};
