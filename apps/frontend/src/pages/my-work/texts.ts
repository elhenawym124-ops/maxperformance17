import { ORDER_DAYS, type WorkKey } from "./useWorkSection";

const AR = {
  title: "شغلي في كل الشركات",
  waiting: "محتاج تصرّف",
  orders: "الطلبات",
  refresh: "تحديث",
  sections: {
    messages: "رسائل مستنية رد",
    orders: "طلبات مستنية تأكيد",
    approvals: "موافقات الوكلاء",
    tasks: "مهامي المتأخرة والنهارده",
  } as Record<WorkKey, string>,
  window: { messages: "آخر 7 أيام", orders: `آخر ${ORDER_DAYS} يوم` } as Partial<Record<WorkKey, string>>,
  showAll: "عرض الكل",
  nothing: "مفيش حاجة مستنية",
  failed: "تعذر التحميل",
  retry: "حاول تاني",
  missing: "تعذر التحميل من:",
  unnamed: "عميل من غير اسم",
  late: "متأخرة",
  today: "النهارده",
  noAccess: "مفيش شغل متاح لك في شركاتك",
};
const EN: typeof AR = {
  title: "My work in all companies",
  waiting: "Needs action",
  orders: "Orders",
  refresh: "Refresh",
  sections: {
    messages: "Messages waiting for a reply",
    orders: "Orders waiting for confirmation",
    approvals: "Agent approvals",
    tasks: "My tasks, late and due today",
  },
  window: { messages: "last 7 days", orders: `last ${ORDER_DAYS} days` },
  showAll: "Show all",
  nothing: "Nothing is waiting",
  failed: "Could not load",
  retry: "Try again",
  missing: "Could not load:",
  unnamed: "Unnamed customer",
  late: "Late",
  today: "Today",
  noAccess: "No work is open to you in your companies",
};

export type WorkTexts = typeof AR;
export const workTexts = (isEn: boolean): WorkTexts => (isEn ? EN : AR);
