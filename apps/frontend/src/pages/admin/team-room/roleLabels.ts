export const TEAM_ROLE_LABELS_AR: Record<string, string> = {
  SUPER_ORCHESTRATOR: "القائد التنفيذي الشامل",
  CEO: "المدير التنفيذي",
  MANAGER: "مدير",
  STORE_MANAGER: "مدير المتجر",
  STORE_DESIGNER: "مصمم المتجر",
  EXECUTIVE_ASSISTANT: "مساعد تنفيذي",
  GROWTH: "النمو والولاء",
  GROWTH_DIRECTOR: "مدير النمو والولاء",
  AGENCY: "إدارة الوكالة",
  AGENCY_MANAGER: "مدير الوكالة",
  MEDIA_BUYER: "خبير إعلانات",
  MARKETING: "التسويق",
  CREATIVE_STUDIO: "استوديو الإبداع",
  SALES: "المبيعات",
  SALES_REP: "مندوب مبيعات",
  SAS_SALES: "مبيعات فيسبوك والكتالوج",
  SMART_SELLER: "البائع الذكي",
  FACEBOOK_SALES_SUPPORT: "مبيعات وخدمة الصفحات",
  SUPPORT: "خدمة العملاء",
  CUSTOMER_SUPPORT: "خدمة العملاء",
  WHATSAPP_SUPPORT: "دعم واتساب",
  FACEBOOK_SUPPORT: "دعم فيسبوك",
  VOICE_ORDER_CONFIRMATION: "تأكيد الطلبات الهاتفي",
  ORDER_CONFIRMATION: "تأكيد الطلبات",
  ORDER: "الطلبات",
  INVENTORY: "المخزون",
  INVENTORY_PRICING: "المخزون والتسعير",
  STOCK_TARGET_MONITOR: "المخزون والمستهدفات",
  PRICING: "التسعير والعروض",
  AOV_SPECIALIST: "رفع متوسط الطلب",
  SHIPPING: "الشحن واللوجستيات",
  FINANCE: "المالية والحسابات",
  ACCOUNTING: "المحاسبة",
  PROCUREMENT: "المشتريات",
  HR: "الموارد البشرية",
  HR_ASSISTANT: "مساعد موارد بشرية",
  OPERATIONS: "التشغيل",
  PRODUCT_CREATOR: "إدارة المنتجات",
  CONTENT_ANALYST: "محلل المحتوى",
  COMPETITOR: "محلل المنافسين",
  BROWSER_COPILOT: "مساعد المتصفح",
  RETENTION: "الاحتفاظ والولاء",
  ANALYTICS: "التحليلات",
  EDUCATION: "التعليم والأكاديمية",
  EDUCATION_CENTER: "المركز التعليمي",
  ACADEMY_GRADER: "تصحيح التمارين",
  COURSE_COACH: "كوتش الأكاديمية",
  MEDICAL_CENTER: "المركز الطبي",
  MEDICAL_CENTER_MANAGER: "مدير المركز الطبي",
  PHYSIOTHERAPY: "العلاج الطبيعي",
  DENTAL: "عيادة الأسنان",
  DENTAL_LAB: "معمل الأسنان",
  CLINIC: "العيادة",
  AESTHETIC: "استشاري تجميل",
  MEDICAL_LAB: "التحاليل الطبية",
  MENTAL_HEALTH: "الدعم النفسي",
  HOTEL: "الفندق",
  REALESTATE: "العقارات",
  CUSTOM: "وكيل مخصص",
  GENERAL: "وكيل عام",
};

export const TEAM_STATUS_LABELS_AR: Record<string, { label: string; tone: string }> = {
  ACTIVE: {
    label: "نشط",
    tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  PAUSED: {
    label: "متوقف مؤقتًا",
    tone: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  INACTIVE: {
    label: "غير نشط",
    tone: "border-muted-foreground/30 bg-muted text-muted-foreground",
  },
  ARCHIVED: {
    label: "مؤرشف",
    tone: "border-muted-foreground/30 bg-muted text-muted-foreground",
  },
};

export function formatTeamRoleAr(role?: string | null): string {
  const raw = String(role || "").trim();
  if (!raw) return "وكيل";
  const key = raw.toUpperCase();
  return TEAM_ROLE_LABELS_AR[key] || raw;
}

export function formatTeamStatusAr(status?: string | null): { label: string; tone: string } {
  const raw = String(status || "ACTIVE").trim();
  const key = raw.toUpperCase();
  return TEAM_STATUS_LABELS_AR[key] || { label: raw || "نشط", tone: "" };
}
