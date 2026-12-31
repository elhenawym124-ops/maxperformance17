import type { EducationSettingsData, EducationTabSetting } from "../types/layout";

/**
 * Names the menu used to show by default. A company that saved its settings back then has the old
 * default stored as if it had chosen it, so these are read as "no custom name" and get the current one.
 * Keep in step with apps/backend/services/educationLabelService.js.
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
    'demo-day': { ar: ['الديمو داي'], en: ['Demo Day'], nowAr: 'الفعالية', nowEn: 'Events' },
    settings: { ar: ['إعدادات وتخصيص السكاشن'], en: ['Sections & System Settings'], nowAr: 'إعدادات النظام', nowEn: 'Education Settings' },
    logs: { ar: ['سجلات النظام التعليمي'], en: ['Educational System Logs'], nowAr: 'سجل النشاط', nowEn: 'Activity Log' },
};

/**
 * The name saved for an education page, or null when none is. Every save keeps the default of its day
 * beside the name, so an old name saved next to a newer default was chosen by the company and stays.
 */
export const readSavedEducationTabLabel = (tab: EducationTabSetting, isEn: boolean): string | null => {
    const label = ((isEn ? (tab.labelEn || tab.labelAr) : (tab.labelAr || tab.labelEn)) || '').trim();
    if (!label) return null;
    const renamed = RENAMED_DEFAULTS[tab.id.toLowerCase()];
    const oldNames = (isEn ? renamed?.en : renamed?.ar) ?? [];
    if (!renamed || !oldNames.includes(label)) return label;
    const defaultThen = ((isEn ? tab.defaultLabelEn : tab.defaultLabelAr) || '').trim();
    if (defaultThen && !oldNames.includes(defaultThen)) return label;
    return isEn ? renamed.nowEn : renamed.nowAr;
};

/** The name a company gave to an education page, or null when it kept the default. */
export const getSavedEducationTabLabel = (
    settings: EducationSettingsData | null | undefined,
    tabId: string,
    isEn: boolean,
): string | null => {
    const saved = settings?.tabs?.find((tab) => tab?.id?.toLowerCase() === tabId.toLowerCase());
    return saved ? readSavedEducationTabLabel(saved, isEn) : null;
};
