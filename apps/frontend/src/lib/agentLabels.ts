/**
 * Arabic-facing labels for the agent profile surface.
 * Single place that turns internal ids (tool names, channel ids, model slugs,
 * escalation tokens) into merchant-readable Arabic.
 */

import { AGENT_TOOL_LABELS } from "./agentToolLabels";

export const AGENT_TOOL_CATALOG: Record<string, { label: string; description: string }> = {
  product_search: {
    label: "بحث المنتجات",
    description: "تدوّر على منتج بالاسم أو الوصف أو التصنيف وترجّع المتاح والأسعار.",
  },
  product_top_selling: {
    label: "الأكثر مبيعاً",
    description: "تستخرج المنتجات الأعلى مبيعاً في المتجر.",
  },
  product_performance: {
    label: "أداء المنتجات",
    description: "تقارن مبيعات المنتجات ومعدل تحويلها.",
  },
  category_list: {
    label: "تصنيفات المتجر",
    description: "تسرد التصنيفات وعدد المنتجات في كل تصنيف.",
  },
  customer_info: {
    label: "بيانات العميل",
    description: "تقرأ بيانات العميل وسجل شرائه مع تعمية رقم الهاتف.",
  },
  customer_top_buyers: {
    label: "كبار العملاء",
    description: "تستخرج العملاء الأعلى شراءً وقيمتهم الإجمالية.",
  },
  order_lookup: {
    label: "البحث عن طلب",
    description: "تدوّر على طلب برقمه أو برقم العميل وتعرض حالته.",
  },
  order_create_confirmed: {
    label: "إنشاء طلب",
    description: "تنشئ طلباً مؤكداً بعد موافقة التاجر.",
  },
  inventory_check: {
    label: "فحص المخزون",
    description: "تفحص الكميات وتنبّه على المنتجات القاربة على النفاد.",
  },
  discount_create_draft: {
    label: "مسودة خصم",
    description: "تجهّز مسودة خصم للمراجعة قبل التطبيق.",
  },
  shipping_rates: {
    label: "أسعار الشحن",
    description: "تحسب تكلفة الشحن ومدة التوصيل حسب المنطقة.",
  },
  whatsapp_send: {
    label: "إرسال واتساب",
    description: "ترسل رسالة واتساب للعميل في محادثته.",
  },
  email_send: {
    label: "إرسال إيميل",
    description: "ترسل رسالة من إيميل الشركة بعد موافقتك.",
  },
  facebook_reply: {
    label: "رد فيسبوك وانستجرام",
    description: "ترد على رسائل وتعليقات فيسبوك وانستجرام.",
  },
  knowledge_search: {
    label: "البحث في المعرفة",
    description: "تبحث في قواعد ومعرفة المتجر قبل الرد.",
  },
  knowledge_ask_merchant: {
    label: "سؤال التاجر",
    description: "تسأل التاجر عند نقص معلومة قبل الرد على العميل.",
  },
  knowledge_create_faq: {
    label: "إضافة سؤال شائع",
    description: "تحوّل سؤال العميل المتكرر إلى سؤال شائع في قاعدة المعرفة.",
  },
  abandoned_carts: {
    label: "السلات المتروكة",
    description: "تستخرج سلات العملاء المتروكة لمتابعتهم.",
  },
  offers_list_active: {
    label: "العروض النشطة",
    description: "تسرد العروض والحملات الشغالة حالياً.",
  },
  coupon_validate: {
    label: "التحقق من كوبون",
    description: "تتأكد من صلاحية كوبون الخصم وقيمته.",
  },
  // ── Self-edit & discovery tools ──
  manage_agent_skill: {
    label: "إدارة مهارة",
    description: "تضيف أو تعدّل مهارة على الوكيل بعد موافقة التاجر.",
  },
  update_agent_identity: {
    label: "تعديل الهوية",
    description: "تغيّر اسم الوكيل أو هويته بعد موافقة التاجر.",
  },
  read_agent_instructions: {
    label: "قراءة التعليمات",
    description: "تقرأ ملفات الهوية وقواعد العمل الحالية للوكيل قبل اقتراح أي تعديل.",
  },
  update_agent_instructions: {
    label: "تعديل التعليمات",
    description: "تقترح تعديلاً جزئياً أو تحديثاً على ملفات الهوية أو قواعد العمل بعد موافقتك.",
  },
  inspect_channel_conversations: {
    label: "فحص محادثات القنوات",
    description: "تستعرض وتبحث وتقرأ محادثات العملاء الفعلية على واتساب وماسنجر وإنستجرام وتليجرام داخل وضع الإدارة فقط.",
  },
  read_agent_quality_signals: {
    label: "تقرير جودة الوكيل",
    description: "تجمع ملاحظات المراجع الشامل وأسئلة العملاء المعلقة وتضاربات البيانات وإحصائيات القنوات للوكيل.",
  },
  record_learned_rule: {
    label: "تثبيت قاعدة",
    description: "تسجّل قاعدة تشغيل جديدة من ملاحظة التاجر.",
  },
  report_platform_request: {
    label: "رفع طلب للمنصة",
    description: "ترفع مشكلة تقنية أو طلب ميزة غير متوفرة لفريق منصة MaxP بعد موافقة التاجر.",
  },
  list_company_skills: {
    label: "استعراض مهارات الشركة",
    description: "تعرض المهارات المسجلة للشركة والكتالوج المتاح للربط.",
  },
  search_tools: {
    label: "البحث في الأدوات",
    description: "تبحث عن الأدوات المتاحة في المنصة حسب الحاجة.",
  },
  // ── Agency, HR & Operations tools ──
  agency_overview: {
    label: "ملخص الوكالة",
    description: "تعرض نظرة شاملة على العملاء والإيرادات والمتأخرات.",
  },
  agency_collections: {
    label: "متابعة التحصيل",
    description: "تعرض الفواتير المستحقة والمتأخرة لكل عميل.",
  },
  agency_clients: {
    label: "قائمة عملاء الوكالة",
    description: "تسرد عملاء الوكالة وحالة حساباتهم.",
  },
  agency_invoices: {
    label: "فواتير الوكالة",
    description: "تستعرض تفاصيل الفواتير والمدفوعات.",
  },
  agency_margins: {
    label: "هوامش الربح",
    description: "تحلل هامش الربح والأداء المالي لعملاء الوكالة.",
  },
  hr_attendance_today: {
    label: "حضور اليوم",
    description: "تقرأ سجل حضور وانصراف الفريق اليوم.",
  },
  hr_team_attendance: {
    label: "حضور الفريق",
    description: "تستعرض تقارير حضور وتأخير الموظفين.",
  },
  hr_monthly_attendance_report: {
    label: "تقرير الحضور الشهري",
    description: "تستعرض تقرير الحضور والانصراف والتأخير الشهري لكل الموظفين.",
  },
  hr_attendance_attempts_report: {
    label: "تقرير محاولات البصمة والأجهزة",
    description: "تستعرض محاولات البصمة الفاشلة والناجحة وأسبابها ومواقعها وأجهزة الموظفين.",
  },
  hr_employee_status_update: {
    label: "تعديل حالة موظف",
    description: "تنهي خدمة موظف أو توقف حسابه أو تعيد تفعيله بموافقة الإدارة.",
  },
  hr_leave_balance: {
    label: "رصيد الإجازات",
    description: "تفحص أرصدة الإجازات والطلبات.",
  },
  shipment_track: {
    label: "تتبع الشحنة",
    description: "تتتبع حالة الشحنة ومكان المندوب.",
  },
  delayed_orders_check: {
    label: "الطلبات المتأخرة",
    description: "ترصد الطلبات المتأخرة عن موعد التسليم.",
  },
  my_companies_read: {
    label: "قراءة كل شركاتك",
    description: "تقرأ مبيعات وطلبات ومحادثات عملاء شركاتك دون أي تعديل.",
  },
  sales_revenue: {
    label: "تقرير المبيعات",
    description: "تحلل إيرادات المتجر والطلبات خلال الفترة.",
  },
  order_summary: {
    label: "ملخص الطلبات",
    description: "تعرض توزيع الطلبات حسب الحالة.",
  },
  company_snapshot: {
    label: "لقطة أداء الشركة",
    description: "تجمع أهم المؤشرات اليومية للمتجر أو الشركة.",
  },
};

/** Arabic label for a tool id (normalizing dotted/underscored forms), never returning empty. */
export const getAgentToolLabel = (toolName: string): string => {
  const normalized = String(toolName || "").trim().toLowerCase().replace(/[.-]/g, "_");
  return (
    AGENT_TOOL_CATALOG[normalized]?.label ??
    AGENT_TOOL_CATALOG[toolName]?.label ??
    AGENT_TOOL_LABELS[normalized] ??
    normalized.replace(/_/g, " ")
  );
};

/** Arabic one-liner for a tool id, or null when the catalogue has nothing better to say. */
export const getAgentToolDescription = (toolName: string): string | null => {
  const normalized = String(toolName || "").trim().toLowerCase().replace(/[.-]/g, "_");
  return AGENT_TOOL_CATALOG[normalized]?.description ?? AGENT_TOOL_CATALOG[toolName]?.description ?? null;
};

/** Channel id → Arabic label. Keys are lower-cased (the API mixes cases). */
export const AGENT_CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "واتساب",
  whatsapp_admin: "واتساب المدير",
  facebook: "فيسبوك",
  instagram: "إنستجرام",
  messenger: "ماسنجر",
  store_chat: "محادثة المتجر",
  storefront_chat: "محادثة المتجر",
  storefront: "المتجر",
  website: "شات الموقع",
  web_chat: "شات الموقع",
  live_chat: "الدردشة المباشرة",
  telegram: "تيليجرام",
  tiktok: "تيك توك",
  dashboard: "لوحة التحكم",
  browser: "المتصفح",
  voice: "مكالمات",
  email: "البريد",
  sms: "رسائل SMS",
};

/**
 * Never leak a raw snake_case channel id into the merchant UI — an unmapped
 * id falls back to a neutral Arabic label, and the id stays in the tooltip.
 */
export const getAgentChannelLabel = (channel: string): string => {
  const key = String(channel ?? "").trim().toLowerCase();
  if (!key) return "";
  return AGENT_CHANNEL_LABELS[key] ?? "قناة أخرى";
};

const MODEL_NAME_OVERRIDES: Record<string, string> = {
  deepseek: "DeepSeek",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  gemini: "Gemini",
  meta: "Meta",
  qwen: "Qwen",
  gpt: "GPT",
  llama: "Llama",
  mistral: "Mistral",
};

/** `deepseek-v4-flash` → `DeepSeek V4 Flash`. */
export const formatAgentModel = (model?: string | null): string | null => {
  if (!model) return null;
  return model
    .split(/[-_/]/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (MODEL_NAME_OVERRIDES[lower]) return MODEL_NAME_OVERRIDES[lower];
      if (/^v\d/.test(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
};

const ESCALATION_LABELS: Record<string, string> = {
  knowledge_ask: "سؤال التاجر عند نقص معلومة",
  knowledge_ask_merchant: "سؤال التاجر عند نقص معلومة",
  human: "تحويل لموظف من الفريق",
  human_handoff: "تحويل لموظف من الفريق",
  none: "بدون تصعيد",
};

/** Escalation config can be free Arabic text or an internal token — never show the token raw. */
export const formatEscalationTarget = (value: string): string => {
  const key = value.trim().toLowerCase();
  if (ESCALATION_LABELS[key]) return ESCALATION_LABELS[key];
  if (/^[a-z0-9_.]+$/.test(key)) return "فريق المتجر";
  return value;
};
