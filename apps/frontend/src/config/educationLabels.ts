import type { EducationSettingsData } from "../types/layout";

/**
 * Names the menu used to show by default. A company that saved its settings back then has the old
 * default stored as if it had chosen it, so these are read as "no custom name" and get the current one.
 */
const RENAMED_DEFAULTS: Record<string, { ar: string[]; en: string[]; nowAr: string; nowEn: string }> = {
    subjects: { ar: ['المواد الدراسية'], en: [], nowAr: 'المواد', nowEn: 'Subjects' },
    groups: { ar: ['المجموعات الدراسية (الجروبات)', 'المجموعات (الجروبات)'], en: ['Study Groups'], nowAr: 'المجموعات', nowEn: 'Groups' },
    teachers: { ar: ['المهندسين'], en: ['Instructors'], nowAr: 'المدرسين', nowEn: 'Teachers' },
    enrollments: { ar: ['التسجيلات'], en: ['Enrollments'], nowAr: 'الاشتراكات', nowEn: 'Subscriptions' },
    payments: { ar: ['المدفوعات والتحصيل'], en: ['Payments & Collections'], nowAr: 'المدفوعات', nowEn: 'Payments' },
    'teacher-schedule': { ar: ['جدول المهندسين'], en: ['Instructor Schedule'], nowAr: 'جدول المدرسين', nowEn: 'Teachers Schedule' },
    'teacher-payments': { ar: ['مرتبات المهندسين'], en: ['Instructor Payments'], nowAr: 'مرتبات المدرسين', nowEn: 'Teachers Payments' },
    funnel: {
        // The last four came with the ready-made name sets, from when the page held the funnel.
        ar: ['الإشعارات', 'الإشعارات والفانل', 'التسجيل والإشعارات', 'قمع التقديمات', 'قمع التسجيل والتسويق', 'القبول والتسجيل'],
        en: ['Notifications', 'Notifications & Funnel', 'Admissions & Notifications', 'Applications Funnel', 'Lead Funnel', 'Admissions & Inquiries'],
        nowAr: 'الرسائل التلقائية',
        nowEn: 'Automatic Messages',
    },
    reports: { ar: ['التقارير وتحليل الحملات'], en: ['Reports & Analytics'], nowAr: 'التقارير', nowEn: 'Reports' },
    settings: { ar: ['إعدادات وتخصيص السكاشن'], en: ['Sections & System Settings'], nowAr: 'إعدادات النظام', nowEn: 'Education Settings' },
    logs: { ar: ['سجلات النظام التعليمي'], en: ['Educational System Logs'], nowAr: 'سجل النشاط', nowEn: 'Activity Log' },
};

export const normalizeLegacyEduLabel = (tabId: string, isEn: boolean, rawValue?: string | null): string | null => {
    const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!trimmed) return null;
    const renamed = RENAMED_DEFAULTS[tabId.toLowerCase()];
    if (!renamed) return trimmed;
    if (isEn && renamed.en.includes(trimmed)) return renamed.nowEn;
    if (!isEn && renamed.ar.includes(trimmed)) return renamed.nowAr;
    return trimmed;
};

/** The name a company gave to an education page, or null when it kept the default. */
export const getSavedEducationTabLabel = (
    settings: EducationSettingsData | null | undefined,
    tabId: string,
    isEn: boolean,
): string | null => {
    const saved = settings?.tabs?.find((tab) => tab?.id?.toLowerCase() === tabId.toLowerCase());
    if (!saved) return null;
    return normalizeLegacyEduLabel(tabId, isEn, isEn ? (saved.labelEn || saved.labelAr) : (saved.labelAr || saved.labelEn));
};
