/**
 * Turbo Governorate Mapper Utilities
 * دوال مطابقة وتطبيع المحافظات والمدن لشحن Turbo
 * تم تزويدها بمعالج توحيد الحروف العربية وقاموس الأحياء المصرية والتعامل الذكي مع المناطق المركبة
 */

const {
  GOVERNORATE_MAP,
  CITY_TO_GOVERNMENT_MAP,
  DISTRICT_TO_GOVERNMENT_MAP,
  COMPOUND_SHIPPING_ZONES,
  FALLBACK_GOVERNMENTS
} = require('./constants');
const { cleanLocationName } = require('./addressParser');

/**
 * توحيد ومعالجة النصوص والحروف العربية لضمان دقة المطابقة
 * يعالج الهمزات، التاء المربوطة والهاء، الياء والألف المقصورة، التشكيل والتطويل
 */
function normalizeArabic(text) {
  if (!text) return '';
  return String(text).toLowerCase().trim()
    .replace(/[\u0660-\u0669]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '') // تنوين وتشكيل
    .replace(/\u0640/g, '') // تطويل
    .replace(/[،؛؟٪٫٬٭۔]/g, ' ') // علامات الترقيم العربية فواصل وليست جزءاً من الكلمة
    .replace(/[^a-z0-9\u0600-\u06FF\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * فحص ما إذا كان النص يشير لمنطقة شحن مركبة (مثل أطراف القاهرة والجيزة)
 */
function isCompoundShippingZone(text) {
  if (!text) return false;
  const normalized = normalizeArabic(text);
  if (!normalized) return false;

  for (const zone of (COMPOUND_SHIPPING_ZONES || [])) {
    if (normalized === normalizeArabic(zone) || normalized.includes(normalizeArabic(zone))) {
      return true;
    }
  }

  if (normalized === '28') {
    return true;
  }

  // كشف إضافي بالكلمات الدلالية
  if (normalized.includes('اطراف') && (normalized.includes('قاهره') || normalized.includes('جيزه'))) {
    return true;
  }
  if (normalized.includes('قاهره') && normalized.includes('جيزه')) {
    return true;
  }

  return false;
}

/**
 * فحص ما إذا كانت القيمة المدخلة فارغة أو تدل على عدم التحديد
 */
function isUnspecified(val) {
  if (!val) return true;
  const n = normalizeArabic(val);
  const invalidKeywords = ['غير محدد', 'غيرمعروف', 'غير معروف', 'unknown', 'none', 'null', 'undefined', 'لا يوجد', 'بدون'];
  return invalidKeywords.includes(n) || n.length < 2;
}

function normalizeArabicKeepDelimiters(text) {
  if (!text) return '';
  return String(text).toLowerCase().trim()
    .replace(/[\u0660-\u0669]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    // العنوان قد يصل كـ JSON خام أو منتهياً بنقطة؛ تبقى نقطة "ش." لأنها جزء من بادئة الشارع
    .replace(/["'“”«»(){}[\]:;؛؟!\\]|(?<!ش)\./g, ' ');
}

const STREET_OR_LANDMARK_PREFIX =
  '(?:شارع|ش\\.?|طريق|جسر|كوبري|كوبرى|محور|نفق|ميدان|كورنيش|ترعه|مزلقان|عماره|عمارات|برج|ابراج|مسجد|جامع|كنيسه|مدرسه|مستشفي|نادي|نادى|مول|موقف|محطه|مصنع|شركه|صيدليه|بنك|فندق|سينما|حديقه)';

const MULTI_WORD_ROAD_TOKENS =
  '(?:مصر|القاهره|الجيزه|اسكندريه|الاسكندريه|السويس|الاسماعيليه|بورسعيد|الفيوم|بنها|المنصوره|الزقازيق|طنطا|دمياط|الساحل|العلمين|الواحات|اسيوط|اسوان|شبرا|الهرم|فيصل|النيل|البحر|الصحراوي|الزراعي|الدائري|السريع|الجديد|القديم|الغربي|الشرقي|الاعظم)';

const MULTI_WORD_PLACE_NAMES =
  '(?:(?:6|السادس\\s+من)\\s+اكتوبر|15\\s+مايو|26\\s+يوليو|بني\\s+سويف|كفر\\s+الشيخ|شرم\\s+الشيخ|مرسي\\s+مطروح|بور\\s+سعيد|برج\\s+العرب|العين\\s+السخنه|العاشر\\s+من\\s+رمضان|الشيخ\\s+زايد|مدينه\\s+نصر|مصر\\s+الجديده|القاهره\\s+الجديده|وادي\\s+النطرون|الوادي\\s+الجديد|البحر\\s+الاحمر|شمال\\s+سيناء|جنوب\\s+سيناء|راس\\s+سدر|مرسي\\s+علم|ابو\\s+تشت|نجع\\s+حمادي|كوم\\s+امبو|شبين\\s+الكوم|شبرا\\s+الخيمه|المحله\\s+الكبري)';

/**
 * إزالة أسماء الشوارع والجسور والطرق والمعالم المركبة قبل البحث عن اسم المحافظة أو المدينة
 * (مثل: جسر السويس، طريق السويس، طريق مصر إسكندرية، شارع بورسعيد، ميدان الإسماعيلية، عمارات العبور، حديقة بدر)
 */
function stripStreetAndLandmarkGovPhrases(text) {
  if (!text) return '';
  let cleaned = normalizeArabicKeepDelimiters(text);
  // 1. محاور وطرق وجسور متعددة الكلمات (مثل طريق مصر اسكندريه الصحراوي، جسر السويس، كوبري 6 اكتوبر)
  const roadRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])(?:(?:شارع|ش\\.?)\\s+مصر\\s+(?:ال)?اسكندريه|(?:طريق|محور|كوبري|نفق|جسر|كورنيش)\\s+${MULTI_WORD_ROAD_TOKENS}(?:\\s+${MULTI_WORD_ROAD_TOKENS})*)(?=[\\s,،\\-–\\/|]|$)`,
    'gi'
  );
  cleaned = cleaned.replace(roadRegex, '$1 ');

  // 2. أي بادئة شارع/معلم متبوعة باسم مركب (مثل شارع 6 اكتوبر، ميدان بني سويف، برج كفر الشيخ)
  const multiPlaceRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])${STREET_OR_LANDMARK_PREFIX}\\s+${MULTI_WORD_PLACE_NAMES}(?=[\\s,،\\-–\\/|]|$)`,
    'gi'
  );
  cleaned = cleaned.replace(multiPlaceRegex, '$1 ');

  // 3. أي بادئة شارع/معلم متبوعة بكلمة واحدة (مثل شارع بورسعيد، جسر السويس، ميدان الاسماعيليه، عمارات العبور، حديقه بدر)
  const singlePlaceRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])${STREET_OR_LANDMARK_PREFIX}\\s+[^\\s,،\\-–\\/|]+(?=[\\s,،\\-–\\/|]|$)`,
    'gi'
  );
  cleaned = cleaned.replace(singlePlaceRegex, '$1 ');

  return cleaned.replace(/\s+/g, ' ').trim();
}

// "شرقية/غربية" بعد هذه الأحياء تصف جزءاً من الحي وليست محافظة (عين شمس الشرقية، العمرانية الغربية)
const DIRECTIONAL_NEIGHBOURHOOD_RE =
  /(^|[\s\d,،\-–\/|])([وفبل]{0,2}(?:عين\s+شمس|(?:ال)?عمرانيه|عزبه\s+النخل|(?:ال)?مرج|مساكن))\s+(?:ال)?(?:شرقيه|غربيه)(?=[\s,،\-–\/|]|$)/g;

/**
 * النص الذي يجوز قراءة اسم المحافظة منه: بدون أسماء الشوارع/المعالم وبدون صفات الأحياء الاتجاهية
 */
function getGovernorateSearchText(text) {
  return normalizeArabic(stripStreetAndLandmarkGovPhrases(
    normalizeArabicKeepDelimiters(text).replace(DIRECTIONAL_NEIGHBOURHOOD_RE, '$1$2')
  ));
}

// "ش محسن رشدي" اسم شخص وليس حي رشدي بالإسكندرية، فلا يكفي لنقل طلب محافظته القاهرة/الجيزة
const RUSHDY_STREET_RE =
  /(^|[\s\d,،\-–\/|])(?:شارع|ش\.?)\s+[^\s,،\-–\/|]+\s+رشدي(?=[\s,،\-–\/|]|$)/g;

/**
 * استنتاج المحافظة من سياق طلب محافظته المختارة القاهرة/الجيزة/أطرافهما
 */
function inferRelocationGovernorate(text) {
  return inferGovernorateFromText(normalizeArabicKeepDelimiters(text).replace(RUSHDY_STREET_RE, '$1 '));
}

const LANDMARK_DISTRICT_PREFIXES = [
  'شارع', 'طريق', 'جسر', 'كوبري', 'محور', 'نفق', 'ميدان', 'كورنيش',
  'عمارات', 'عماره', 'برج', 'ابراج', 'محطه', 'سوق', 'مساكن'
];

function isLandmarkNamedPlace(normalizedKey) {
  return LANDMARK_DISTRICT_PREFIXES.some(prefix => normalizedKey === prefix || normalizedKey.startsWith(`${prefix} `));
}

function isNumericKey(normalizedKey) {
  return /^\d+$/.test(normalizedKey);
}

/**
 * استنتاج المحافظة من النص الكامل للعنوان أو المدينة باستخدام قاموس الأحياء والمدن
 */
function inferGovernorateFromText(text, allowedGovs = null) {
  if (!text) return null;
  const normalizedFull = normalizeArabic(text);
  if (!normalizedFull || normalizedFull.length < 2) return null;
  const normalizedStripped = getGovernorateSearchText(text);
  const allowedSet = Array.isArray(allowedGovs) ? new Set(allowedGovs.map(g => normalizeArabic(g))) : null;
  const isAllowed = (gov) => !allowedSet || allowedSet.has(normalizeArabic(gov));
  const CAIRO_GIZA_ZONES = ['القاهرة', 'الجيزة', 'أطراف القاهرة والجيزة'];

  const govEntries = Object.entries(GOVERNORATE_MAP || {});
  const explicitSorted = [...govEntries].sort(([a], [b]) => normalizeArabic(b).length - normalizeArabic(a).length);

  // 0. المحافظة الصريحة غير القاهرة/الجيزة على النص المنقّى من أسماء الشوارع والمعالم
  // (مثال: "السويس، حي فيصل" تبقى السويس، بينما "طريق السويس" لا تُحسب السويس)
  if (normalizedStripped) {
    for (const [key, gov] of explicitSorted) {
      if (!isAllowed(gov) || CAIRO_GIZA_ZONES.includes(gov)) continue;
      const nKey = normalizeArabic(key);
      if (isNumericKey(nKey) || nKey.length < 3) continue;
      if (containsArabicTerm(normalizedStripped, nKey)) return gov;
    }
  }

  // 1. أفضل مطابقة من الأحياء/المدن/المناطق المركبة أولاً (الأطول أولاً)،
  // مع استثناء الأحياء ذات الأسماء المركبة كمعالم/شوارع (مثل "جسر السويس"، "ميدان الجيزة"، "سوق العبور")
  // لأنها أسماء أماكن رسمية وليست أسماء شوارع عابرة.
  // مهم: مطابقة الأحياء/المدن (مثل الشروق/الرحاب/مدينتي/أوسيم/الصف) تتقدم على أسماء المحافظات العامة
  // (مثل "الجيزة" أو "القاهرة") حتى لا تبتلع المحافظة العامة المنطقة المركبة.
  const best = { gov: null, len: 0 };
  const consider = (gov, nKey) => {
    if (!isAllowed(gov) || nKey.length < 3) return;
    if (nKey.length > best.len) {
      best.gov = gov;
      best.len = nKey.length;
    }
  };

  for (const [district, gov] of Object.entries(DISTRICT_TO_GOVERNMENT_MAP || {})) {
    const nDist = normalizeArabic(district);
    if (isLandmarkNamedPlace(nDist) && containsArabicTerm(normalizedFull, nDist)) {
      consider(gov, nDist);
    }
  }

  if (normalizedStripped) {
    for (const [district, gov] of Object.entries(DISTRICT_TO_GOVERNMENT_MAP || {})) {
      const nDist = normalizeArabic(district);
      if (!isLandmarkNamedPlace(nDist) && containsArabicTerm(normalizedStripped, nDist)) {
        consider(gov, nDist);
      }
    }
    for (const [city, gov] of Object.entries(CITY_TO_GOVERNMENT_MAP || {})) {
      const nCity = normalizeArabic(city);
      // أسماء المحافظات العامة نفسها (القاهرة/الجيزة/الإسكندرية...) تُعامل كأسماء محافظات عامة وليست أحياءً/مدناً،
      // حتى لا تتغلب على المناطق المركبة مثل الشروق/الرحاب/مدينتي/أوسيم/الصف.
      if (nCity === normalizeArabic(gov)) continue;
      if (containsArabicTerm(normalizedStripped, nCity)) consider(gov, nCity);
    }
  }

  if (best.gov) return best.gov;

  // 2. بعد ذلك فقط: أسماء المحافظات/المناطق العامة (القاهرة/الجيزة/أطراف...) على النص المنقّى
  if (normalizedStripped) {
    for (const [key, gov] of govEntries) {
      const nKey = normalizeArabic(key);
      if (isNumericKey(nKey)) continue;
      if (containsArabicTerm(normalizedStripped, nKey)) consider(gov, nKey);
    }
  }

  return best.gov;
}

const ARABIC_TERM_RE = /^[\u0621-\u064A]+$/;
const ARABIC_PROCLITIC_CHARS = ['و', 'ف', 'ب', 'ل', 'ك'];
const ARABIC_PROCLITIC_PREFIXES = (() => {
  const prefixes = new Set();
  for (const first of ['', ...ARABIC_PROCLITIC_CHARS]) {
    for (const second of ['', ...ARABIC_PROCLITIC_CHARS]) {
      const prefix = `${first}${second}`;
      if (prefix) prefixes.add(prefix);
    }
  }
  return prefixes;
})();

function tokenMatchesArabicWord(token, word) {
  if (token === word) return true;
  if (!word || word.length < 2 || !ARABIC_TERM_RE.test(word)) return false;
  // ل + ال → لل (مثل للقاهرة/للجيزة، وللقاهرة)
  if (word.startsWith('ال') && word.length > 3) {
    const bare = word.slice(2);
    if (token === `لل${bare}` || token === `ولل${bare}` || token === `فلل${bare}`) return true;
  }
  // حروف الجر والعطف الملتصقة ببداية الكلمة: ب/ل/و/ف/ك ومثلها (بالقاهرة، بالإسكندرية، وبالقاهرة، فبالإسكندرية، كالسويس...)
  if (token.length <= word.length) return false;
  const prefixLength = token.length - word.length;
  if (prefixLength > 2 || !token.endsWith(word)) return false;
  return ARABIC_PROCLITIC_PREFIXES.has(token.slice(0, prefixLength));
}

function containsArabicTerm(normalizedText, normalizedTerm) {
  if (!normalizedText || !normalizedTerm) return false;
  if (normalizedText === normalizedTerm) return true;
  const textTokens = String(normalizedText).split(/\s+/).filter(Boolean);
  const termTokens = String(normalizedTerm).split(/\s+/).filter(Boolean);
  if (termTokens.length === 0 || termTokens.length > textTokens.length) return false;
  for (let start = 0; start <= textTokens.length - termTokens.length; start += 1) {
    if (!tokenMatchesArabicWord(textTokens[start], termTokens[0])) continue;
    let matched = true;
    for (let offset = 1; offset < termTokens.length; offset += 1) {
      if (textTokens[start + offset] !== termTokens[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/**
 * استخراج الاسم الرسمي لمحافظة تربو مع دعم التطبيع والاستنتاج وحل المناطق المركبة
 */
function getTurboGovernorateName(governorate, contextCity = '', fullAddress = '') {
  const cleanedGov = cleanLocationName(governorate);
  const trimmed = String(cleanedGov || '').trim();

  // 1. إذا كانت المحافظة المدخلة هي منطقة مركبة في تربو (مثل أطراف القاهرة والجيزة أو أطراف الجيزة والقاهرة أو 28)
  if (isCompoundShippingZone(cleanedGov) || trimmed === '28') {
    const combinedContext = `${contextCity || ''} ${fullAddress || ''}`;
    // التحقق إذا كان العميل أدخل محافظة أخرى بعيدة صراحة في العنوان (مثل الإسكندرية، الدقهلية، سوهاج)
    const otherGov = inferRelocationGovernorate(combinedContext);
    if (otherGov && !['القاهرة', 'الجيزة', 'أطراف القاهرة والجيزة'].includes(otherGov)) {
      return otherGov;
    }
    return 'أطراف القاهرة والجيزة';
  }

  // تحديد ما إذا كانت المحافظة المدخلة صراحةً محافظة غير القاهرة/الجيزة (مثل الدقهلية، الإسكندرية...)
  // حتى لا تطغى مطابقة نصية فرعية داخل الشارع (مثل "شارع بدر" أو "الصفا") على المحافظة الحقيقية
  let explicitDirectGov = null;
  if (trimmed && GOVERNORATE_MAP[trimmed]) {
    explicitDirectGov = GOVERNORATE_MAP[trimmed];
  } else if (trimmed && !isUnspecified(trimmed)) {
    const nTrimmed = normalizeArabic(cleanedGov);
    for (const [key, value] of Object.entries(GOVERNORATE_MAP)) {
      if (normalizeArabic(key) === nTrimmed || normalizeArabic(value) === nTrimmed) {
        explicitDirectGov = value;
        break;
      }
    }
  }

  const isExplicitNonCairoGiza = Boolean(
    explicitDirectGov && !['القاهرة', 'الجيزة', 'أطراف القاهرة والجيزة'].includes(explicitDirectGov)
  );

  // 2. فحص استباقي: إذا كان العنوان أو المدينة يحتوي على مناطق تتبع أطراف القاهرة والجيزة في تربو
  // (فقط إذا لم تكن المحافظة الصريحة محافظة بعيدة عن القاهرة/الجيزة، مع مطابقة حدود الكلمات)
  if (!isExplicitNonCairoGiza && (contextCity || fullAddress)) {
    const combined = `${contextCity || ''} ${fullAddress || ''}`;
    const compoundDistricts = [
      'حدائق الاهرام', 'حدائق الأهرام', 'هضبة الاهرام', 'هضبة الأهرام',
      'حدائق اكتوبر', 'حدائق أكتوبر', 'حدائق المهندسين', 'حدائق العاصمة',
      'سكن مصر حدائق اكتوبر', 'كمباوند الواحه حدائق اكتوبر',
      '6 اكتوبر', '6 أكتوبر', 'اكتوبر', 'أكتوبر', 'مدينة 6 اكتوبر', 'مدينة 6 أكتوبر', 'أكتوبر الجديدة', 'اكتوبر الجديدة',
      'اكتوبر الحي الرابع', '6 أكتوبر الحي المتميز', 'اكتوبر حي الاندلس', '6اكتوبر مساكن الشباب',
      'الشيخ زايد', 'زايد', 'مدينة الشيخ زايد', 'الياسمين الشيخ زايد', 'دار مصر زايد', 'جنه زايد', 'جنة زايد',
      'بيفرلي هيلز', 'بفيلرى هيلز', 'الربوة', 'بالم هيلز', 'بالم هليز', 'الخمائل', 'سوديك', 'زايد 2000',
      'العاصمة الادارية', 'العاصمة الإدارية', 'العاصمة الادارية الجديدة', 'العاصمة الإدارية الجديدة',
      'الحي الحكومي العاصمة', 'حي المال العاصمة', 'حى المال العاصمة', 'الاحياء السكنية العاصمة', 'البرج الايقونى', 'البرج الأيقوني',
      'القرية الذكية', 'نيو جيزة', 'وصلة دهشور', 'طريق الواحات', 'الحزام الاخضر', 'الحزام الأخضر',
      'دريم لاند', 'هرم سيتي', 'مدينة الفردوس', 'حي الاشجار', 'حي الأشجار', 'اشجار سيتي', 'أشجار سيتي', 'ابني بيتك',
      'المناشي', 'المنصورية', 'منشأة القناطر', 'كفر حكيم', 'بهرمس', 'برقاش', 'برطس',
      'القاهرة الجديدة', 'القاهره الجديده', 'التجمع', 'التجمع الاول', 'التجمع الأول', 'التجمع الثالث', 'التجمع الخامس', 'تجمع اول', 'تجمع ثالث', 'تجمع خامس',
      'مدينتي', 'مدينتى', 'الرحاب', 'الرحاب 2', 'الرحاب2', 'الشروق', 'مدينة الشروق', 'بدر', 'مدينة بدر',
      'العبور', 'مدينة العبور', 'سوق العبور', 'المستقبل', 'مدينة المستقبل', 'هليوبوليس الجديدة', 'القطامية', 'القطاميه',
      'البدرشين', 'الحوامدية', 'الحوامديه', 'العياط', 'الصف', 'اطفيح', 'أطفيح', 'شبرامنت', 'ابو النمرس', 'أبو النمرس', 'دهشور', 'سقارة', 'سقاره', 'المنوات'
    ];
    const nStrippedCombined = normalizeArabic(stripStreetAndLandmarkGovPhrases(combined));
    if (nStrippedCombined && compoundDistricts.some(d => containsArabicTerm(nStrippedCombined, normalizeArabic(d)))) {
      return 'أطراف القاهرة والجيزة';
    }
  }

  // Direct key check in GOVERNORATE_MAP (handles numeric IDs '1', '2' and exact keys)
  if (
    explicitDirectGov &&
    ['القاهرة', 'الجيزة', 'أطراف القاهرة والجيزة'].includes(explicitDirectGov) &&
    (contextCity || fullAddress)
  ) {
    const inferredContext = inferRelocationGovernorate(`${contextCity || ''} ${fullAddress || ''}`);
    if (inferredContext && inferredContext !== explicitDirectGov) {
      return inferredContext;
    }
  }
  if (explicitDirectGov) {
    return explicitDirectGov;
  }

  // 3. إذا كانت المحافظة فارغة أو غير محددة، نستنتجها من المدينة والعنوان
  if (!trimmed || isUnspecified(trimmed)) {
    const combinedContext = `${contextCity || ''} ${fullAddress || ''}`;
    const inferred = inferGovernorateFromText(combinedContext);
    if (inferred) return inferred;
    if (contextCity && !isUnspecified(contextCity)) {
      return findGovernmentByCity(contextCity, null, fullAddress);
    }
    return null;
  }

  const nGov = normalizeArabic(cleanedGov);

  // 3. مطابقة مباشرة وتطبيعية دقيقة مع GOVERNORATE_MAP
  for (const [key, value] of Object.entries(GOVERNORATE_MAP)) {
    if (normalizeArabic(key) === nGov || normalizeArabic(value) === nGov) {
      return value;
    }
  }

  // 4. مطابقة مع قاموس الأحياء والمدن
  if (DISTRICT_TO_GOVERNMENT_MAP) {
    for (const [district, gov] of Object.entries(DISTRICT_TO_GOVERNMENT_MAP)) {
      if (normalizeArabic(district) === nGov) {
        return gov;
      }
    }
  }

  // 4b. استنتاج من نفس المدخل بعد التطبيع (يشمل حروف الجر الملتصقة والمناطق المركبة مثل "بالقاهرة الجديدة")
  const inferredFromInput = inferGovernorateFromText(cleanedGov);
  if (inferredFromInput) return inferredFromInput;

  // 5. مطابقة بحدود الكلمات مع أسماء المحافظات بعد استبعاد أسماء الشوارع والمعالم
  const nGovStripped = normalizeArabic(stripStreetAndLandmarkGovPhrases(cleanedGov));
  if (nGovStripped) {
    const sortedEntries = Object.entries(GOVERNORATE_MAP)
      .sort(([a], [b]) => b.length - a.length);

    for (const [key, value] of sortedEntries) {
      const nKey = normalizeArabic(key);
      if (nKey.length >= 3 && (containsArabicTerm(nGovStripped, nKey) || (nGovStripped.length >= 4 && containsArabicTerm(nKey, nGovStripped)))) {
        return value;
      }
    }
  }

  // 6. استنتاج من سياق المدينة أو العنوان كحل احتياطي
  if (contextCity || fullAddress) {
    const inferred = inferGovernorateFromText(`${contextCity} ${fullAddress}`);
    if (inferred) return inferred;
  }

  return nGovStripped ? (cleanedGov || null) : null;
}

/**
 * استخراج المحافظة بدلالة المدينة أو الحي
 */
function findGovernmentByCity(cityName, governments = null, fullAddress = '') {
  if (!cityName && !fullAddress) return 'القاهرة';

  const cleanCity = cleanLocationName(cityName);

  // إذا كانت المدينة تشير لمنطقة مركبة
  if (isCompoundShippingZone(cleanCity)) {
    const inferred = inferGovernorateFromText(fullAddress);
    return inferred || 'القاهرة';
  }

  const allowedGovNames = Array.isArray(governments) && governments.length > 0
    ? governments.map(g => g?.name).filter(Boolean)
    : null;

  const resolveGovName = (gov) => {
    if (!gov) return null;
    if (Array.isArray(governments) && governments.length > 0) {
      const target = normalizeArabic(gov);
      const match = governments.find(g => normalizeArabic(g?.name) === target);
      if (match) return match.name;
    }
    return gov;
  };

  let inferred = null;
  if (cleanCity && !isUnspecified(cleanCity)) {
    inferred = inferGovernorateFromText(cleanCity, allowedGovNames);
  }
  if (!inferred && fullAddress) {
    inferred = inferGovernorateFromText(fullAddress, allowedGovNames);
  }
  if (inferred) return resolveGovName(inferred);

  const fallback = getTurboGovernorateName(cityName || '', '', fullAddress);
  return (fallback && !isUnspecified(fallback)) ? fallback : 'القاهرة';
}

module.exports = {
  normalizeArabic,
  containsArabicTerm,
  stripStreetAndLandmarkGovPhrases,
  getGovernorateSearchText,
  isCompoundShippingZone,
  isUnspecified,
  inferGovernorateFromText,
  getTurboGovernorateName,
  findGovernmentByCity
};
