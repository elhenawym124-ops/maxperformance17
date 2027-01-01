// Pure marketplace content policy checks (Amazon, noon, Jumia). No I/O here.
const { findForeignBrand } = require('./marketplaceListingBrands');

const AMAZON_TITLE_MAX = 200;
const AMAZON_TITLE_WARN = 75;
const AMAZON_BANNED_TITLE_CHARS = /[!$?_^{}¬¦]/;
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'for', 'of', 'with', 'in', 'on', 'to', 'from', 'by',
  'و', 'في', 'من', 'مع', 'على', 'إلى', 'أو',
]);

const NOON_TITLE_MIN = 5;
const NOON_TITLE_MAX = 200;
const NOON_TITLE_WARN_SHORT = 20;
const NOON_TITLE_WARN_LONG = 160;
const NOON_BANNED_TITLE_CHARS = /[@^*#&$]/;
const NOON_BULLET_MAX = 250;
const NOON_DESC_MAX = 4000;
const NOON_DESC_MIN = 250;

const TEXT_FIELDS = [
  { field: 'titleEn', source: 'titleEn' },
  { field: 'titleAr', source: 'titleAr' },
  { field: 'descriptionEn', source: 'descriptionEn' },
  { field: 'descriptionAr', source: 'descriptionAr' },
  { field: 'bulletsEn', source: 'bulletsEn' },
  { field: 'bulletsAr', source: 'bulletsAr' },
];

const PROMO_PHRASES = [
  'free shipping', 'best seller', 'discount', 'sale',
  'شحن مجاني', 'خصم', 'الأكثر مبيعًا', 'أفضل سعر',
];

function isBlankValue(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0 || value.every((v) => isBlankValue(v));
  return false;
}

function str(value) {
  return value === undefined || value === null ? '' : String(value);
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeArabic(text) {
  return text.replace(/[\u064B-\u0652\u0640]/g, '');
}

function normalizeWord(word) {
  const lower = word.toLowerCase();
  if (lower.length > 2 && lower.endsWith('s')) return lower.slice(0, -1);
  return lower;
}

function words(text) {
  return str(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function hasWholeWord(text, word) {
  const escaped = escapeRegex(word).replace(/\s+/g, '\\s+');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu');
  return re.test(text);
}

function hasPhrase(text, phrase) {
  const haystack = normalizeArabic(str(text)).toLowerCase();
  const needle = normalizeArabic(phrase).toLowerCase();
  const escaped = escapeRegex(needle).replace(/\s+/g, '\\s+');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu');
  return re.test(haystack);
}

function bulletText(value) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !isBlankValue(item))
      .map((item) => str(item))
      .join('\n');
  }
  return isBlankValue(value) ? '' : str(value);
}

function resolveImages(images) {
  if (!Array.isArray(images)) return [];
  return images.map((img) => (typeof img === 'string' ? img.trim() : str(img?.url).trim()))
    .filter((img) => img !== '');
}

function hasLink(text) {
  if (/(https?:\/\/|www\.)/i.test(text)) return true;
  return /(^|[^a-z0-9-])[a-z0-9-]+\.(com|net|org|eg|sa|ae|co|io|shop|store|info|biz)(?![a-z0-9-])/i.test(text);
}

function hasEmail(text) {
  return /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text);
}

function hasHtmlTag(text) {
  return /<\s*\/?\s*[a-z][a-z0-9-]*(\s[^>]*)?\/?\s*>/i.test(text);
}

function addOnce(list, seen, field, rule, message) {
  const key = `${field}|${rule}`;
  if (seen.has(key)) return;
  seen.add(key);
  list.push({ field, message });
}

function amazonTitleIssues(draft, blockers, warnings, seenB, seenW) {
  [['titleEn', draft.titleEn], ['titleAr', draft.titleAr]].forEach(([field, value]) => {
    if (isBlankValue(value)) return;
    const title = str(value).trim();
    const len = title.length;
    if (len > AMAZON_TITLE_MAX) {
      addOnce(blockers, seenB, field, 'amazon-title-length', 'عنوان أمازون أطول من 200 حرف');
    } else if (len > AMAZON_TITLE_WARN) {
      addOnce(warnings, seenW, field, 'amazon-title-length', 'عنوان أمازون أطول من 75 حرفًا (الحد الجديد المعلن)');
    }

    let scan = title;
    const brand = str(draft.brand).trim();
    if (brand) {
      scan = scan.replace(new RegExp(escapeRegex(brand), 'gi'), ' ');
    }
    if (AMAZON_BANNED_TITLE_CHARS.test(scan)) {
      addOnce(blockers, seenB, field, 'amazon-title-chars', 'العنوان يحتوي على رموز ممنوعة على أمازون');
    }

    const counts = new Map();
    let repeated = false;
    words(title).forEach((raw) => {
      if (/^\d+$/.test(raw)) return;
      const norm = normalizeWord(raw);
      if (STOP_WORDS.has(norm) || STOP_WORDS.has(raw)) return;
      const next = (counts.get(norm) || 0) + 1;
      counts.set(norm, next);
      if (next > 2) repeated = true;
    });
    if (repeated) {
      addOnce(warnings, seenW, field, 'amazon-title-repeat', 'تكرار الكلمة نفسها أكثر من مرتين في العنوان');
    }
  });
}

function noonTitleIssues(draft, blockers, warnings, seenB, seenW) {
  const brand = str(draft.brand).trim();
  const brandIsGeneric = brand.toLowerCase() === 'generic';
  [['titleEn', draft.titleEn], ['titleAr', draft.titleAr]].forEach(([field, value]) => {
    if (isBlankValue(value)) return;
    const title = str(value).trim();
    const len = title.length;
    if (len < NOON_TITLE_MIN) {
      addOnce(blockers, seenB, field, 'noon-title-length', 'عنوان نون أقل من 5 أحرف');
    } else if (len > NOON_TITLE_MAX) {
      addOnce(blockers, seenB, field, 'noon-title-length', 'عنوان نون أطول من 200 حرف');
    } else if (len < NOON_TITLE_WARN_SHORT) {
      addOnce(warnings, seenW, field, 'noon-title-length', 'عنوان نون قصير (أقل من 20 حرفًا)');
    } else if (len > NOON_TITLE_WARN_LONG) {
      addOnce(warnings, seenW, field, 'noon-title-length', 'عنوان نون طويل (أكثر من 160 حرفًا)');
    }

    if (NOON_BANNED_TITLE_CHARS.test(title)) {
      addOnce(warnings, seenW, field, 'noon-title-chars', 'العنوان يحتوي على رموز قد ترفضها نون');
    }

    const latinWords = title.match(/[A-Za-z]{2,}/g) || [];
    if (latinWords.length > 0 && latinWords.every((w) => w === w.toUpperCase())) {
      addOnce(warnings, seenW, field, 'noon-title-caps', 'العنوان مكتوب كله بأحرف كبيرة');
    }

    const counts = new Map();
    let repeated = false;
    (title.match(/[\p{L}]+/gu) || []).forEach((raw) => {
      const lower = raw.toLowerCase();
      if (STOP_WORDS.has(lower) || lower.length < 2) return;
      const next = (counts.get(lower) || 0) + 1;
      counts.set(lower, next);
      if (next > 1) repeated = true;
    });
    if (repeated) {
      addOnce(warnings, seenW, field, 'noon-title-repeat', 'تكرار كلمة في العنوان');
    }

    if (brand && !brandIsGeneric && hasWholeWord(title, brand)) {
      addOnce(warnings, seenW, field, 'noon-title-brand', 'اسم العلامة التجارية موجود في العنوان');
    }
  });
}

function noonBulletIssues(draft, blockers, seenB) {
  [['bulletsEn', draft.bulletsEn], ['bulletsAr', draft.bulletsAr]].forEach(([field, value]) => {
    if (isBlankValue(value)) return;
    const list = Array.isArray(value) ? value : [value];
    if (list.some((item) => str(item).trim().length > NOON_BULLET_MAX)) {
      addOnce(blockers, seenB, field, 'noon-bullet-length', 'الوصف النقطي أطول من 250 حرفًا');
    }
  });
}

function noonDescriptionIssues(draft, blockers, warnings, seenB, seenW) {
  [['descriptionEn', draft.descriptionEn], ['descriptionAr', draft.descriptionAr]].forEach(([field, value]) => {
    if (isBlankValue(value)) return;
    const len = str(value).trim().length;
    if (len > NOON_DESC_MAX) {
      addOnce(blockers, seenB, field, 'noon-desc-length', 'الوصف أطول من 4000 حرف');
    } else if (len < NOON_DESC_MIN) {
      addOnce(warnings, seenW, field, 'noon-desc-length', 'الوصف قصير (أقل من 250 حرفًا)');
    }
  });
}

function noonImageIssues(images, warnings, seenW) {
  const list = resolveImages(images);
  if (list.length === 0) return;
  const first = list[0];
  let pathname = first;
  try {
    pathname = new URL(first).pathname;
  } catch {
    pathname = first.split(/[?#]/)[0];
  }
  if (!/\.(jpe?g)$/i.test(pathname)) {
    addOnce(warnings, seenW, 'images', 'noon-image-format', 'نون تقبل صور JPG فقط (jpg أو jpeg)');
  }
}

const MATERIAL_WORDS = new Set([
  'cotton', 'قطن', 'polyester', 'بوليستر', 'wool', 'صوف', 'silk', 'حرير', 'linen', 'كتان',
  'leather', 'جلد', 'metal', 'معدن', 'steel', 'stainless', 'wood', 'خشب', 'plastic', 'بلاستيك',
  'bamboo', 'خيزران', 'ceramic', 'سيراميك', 'glass', 'زجاج', 'rubber', 'مطاط', 'nylon', 'نايلون',
  'spandex', 'elastane', 'lycra', 'viscose', 'فيسكوز', 'denim', 'جينز', 'fleece', 'acrylic',
  'cashmere', 'كشمير', 'canvas', 'قماش', 'fabric', 'microfiber', 'مايكروفايبر', 'foam', 'فوم',
  'sponge', 'اسفنج', 'paper', 'ورق', 'cardboard', 'كرتون', 'concrete', 'cement', 'silicon',
  'silicone', 'سيليكون', 'aluminum', 'aluminium', 'الومنيوم', 'copper', 'نحاس', 'iron', 'حديد',
  'gold', 'ذهب', 'silver', 'فضة', 'brass', 'titanium', 'tin', 'zinc',
]);

const CLAIM_PATTERNS = [
  /(?<![\p{L}\p{N}])best(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])number\s+one(?![\p{L}\p{N}])/giu,
  /#\s*1(?!\d)/gu,
  /(?<![\p{L}\p{N}])original(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])افضل(?![\p{L}\p{N}])/gu,
  /(?<![\p{L}\p{N}])اصلي(?![\p{L}\p{N}])/gu,
  /(?<![\p{L}\p{N}])رقم\s*1(?!\d)/gu,
  /(?<![\p{L}\p{N}])مضمون\s*100/gu,
];
const MEDICAL_CLAIM_RE = /(?<![\p{L}\p{N}])(?:cures?|treats?|heals?|يعالج|يشفي|علاج\s+نهائي)(?![\p{L}\p{N}])/giu;

function normalizeClaimText(text) {
  return str(text)
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .toLowerCase();
}

function promoRanges(haystack) {
  const ranges = [];
  PROMO_PHRASES.forEach((phrase) => {
    const needle = normalizeClaimText(phrase).replace(/\s+/g, ' ');
    let from = 0;
    while (needle && from <= haystack.length) {
      const idx = haystack.indexOf(needle, from);
      if (idx === -1) break;
      ranges.push({ start: idx, end: idx + needle.length });
      from = idx + needle.length;
    }
  });
  return ranges;
}

function isCoveredByPromo(hit, ranges) {
  return ranges.some((range) => hit.start >= range.start && hit.end <= range.end);
}

function contentClaimIssues(draft, warnings, seenW) {
  TEXT_FIELDS.forEach(({ field, source }) => {
    const raw = draft[source];
    if (isBlankValue(raw)) return;
    const text = field.startsWith('bullets') ? bulletText(raw) : str(raw);
    if (isBlankValue(text)) return;
    const haystack = normalizeClaimText(text);
    const promos = promoRanges(haystack);

    const hits = [];
    CLAIM_PATTERNS.forEach((re) => {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(haystack)) !== null) {
        hits.push({ start: match.index, end: match.index + match[0].length });
        if (match[0].length === 0) re.lastIndex += 1;
      }
    });
    const hundredRe = /100\s*%/g;
    let match;
    while ((match = hundredRe.exec(haystack)) !== null) {
      const rest = haystack.slice(match.index + match[0].length);
      const word = (rest.match(/^\s*([\p{L}]+)/u) || [])[1];
      if (word && MATERIAL_WORDS.has(word)) continue;
      hits.push({ start: match.index, end: match.index + match[0].length });
    }
    if (hits.some((hit) => !isCoveredByPromo(hit, promos))) {
      addOnce(warnings, seenW, field, 'content-claim', 'يحتوي على ادعاء غير مسموح (أفضل/أصلي/100%)');
    }

    MEDICAL_CLAIM_RE.lastIndex = 0;
    if (MEDICAL_CLAIM_RE.test(haystack)) {
      addOnce(warnings, seenW, field, 'content-medical-claim', 'يحتوي على ادعاء طبي (علاج أو شفاء)');
    }
  });
}

function brandIssues(platform, draft, blockers, warnings, seenB, seenW) {
  TEXT_FIELDS.forEach(({ field, source }) => {
    const raw = draft[source];
    if (isBlankValue(raw)) return;
    const text = field.startsWith('bullets') ? bulletText(raw) : str(raw);
    if (isBlankValue(text)) return;
    const hit = findForeignBrand(text, draft.brand);
    if (!hit) return;
    if (hit.accessory) {
      addOnce(warnings, seenW, field, 'content-compat-brand', `يذكر علامة تجارية (${hit.brand}) كقطعة متوافقة/ملحق مع منتج آخر`);
      return;
    }
    const message = `يحتوي على علامة تجارية أخرى (${hit.brand}): إما أن تكون العلامة التجارية لهذا الإعلان هي ${hit.brand} مع تفويض، أو أزل الاسم من المحتوى`;
    if (platform === 'amazon' || platform === 'noon') {
      addOnce(blockers, seenB, field, 'content-foreign-brand', message);
    } else {
      addOnce(warnings, seenW, field, 'content-foreign-brand', message);
    }
  });
}

function amazonQuantityIssue(draft, warnings, seenW) {
  const patterns = [
    /طقم\s+(\d+)\s*قطع(?:ة)?/u,
    /(\d+)\s*قطع(?:ة)?/u,
    /set\s+of\s+(\d+)/i,
    /pack\s+of\s+(\d+)/i,
    /(\d+)\s*(?:pieces|pcs|piece|pc)\b/i,
  ];
  let count = 0;
  [draft.titleEn, draft.titleAr].forEach((value) => {
    if (count > 1 || isBlankValue(value)) return;
    const text = normalizeClaimText(value);
    patterns.forEach((re) => {
      const match = text.match(re);
      if (match && Number(match[1]) > 1) count = Number(match[1]);
    });
  });
  if (count > 1) {
    addOnce(warnings, seenW, 'images', 'amazon-title-quantity', `العنوان يذكر كمية (${count}): يجب أن تُظهر الصورة الرئيسية الكمية كاملة`);
  }
}

function allPlatformIssues(platform, draft, blockers, warnings, seenB, seenW) {
  const isNoon = platform === 'noon';
  const targetList = isNoon ? blockers : warnings;
  const targetSeen = isNoon ? seenB : seenW;

  TEXT_FIELDS.forEach(({ field, source }) => {
    const raw = draft[source];
    if (isBlankValue(raw)) return;
    const text = field.startsWith('bullets') ? bulletText(raw) : str(raw);
    if (isBlankValue(text)) return;

    if (hasLink(text)) {
      addOnce(targetList, targetSeen, field, 'content-link', 'يحتوي على رابط');
    }
    if (hasEmail(text)) {
      addOnce(targetList, targetSeen, field, 'content-email', 'يحتوي على بريد إلكتروني');
    }
    const htmlAllowed = platform === 'jumia' && field.startsWith('description');
    if (!htmlAllowed && hasHtmlTag(text)) {
      addOnce(targetList, targetSeen, field, 'content-html', 'يحتوي على وسم HTML');
    }
    if (field.startsWith('title') || field.startsWith('bullets')) {
      if (PROMO_PHRASES.some((phrase) => hasPhrase(text, phrase))) {
        addOnce(warnings, seenW, field, 'content-promo', 'يحتوي على عبارة ترويجية');
      }
    }
  });
}

function policyIssues({ platform, draft, images } = {}) {
  const plat = String(platform || '').toLowerCase();
  const d = draft && typeof draft === 'object' ? draft : {};
  const blockers = [];
  const warnings = [];
  const seenB = new Set();
  const seenW = new Set();

  if (plat === 'amazon') {
    amazonTitleIssues(d, blockers, warnings, seenB, seenW);
    amazonQuantityIssue(d, warnings, seenW);
  } else if (plat === 'noon') {
    noonTitleIssues(d, blockers, warnings, seenB, seenW);
    noonBulletIssues(d, blockers, seenB);
    noonDescriptionIssues(d, blockers, warnings, seenB, seenW);
    noonImageIssues(images, warnings, seenW);
  }

  allPlatformIssues(plat, d, blockers, warnings, seenB, seenW);
  brandIssues(plat, d, blockers, warnings, seenB, seenW);
  contentClaimIssues(d, warnings, seenW);

  return { blockers, warnings };
}

module.exports = { policyIssues };
