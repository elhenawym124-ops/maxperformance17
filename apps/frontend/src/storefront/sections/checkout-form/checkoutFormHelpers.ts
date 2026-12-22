import { getGovernorateByName } from '../../../constants/egyptGovernorates';
import type { CheckoutFormVariant, GovernorateOption } from './checkoutFormTypes';

export const fieldIds = {
  customerName: 'checkout-customer-name',
  email: 'checkout-email',
  phone: 'checkout-phone',
  address: 'checkout-address',
  city: 'checkout-city',
  governorate: 'checkout-governorate',
  notes: 'checkout-notes',
} as const;

export const normalizeVariant = (value: unknown): CheckoutFormVariant => {
  if (typeof value !== 'string') {
    return 'standard';
  }

  const normalizedValue = value.trim().toLowerCase();
  if (
    normalizedValue === 'split' ||
    normalizedValue === 'compact' ||
    normalizedValue === 'standard' ||
    normalizedValue === 'market-checkout' ||
    normalizedValue === 'nature-checkout' ||
    normalizedValue === 'safe-adventure' ||
    normalizedValue === 'soft-flow' ||
    normalizedValue === 'command-checkout' ||
    normalizedValue === 'fitting-room-checkout'
  ) {
    return normalizedValue;
  }

  return 'standard';
};

export const getStepWrapperClassName = (variant: CheckoutFormVariant) => {
  switch (variant) {
    case 'split':
      return 'space-y-4 rounded-[1.5rem] border border-border bg-card p-5';
    case 'compact':
      return 'space-y-3 rounded-[1rem] border border-border bg-card p-4';
    case 'market-checkout':
      return 'space-y-4 rounded-[1.8rem] border border-[#f0d4b0] bg-[linear-gradient(180deg,#fffdf8_0%,#fff6ec_100%)] p-5 shadow-[0_22px_70px_-56px_rgba(154,93,34,0.14)]';
    case 'nature-checkout':
      return 'space-y-4 rounded-[1.8rem] border border-[#dbe3d4] bg-[linear-gradient(180deg,#ffffff_0%,#f5f8f2_100%)] p-5 shadow-[0_22px_70px_-56px_rgba(26,51,40,0.16)]';
    case 'command-checkout':
      return 'space-y-4 rounded-[1.8rem] border border-[#ead8b1] bg-white/96 p-5 shadow-[0_22px_70px_-56px_rgba(90,62,24,0.16)]';
    case 'soft-flow':
      return 'space-y-4 rounded-[1.7rem] border border-[#ead9d8] bg-[linear-gradient(180deg,#ffffff_0%,#fff9f7_100%)] p-5 shadow-[0_20px_70px_-58px_rgba(107,33,49,0.16)]';
    case 'fitting-room-checkout':
      return 'space-y-4 rounded-[1.45rem] border border-[#efe5dd] bg-white p-4 shadow-[0_18px_54px_-42px_rgba(42,38,35,0.16)]';
    case 'safe-adventure':
      return 'relative space-y-6 rounded-[3rem] border-8 border-white bg-white/60 p-8 shadow-xl backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/60';
    default:
      return 'space-y-4';
  }
};

export const parseListSetting = (value: unknown, fallback: string[]) => {
  const items = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/,|\n/)
      : fallback;

  return items.map((item) => String(item).trim()).filter(Boolean);
};

export const parseBooleanSetting = (value: unknown, fallback: boolean) => {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalizedValue = value.trim().toLowerCase();
    if (normalizedValue === 'true') {
      return true;
    }
    if (normalizedValue === 'false') {
      return false;
    }
  }

  return fallback;
};

export const normalizeArabic = (value: string) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[،؛؟٪٫٬٭۔]/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeArabicKeepDelimiters = (value: string) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '');

const STREET_OR_LANDMARK_PREFIX =
  '(?:شارع|ش\\.?|طريق|جسر|كوبري|كوبرى|محور|نفق|ميدان|كورنيش|ترعه|مزلقان|عماره|عمارات|برج|ابراج|مسجد|جامع|كنيسه|مدرسه|مستشفي|نادي|نادى|مول|موقف|محطه|مصنع|شركه|صيدليه|بنك|فندق|سينما|حديقه)';

const MULTI_WORD_ROAD_TOKENS =
  '(?:مصر|القاهره|الجيزه|اسكندريه|الاسكندريه|السويس|الاسماعيليه|بورسعيد|الفيوم|بنها|المنصوره|الزقازيق|طنطا|دمياط|الساحل|العلمين|الواحات|اسيوط|اسوان|شبرا|الهرم|فيصل|النيل|البحر|الصحراوي|الزراعي|الدائري|السريع|الجديد|القديم|الغربي|الشرقي|الاعظم)';

const MULTI_WORD_PLACE_NAMES =
  '(?:(?:6|السادس\\s+من)\\s+اكتوبر|15\\s+مايو|26\\s+يوليو|بني\\s+سويف|كفر\\s+الشيخ|شرم\\s+الشيخ|مرسي\\s+مطروح|بور\\s+سعيد|برج\\s+العرب|العين\\s+السخنه|العاشر\\s+من\\s+رمضان|الشيخ\\s+زايد|مدينه\\s+نصر|مصر\\s+الجديده|القاهره\\s+الجديده|وادي\\s+النطرون|الوادي\\s+الجديد|البحر\\s+الاحمر|شمال\\s+سيناء|جنوب\\s+سيناء|راس\\s+سدر|مرسي\\s+علم|ابو\\s+تشت|نجع\\s+حمادي|كوم\\s+امبو|شبين\\s+الكوم|شبرا\\s+الخيمه|المحله\\s+الكبري)';

const ARABIC_TERM_RE = /^[\u0621-\u064A]+$/;
const ARABIC_PROCLITIC_CHARS = ['و', 'ف', 'ب', 'ل', 'ك'];
const ARABIC_PROCLITIC_PREFIXES = (() => {
  const prefixes = new Set<string>();
  for (const first of ['', ...ARABIC_PROCLITIC_CHARS]) {
    for (const second of ['', ...ARABIC_PROCLITIC_CHARS]) {
      const prefix = `${first}${second}`;
      if (prefix) prefixes.add(prefix);
    }
  }
  return prefixes;
})();

const tokenMatchesArabicWord = (token: string, word: string) => {
  if (token === word) return true;
  if (!word || word.length < 2 || !ARABIC_TERM_RE.test(word)) return false;
  // ل + ال → لل (للقاهرة/للجيزة، وللقاهرة)
  if (word.startsWith('ال') && word.length > 3) {
    const bare = word.slice(2);
    if (token === `لل${bare}` || token === `ولل${bare}` || token === `فلل${bare}`) return true;
  }
  // حروف الجر والعطف الملتصقة ببداية الكلمة: ب/ل/و/ف/ك (بالقاهرة، بالإسكندرية، وبالقاهرة، فبالإسكندرية...)
  if (token.length <= word.length) return false;
  const prefixLength = token.length - word.length;
  if (prefixLength > 2 || !token.endsWith(word)) return false;
  return ARABIC_PROCLITIC_PREFIXES.has(token.slice(0, prefixLength));
};

const containsArabicTerm = (normalizedText: string, normalizedTerm: string) => {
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
};

export const stripStreetAndLandmarkGovPhrases = (value: string) => {
  if (!value) return '';
  let cleaned = normalizeArabicKeepDelimiters(value);
  const roadRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])(?:طريق|محور|كوبري|نفق|جسر|كورنيش)\\s+${MULTI_WORD_ROAD_TOKENS}(?:\\s+${MULTI_WORD_ROAD_TOKENS})*(?=[\\s,،\\-–\\/|]|$)`,
    'gi',
  );
  cleaned = cleaned.replace(roadRegex, '$1 ');
  const multiPlaceRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])${STREET_OR_LANDMARK_PREFIX}\\s+${MULTI_WORD_PLACE_NAMES}(?=[\\s,،\\-–\\/|]|$)`,
    'gi',
  );
  cleaned = cleaned.replace(multiPlaceRegex, '$1 ');
  const singlePlaceRegex = new RegExp(
    `(^|[\\s\\d,،\\-–\\/|])${STREET_OR_LANDMARK_PREFIX}\\s+[^\\s,،\\-–\\/|]+(?=[\\s,،\\-–\\/|]|$)`,
    'gi',
  );
  cleaned = cleaned.replace(singlePlaceRegex, '$1 ');
  return cleaned.replace(/\s+/g, ' ').trim();
};

// "شرقية/غربية" بعد هذه الأحياء تصف جزءاً من الحي وليست محافظة (عين شمس الشرقية، العمرانية الغربية).
// مطابقة لـ DIRECTIONAL_NEIGHBOURHOOD_RE في apps/backend/utils/turbo/governorateMapper.js
const DIRECTIONAL_NEIGHBOURHOOD_RE =
  /(^|[\s\d,،\-–/|])([وفبل]{0,2}(?:عين\s+شمس|(?:ال)?عمرانيه|عزبه\s+النخل|(?:ال)?مرج|مساكن))\s+(?:ال)?(?:شرقيه|غربيه)(?=[\s,،\-–/|]|$)/g;

const getGovernorateSearchText = (value: string) =>
  normalizeArabic(
    stripStreetAndLandmarkGovPhrases(
      normalizeArabicKeepDelimiters(value).replace(DIRECTIONAL_NEIGHBOURHOOD_RE, '$1$2'),
    ),
  );

export const governorates: GovernorateOption[] = [
  { value: 'Cairo', label: 'القاهرة' },
  { value: 'Giza', label: 'الجيزة' },
  { value: 'Alexandria', label: 'الإسكندرية' },
  { value: 'Dakahlia', label: 'الدقهلية' },
  { value: 'Red Sea', label: 'البحر الأحمر' },
  { value: 'Beheira', label: 'البحيرة' },
  { value: 'Fayoum', label: 'الفيوم' },
  { value: 'Gharbiya', label: 'الغربية' },
  { value: 'Ismailia', label: 'الإسماعيلية' },
  { value: 'Menofia', label: 'المنوفية' },
  { value: 'Minya', label: 'المنيا' },
  { value: 'Qaliubiya', label: 'القليوبية' },
  { value: 'New Valley', label: 'الوادي الجديد' },
  { value: 'Suez', label: 'السويس' },
  { value: 'Aswan', label: 'أسوان' },
  { value: 'Assiut', label: 'أسيوط' },
  { value: 'Beni Suef', label: 'بني سويف' },
  { value: 'Port Said', label: 'بورسعيد' },
  { value: 'Damietta', label: 'دمياط' },
  { value: 'Sharqia', label: 'الشرقية' },
  { value: 'South Sinai', label: 'جنوب سيناء' },
  { value: 'Kafr El Sheikh', label: 'كفر الشيخ' },
  { value: 'Matrouh', label: 'مطروح' },
  { value: 'Luxor', label: 'الأقصر' },
  { value: 'Qena', label: 'قنا' },
  { value: 'North Sinai', label: 'شمال سيناء' },
  { value: 'Sohag', label: 'سوهاج' },
];

/** The checkout list's value for a governorate saved in another spelling (IP lookup, quick order, map). */
export const toCheckoutGovernorate = (name: string): string => {
  const label = getGovernorateByName(name || '')?.nameAr;
  return governorates.find((governorate) => governorate.label === label)?.value ?? name;
};

export const governorateAliases: Record<string, string[]> = {
  Cairo: ['cairo', 'القاهرة', 'مدينة نصر', 'nasr city', 'new cairo', 'جسر السويس', 'الألف مسكن', 'الالف مسكن', 'النزهة الجديدة', 'النزهه الجديده', 'حدائق حلوان', 'شيراتون', 'مساكن شيراتون', 'عين شمس', 'الزيتون', 'حلوان', 'المعادي', 'مصر الجديدة', 'مصر الجديده'],
  Giza: ['giza', 'الجيزة', '6 october', 'october', 'الشيخ زايد', 'sheikh zayed'],
  Alexandria: ['alexandria', 'الإسكندرية', 'الاسكندرية', 'alex'],
  Dakahlia: ['dakahlia', 'الدقهلية', 'mansoura', 'المنصورة'],
  'Red Sea': ['red sea', 'البحر الأحمر', 'الغردقة', 'hurghada'],
  Beheira: ['beheira', 'البحيرة', 'دمنهور', 'damanhur'],
  Fayoum: ['fayoum', 'الفيوم'],
  Gharbiya: ['gharbiya', 'الغربية', 'طنطا', 'tanta'],
  Ismailia: ['ismailia', 'الإسماعيلية', 'الاسماعيلية'],
  Menofia: ['menofia', 'المنوفية', 'شبين الكوم', 'shebin el kom'],
  Minya: ['minya', 'المنيا'],
  Qaliubiya: ['qaliubiya', 'القليوبية', 'بنها', 'banha', 'شبرا الخيمة'],
  'New Valley': ['new valley', 'الوادي الجديد', 'الخارجة', 'kharga'],
  Suez: ['suez', 'السويس'],
  Aswan: ['aswan', 'أسوان', 'اسوان'],
  Assiut: ['assiut', 'أسيوط', 'اسيوط'],
  'Beni Suef': ['beni suef', 'بني سويف'],
  'Port Said': ['port said', 'بورسعيد'],
  Damietta: ['damietta', 'دمياط'],
  Sharqia: ['sharqia', 'الشرقية', 'الزقازيق', 'zagazig'],
  'South Sinai': ['south sinai', 'جنوب سيناء', 'شرم الشيخ', 'sharm'],
  'Kafr El Sheikh': ['kafr el sheikh', 'كفر الشيخ'],
  Matrouh: ['matrouh', 'مطروح', 'مرسى مطروح'],
  Luxor: ['luxor', 'الأقصر', 'الاقصر'],
  Qena: ['qena', 'قنا'],
  'North Sinai': ['north sinai', 'شمال سيناء', 'العريش', 'arish'],
  Sohag: ['sohag', 'سوهاج'],
};

/**
 * Detects the checkout governorate key from a street/city text without letting
 * street or landmark names (جسر السويس، شارع بورسعيد، شارع الفيوم...) hijack it.
 */
export const detectGovernorateFromAddress = (value: string): string => {
  const normalizedFull = normalizeArabic(value);
  if (!normalizedFull) return '';
  const normalizedStripped = getGovernorateSearchText(value);
  const isLandmarkAlias = (nAlias: string) => /^(?:جسر|ميدان|كوبري|طريق)\s/.test(nAlias);
  let bestGovernorate = '';
  let bestLength = 0;

  for (const [governorate, aliases] of Object.entries(governorateAliases)) {
    for (const alias of aliases) {
      const nAlias = normalizeArabic(alias);
      if (nAlias.length < 3) continue;
      const haystack = isLandmarkAlias(nAlias) ? normalizedFull : normalizedStripped;
      if (haystack && containsArabicTerm(haystack, nAlias) && nAlias.length > bestLength) {
        bestGovernorate = governorate;
        bestLength = nAlias.length;
      }
    }
  }
  return bestGovernorate;
};
