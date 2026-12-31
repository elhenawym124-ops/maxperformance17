const sharedDatabase = require('./sharedDatabase');

const DEFAULT_TEACHER_LABELS = {
  ar: 'المدرسين',
  en: 'Teachers',
};

const DEFAULT_SINGULAR_TEACHER_LABELS = {
  ar: 'المدرس',
  en: 'Teacher',
};

const AR_IRREGULAR_SINGULARS = {
  المدرسين: 'المدرس',
  المدرسون: 'المدرس',
  المدرسات: 'المدرسة',
  المعلمين: 'المعلم',
  المعلمون: 'المعلم',
  المعلمات: 'المعلمة',
  المدربين: 'المدرب',
  المدربون: 'المدرب',
  المدربات: 'المدربة',
  المحاضرين: 'المحاضر',
  المحاضرون: 'المحاضر',
  المحاضرات: 'المحاضرة',
  الأساتذة: 'الأستاذ',
  الاساتذة: 'الأستاذ',
  الدكاترة: 'الدكتور',
  الشيوخ: 'الشيخ',
  المشايخ: 'الشيخ',
  المهندسين: 'المهندس',
  المهندسون: 'المهندس',
};

// Names that used to be the default. Keep in step with apps/frontend/src/config/educationLabels.ts.
const LEGACY_DEFAULT_TAB_LABELS = {
  subjects: { ar: ['المواد الدراسية'], en: [] },
  groups: { ar: ['المجموعات الدراسية (الجروبات)', 'المجموعات (الجروبات)'], en: ['Study Groups'] },
  teachers: { ar: ['المهندسين'], en: ['Instructors'] },
  enrollments: { ar: ['التسجيلات'], en: ['Enrollments'] },
  payments: { ar: ['المدفوعات والتحصيل'], en: ['Payments & Collections'] },
  'teacher-schedule': { ar: ['جدول المهندسين'], en: ['Instructor Schedule'] },
  'teacher-payments': { ar: ['مرتبات المهندسين'], en: ['Instructor Payments'] },
  funnel: {
    ar: ['الإشعارات', 'الإشعارات والفانل', 'التسجيل والإشعارات', 'قمع التقديمات', 'قمع التسجيل والتسويق', 'القبول والتسجيل'],
    en: ['Notifications', 'Notifications & Funnel', 'Admissions & Notifications', 'Applications Funnel', 'Lead Funnel', 'Admissions & Inquiries'],
  },
  reports: { ar: ['التقارير وتحليل الحملات'], en: ['Reports & Analytics'] },
  'demo-day': { ar: ['الديمو داي'], en: ['Demo Day'] },
  settings: { ar: ['إعدادات وتخصيص السكاشن'], en: ['Sections & System Settings'] },
  logs: { ar: ['سجلات النظام التعليمي'], en: ['Educational System Logs'] },
};

const CACHE_TTL_MS = 120 * 1000;
const labelCache = new Map();

function normalizeLang(lang) {
  return String(lang || 'ar').toLowerCase().startsWith('en') ? 'en' : 'ar';
}

/**
 * True when the stored name is only an old default, not a choice. Every save keeps the default of its
 * day beside the name: an old name saved next to a newer default was typed or picked by the company.
 */
function isLegacyDefaultLabel(tabId, lang, value, storedDefault) {
  if (typeof value !== 'string') return false;
  const legacy = LEGACY_DEFAULT_TAB_LABELS[String(tabId || '').toLowerCase()];
  if (!legacy) return false;
  const oldNames = legacy[normalizeLang(lang)];
  if (!oldNames.includes(value.trim())) return false;
  const defaultThen = typeof storedDefault === 'string' ? storedDefault.trim() : '';
  return !defaultThen || oldNames.includes(defaultThen);
}

function invalidateTeacherLabelCache(companyId) {
  if (!companyId) return;
  labelCache.delete(`${companyId}:ar`);
  labelCache.delete(`${companyId}:en`);
}

async function getTeacherLabel(companyId, lang = 'ar') {
  const normalizedLang = normalizeLang(lang);
  const fallback = DEFAULT_TEACHER_LABELS[normalizedLang];
  if (!companyId) return fallback;

  const cacheKey = `${companyId}:${normalizedLang}`;
  const cached = labelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const parsed = company?.settings
      ? (typeof company.settings === 'string' ? JSON.parse(company.settings) : company.settings)
      : {};
    const tabs = Array.isArray(parsed?.educationSettings?.tabs) ? parsed.educationSettings.tabs : [];
    const teachersTab = tabs.find((t) => t && String(t.id || '').toLowerCase() === 'teachers');
    const raw = normalizedLang === 'en' ? teachersTab?.labelEn : teachersTab?.labelAr;
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    const storedDefault = normalizedLang === 'en' ? teachersTab?.defaultLabelEn : teachersTab?.defaultLabelAr;
    const value = trimmed && !isLegacyDefaultLabel('teachers', normalizedLang, trimmed, storedDefault) ? trimmed : fallback;

    labelCache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch {
    return fallback;
  }
}

function deriveSingularTeacherAr(labelAr) {
  const trimmed = typeof labelAr === 'string' ? labelAr.trim() : '';
  if (!trimmed) return DEFAULT_SINGULAR_TEACHER_LABELS.ar;
  if (AR_IRREGULAR_SINGULARS[trimmed]) return AR_IRREGULAR_SINGULARS[trimmed];
  if (trimmed === 'طاقم التدريس' || trimmed === 'هيئة التدريس') return trimmed;

  // Regular sound masculine plural ending in ين or ون
  if (trimmed.length > 4 && (trimmed.endsWith('ين') || trimmed.endsWith('ون'))) {
    return trimmed.slice(0, -2);
  }
  return trimmed;
}

function deriveSingularTeacherEn(labelEn) {
  const trimmed = typeof labelEn === 'string' ? labelEn.trim() : '';
  if (!trimmed) return DEFAULT_SINGULAR_TEACHER_LABELS.en;
  if (/ies$/i.test(trimmed) && trimmed.length > 4) {
    return trimmed.slice(0, -3) + 'y';
  }
  if (/(ch|sh|x|s|z)es$/i.test(trimmed) && trimmed.length > 4) {
    return trimmed.slice(0, -2);
  }
  if (/s$/i.test(trimmed) && !/ss$/i.test(trimmed) && trimmed.length > 2) {
    return trimmed.slice(0, -1);
  }
  return trimmed;
}

async function getSingularTeacherLabel(companyId, lang = 'ar') {
  const normalizedLang = normalizeLang(lang);
  const pluralOrLabel = await getTeacherLabel(companyId, normalizedLang);
  return normalizedLang === 'en'
    ? deriveSingularTeacherEn(pluralOrLabel)
    : deriveSingularTeacherAr(pluralOrLabel);
}

module.exports = {
  DEFAULT_TEACHER_LABELS,
  DEFAULT_SINGULAR_TEACHER_LABELS,
  LEGACY_DEFAULT_TAB_LABELS,
  isLegacyDefaultLabel,
  invalidateTeacherLabelCache,
  getTeacherLabel,
  deriveSingularTeacherAr,
  deriveSingularTeacherEn,
  getSingularTeacherLabel,
};
