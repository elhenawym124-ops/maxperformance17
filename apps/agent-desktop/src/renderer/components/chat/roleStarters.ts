import type { UnifiedChatMode } from "./types";

export interface SlashCommandPreset {
  command: string;
  label: string;
  template: string;
}

export const SLASH_COMMANDS: SlashCommandPreset[] = [
  { command: "/تقرير", label: "ملخص تنفيذي سريع", template: "اعطيني ملخصاً تنفيذياً لأهم ما يحتاج انتباهي اليوم مع الأرقام." },
  { command: "/مراجعة-المحادثات", label: "مراجعة محادثات القنوات واقتراح تحسينات", template: "راجع محادثاتك الفعلية على واتساب وماسنجر وتقرير الجودة لآخر 7 أيام، وحدّد أي أخطاء في ردودك واقترح تعديل التعليمات اللازم للاعتماد." },
  { command: "/مهارات", label: "استعراض المهارات المتاحة", template: "اعرض المهارات المسجلة للشركة والمهارات المناسبة لدورك واقترح أهم مهارة نفعّلها." },
  { command: "/مهارة-جديدة", label: "اقتراح مهارة جديدة", template: "اقترح عليّ مهارة تشغيلية جديدة مناسبة لدورك وجهّزها للاعتماد." },
  { command: "/تعديل-أسلوب", label: "تعديل الهوية أو الأسلوب", template: "اقترح تعديلاً على أسلوب ردودك ليكون أكثر اختصاراً ووضوحاً." },
  { command: "/قاعدة", label: "تثبيت قاعدة تشغيلية", template: "سجّل قاعدة تشغيلية جديدة: " },
  { command: "/memory", label: "عرض ما يتذكره الوكيل عن شركتك", template: "اعرض لي ملخصاً منظماً لأهم القواعد والتفضيلات المحفوظة في ذاكرتك عن شركتي وأسلوب عملي." },
  { command: "/forget", label: "نسيان معلومة من الذاكرة", template: "انسَ واحذف من ذاكرتك المعلومة التالية: " },
  { command: "/خطة", label: "وضع التخطيط فقط (خطة + مهام بدون تنفيذ تعديلات)", template: "/خطة " },
  { command: "/plan", label: "Plan Mode — خطة عمل وقائمة مهام قبل التنفيذ", template: "/plan " },
  { command: "/مراجعة", label: "مراجعة مستقلة محايدة لآخر خطة أو تقرير قبل الاعتماد", template: "/مراجعة " },
  { command: "/review", label: "Independent Review — تدقيق محايد في 4 نقاط", template: "/review " },
];

const ROLE_STARTERS_MANAGER: Record<string, string[]> = {
  AGENCY_MANAGER: [
    "لخّص وضع الوكالة اليوم: العملاء النشطين والفواتير المتأخرة",
    "راجع هوامش الربح وأي عميل يحتاج متابعة عاجلة",
    "اعرض المهارات المتاحة واقترح مهارة لمتابعة التحصيل",
  ],
  HR_ASSISTANT: [
    "اعرض ملخص حضور وتأخير الفريق اليوم",
    "ما طلبات الإجازات أو السلف المعلّقة حالياً؟",
    "اقترح قاعدة أو مهارة لتنظيم متابعة الحضور اليومي",
  ],
  MEDIA_BUYER: [
    "لخّص أداء الحملات الإعلانية وأعلى منتج في التحويل",
    "أي حملة إعلانية تحتاج تعديل ميزانية أو إيقاف؟",
    "راجع قواعد التحسين وتعلم الإعلانات المفعّلة لديك",
  ],
  SHIPPING: [
    "اعرض الطلبات المتأخرة عن التسليم حالياً",
    "لخّص حالة الشحنات المفتوحة مع شركات الشحن",
    "كيف ترد على عميل يسأل عن تأخير شحنته؟",
  ],
  SALES: [
    "ما أكثر استفسارات العملاء تكراراً وكيف ترد عليها؟",
    "اعرض المنتجات الأكثر مبيعاً والعروض النشطة حالياً",
    "اقترح تعديلاً على أسلوبك لرفع نسبة تأكيد الطلبات",
  ],
  FACEBOOK_SALES_SUPPORT: [
    "ما المنتجات والعروض النشطة التي تقترحها للعملاء اليوم؟",
    "راجع قواعد الرد المفعّلة عليك واقترح تحسينها",
    "اعرض المهارات المتاحة للشركة المناسبة لخدمة العملاء",
  ],
  WHATSAPP_SUPPORT: [
    "ما أهم الأسئلة التي تحتاج إضافة في قاعدة المعرفة؟",
    "راجع أسلوبك في متابعة الطلبات والرد على العملاء",
    "اعرض المهارات المتاحة للشركة واقترح ما يفيد الدعم",
  ],
  INVENTORY: [
    "أي المنتجات قاربت على النفاد وتحتاج إعادة طلب؟",
    "اعرض ملخص حركة المخزون والأصناف الراكدة",
    "اقترح قاعدة تنبيه مبكر للمخزون المنخفض",
  ],
  STOCK_MONITOR: [
    "اعرض الأصناف التي اقتربت من حد الأمان في المخزون",
    "ما معدل السحب اليومي لأكثر 5 منتجات مبيعاً؟",
    "لخّص تقدم المتجر نحو التارجت اليومي",
  ],
  EDUCATION_CENTER: [
    "راجع محادثاتك على واتساب وماسنجر آخر 7 أيام وقولي إيه التحسينات والأخطاء",
    "اعرض تقرير الجودة وأسئلة أولياء الأمور اللي ملهاش إجابة واضحة",
    "اقترح تعديل على ملف التعليمات بناءً على ردودك الفعلية للعملاء",
  ],
};

const DEFAULT_MANAGER_STARTERS = [
  "ما أهم ما يحتاج انتباهي اليوم؟",
  "لخّص قدراتك الحالية والمهارات المتاحة للشركة",
  "اقترح تحسيناً عملياً على أسلوب عملك واعرضه للاعتماد",
];

const CUSTOMER_PREVIEW_STARTERS: Record<string, string[]> = {
  AGENCY_MANAGER: [
    "مساء الخير، عايز أستفسر عن باقات إدارة الإعلانات عندكم",
    "إيه خطوات الشغل معاكم والأسعار؟",
    "ممكن تقرير عن أداء حملتي الشهر ده؟",
  ],
  HR_ASSISTANT: [
    "عايز أعرف رصيد إجازاتي المتبقي",
    "ممكن أقدّم على إذن خروج بكرة؟",
    "موعد صرف المرتب امتى؟",
  ],
  SHIPPING: [
    "طلبي متأخر بقاله 3 أيام، فين الشحنة دلوقتي؟",
    "عايز أغيّر عنوان التوصيل لطلبي",
    "تكلفة الشحن للإسكندرية كام وبيوصل في قد إيه؟",
  ],
};

const DEFAULT_CUSTOMER_STARTERS = [
  "السلام عليكم، إيه العروض المتاحة عندكم النهاردة؟",
  "عايز أعرف تفاصيل الشحن والأسعار",
  "الطلب بتاعي وصل فين؟",
];

export function getStartersForAgent(agentRole: string | undefined, mode: UnifiedChatMode): string[] {
  const role = String(agentRole || "").trim().toUpperCase();
  if (mode === "customer_preview") {
    if (CUSTOMER_PREVIEW_STARTERS[role]) return CUSTOMER_PREVIEW_STARTERS[role];
    if (role.includes("SHIP")) return CUSTOMER_PREVIEW_STARTERS.SHIPPING;
    if (role.includes("HR")) return CUSTOMER_PREVIEW_STARTERS.HR_ASSISTANT;
    if (role.includes("AGENCY")) return CUSTOMER_PREVIEW_STARTERS.AGENCY_MANAGER;
    return DEFAULT_CUSTOMER_STARTERS;
  }

  if (ROLE_STARTERS_MANAGER[role]) return ROLE_STARTERS_MANAGER[role];
  if (role.includes("AGENCY")) return ROLE_STARTERS_MANAGER.AGENCY_MANAGER;
  if (role.includes("HR")) return ROLE_STARTERS_MANAGER.HR_ASSISTANT;
  if (role.includes("MEDIA") || role.includes("AD")) return ROLE_STARTERS_MANAGER.MEDIA_BUYER;
  if (role.includes("SHIP")) return ROLE_STARTERS_MANAGER.SHIPPING;
  if (role.includes("STOCK") || role.includes("INVENT")) return ROLE_STARTERS_MANAGER.INVENTORY;
  if (role.includes("SALE") || role.includes("SUPPORT")) return ROLE_STARTERS_MANAGER.SALES;
  return DEFAULT_MANAGER_STARTERS;
}

/**
 * Extract up to 3 actionable follow-up suggestion chips when an agent enumerates
 * concrete skill/action options and asks the manager which one to execute.
 */
export function extractQuickActions(text: string): Array<{ label: string; prompt: string }> {
  if (!text || !/[؟?]/.test(text)) return [];
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const items: Array<{ label: string; prompt: string }> = [];

  for (const line of lines) {
    // Pattern: `collections_followup — ترتيب المتأخرات...` or `1. متابعة التحصيل — ...`
    const codeMatch = /^(?:[-•*\d.)\s]+)?[`"]?([a-z][a-z0-9_.-]{2,40})[`"]?\s*[—–\-:]\s*(.+)$/i.exec(line);
    if (codeMatch) {
      const desc = codeMatch[2].replace(/\*\*/g, "").trim();
      const shortLabel = desc.split(/[،,.]/)[0].trim().slice(0, 46);
      if (shortLabel.length >= 6) {
        items.push({
          label: shortLabel,
          prompt: `نفّذ/جهّز خيار «${shortLabel}» واعرضه عليّ للاعتماد.`,
        });
      }
      continue;
    }

    const numberedAr = /^(?:\d+[.)]|[-•*])\s+\*\*([^*]{4,48})\*\*/.exec(line);
    if (numberedAr) {
      const title = numberedAr[1].trim();
      items.push({
        label: title,
        prompt: `ابدأ بـ «${title}» الآن.`,
      });
    }
  }

  return items.slice(0, 3);
}
