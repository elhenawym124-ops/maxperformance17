export const ROLE_LABELS: Record<string, string> = {
  SUPER_ORCHESTRATOR: 'القائد التنفيذي الشامل',
  CEO: 'المدير التنفيذي',
  MEDIA_BUYER: 'مسؤول الإعلانات',
  MARKETING: 'التسويق',
  SALES_REP: 'مندوب المبيعات',
  ORDER_CONFIRMATION: 'تأكيد الطلبات',
  CREATIVE_STUDIO: 'استوديو الإبداع',
  INVENTORY_PRICING: 'المخزون والتسعير',
  SUPPORT: 'خدمة العملاء',
  CUSTOMER_SUPPORT: 'خدمة العملاء',
  EXECUTIVE_ASSISTANT: 'المساعد التنفيذي',
  STORE_MANAGER: 'مدير المتجر',
  GROWTH: 'النمو والولاء',
  GROWTH_DIRECTOR: 'مدير النمو',
  AGENCY: 'إدارة الوكالة',
  AGENCY_MANAGER: 'مدير الوكالة',
  BROWSER_COPILOT: 'مساعد المتصفح',
  SALES: 'المبيعات',
  SAS_SALES: 'مبيعات فيسبوك والكتالوج',
  SMART_SELLER: 'البائع الذكي',
  FACEBOOK_SALES_SUPPORT: 'مبيعات وخدمة الصفحات',
  ORDER: 'الطلبات',
  VOICE_ORDER_CONFIRMATION: 'التأكيد بالاتصال',
  SHIPPING: 'الشحن',
  INVENTORY: 'المخزون والتسعير',
  STOCK_TARGET_MONITOR: 'المخزون والمستهدفات',
  PRODUCT_CREATOR: 'إدراج المنتجات',
  COMPETITOR: 'تحليل المنافسين',
  CONTENT_ANALYST: 'تحليل المحتوى',
  STORE_DESIGNER: 'تصميم المتاجر',
  CHANNEL_LISTER: 'قنوات البيع',
  AOV_SPECIALIST: 'رفع متوسط الطلب',
  HR_ASSISTANT: 'شؤون الموظفين',
  EDUCATION: 'التعليم والأكاديمية',
  EDUCATION_CENTER: 'المركز التعليمي',
  ACADEMY_GRADER: 'تصحيح التمارين',
  COURSE_COACH: 'كوتش الدورات',
  MEDICAL_CENTER: 'المركز الطبي',
  MEDICAL_CENTER_MANAGER: 'مدير المركز الطبي',
  PHYSIOTHERAPY: 'العلاج الطبيعي',
  DENTAL: 'عيادة الأسنان',
  AESTHETIC: 'التجميل والعناية',
  MEDICAL_LAB: 'التحاليل الطبية',
  MENTAL_HEALTH: 'الدعم النفسي',
  HOTEL: 'الفندق',
  MANAGER: 'مدير',
  PRICING: 'التسعير والعروض',
  FINANCE: 'المالية والحسابات',
  ACCOUNTING: 'المحاسبة',
  PROCUREMENT: 'المشتريات',
  HR: 'الموارد البشرية',
  OPERATIONS: 'التشغيل',
  WHATSAPP_SUPPORT: 'دعم واتساب',
  FACEBOOK_SUPPORT: 'دعم فيسبوك',
  RETENTION: 'الاحتفاظ والولاء',
  ANALYTICS: 'التحليلات',
  DENTAL_LAB: 'معمل الأسنان',
  CLINIC: 'العيادة',
  REALESTATE: 'العقارات',
  CUSTOM: 'وكيل مخصص',
  GENERAL: 'وكيل عام',
};

export function formatRoleLabel(role?: string | null): string {
  const raw = String(role || '').trim();
  if (!raw) return 'وكيل';
  return ROLE_LABELS[raw.toUpperCase()] || raw;
}

/**
 * "كريم — مدير النمو" is a person and a job. An agent named without one takes its department or role.
 */
export function agentTitle(agent: { name: string; role?: string | null; departmentName?: string | null }): {
  name: string;
  job: string;
} {
  const [, name = agent.name, job = ''] = /^(.+?)\s+[—–-]\s+(.+)$/.exec(agent.name.trim()) ?? [];
  // "خبير إعلانات (Media Buyer)": the translation adds nothing, and a Latin tail is cut from the wrong end.
  return { name: name.trim(), job: job.replace(/\s*\([\x20-\x7E]+\)$/, '') || agent.departmentName?.trim() || ROLE_LABELS[(agent.role || '').toUpperCase()] || 'وكيل' };
}

/** Branding logos may arrive as site-relative paths; resolve them against the configured server. */
export function resolveLogoUrl(logo: string | null | undefined, serverUrl: string): string | null {
  if (!logo) return null;
  if (/^https?:\/\//i.test(logo) || logo.startsWith('data:')) return logo;
  return `${serverUrl.replace(/\/+$/, '')}/${logo.replace(/^\/+/, '')}`;
}

export function initialOf(name: string): string {
  return (name || 'M').trim().charAt(0).toUpperCase() || 'M';
}
