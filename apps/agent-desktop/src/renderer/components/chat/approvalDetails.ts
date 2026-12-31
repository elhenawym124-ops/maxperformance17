import { getAgentToolLabel } from "@/lib/agentLabels";

type Args = Record<string, unknown>;

export interface ApprovalDetail {
  label: string;
  value: string;
}

const BROADCAST_TOOL = "facebook_broadcast_24h_manage";

const INSTRUCTION_FILE_LABELS: Record<string, string> = {
  SOUL: "الهوية والأسلوب (SOUL)",
  AGENTS: "قواعد التنسيق (AGENTS)",
  TOOLS: "دليل الأدوات (TOOLS)",
  PERSONA: "تعليمات المتجر (PERSONA)",
};

/** Display order too: what matters most comes first. A field missing here still shows, under its own name. */
const ARG_LABELS: Record<string, string> = {
  action: "الإجراء",
  name: "الاسم",
  title: "العنوان",
  message: "الرسالة",
  to: "إلى",
  subject: "الموضوع",
  body: "نص الرسالة",
  order_number: "الطلب",
  order_ids: "الطلبات",
  customer_name: "العميل",
  customer_phone: "هاتف العميل",
  phone: "الهاتف",
  address: "المكان",
  city: "المدينة",
  product_name: "المنتج",
  product_id: "رقم المنتج",
  new_price: "السعر الجديد",
  price: "السعر",
  compare_price: "السعر قبل الخصم",
  currency: "العملة",
  quantity: "الكمية",
  quantity_delta: "تغيير الكمية",
  amount: "المبلغ",
  total: "الإجمالي",
  budget: "الميزانية",
  daily_budget: "الميزانية اليومية",
  discount_value: "قيمة الخصم",
  discount_percent: "نسبة الخصم",
  cashback_percent: "نسبة الكاش باك",
  points: "النقاط",
  status: "الحالة",
  reason: "السبب",
  task_type: "نوع المهمة",
  category: "التصنيف",
  description: "الوصف",
  notes: "ملاحظات",
  note: "ملاحظة",
  channel: "القناة",
  channels: "القنوات",
  campaign_name: "اسم الحملة",
  wa_template_name: "قالب واتساب",
  wa_language_code: "لغة القالب",
  template_name: "القالب",
  audience: "الجمهور",
  audience_list_id: "قائمة العملاء",
  only_new: "للعملاء الجدد فقط",
  max_recipients: "الحد الأقصى للمستلمين",
  scheduled_at: "الموعد",
  schedule_type: "نوع الجدولة",
  target_time: "وقت التنفيذ",
  interval_minutes: "التكرار بالدقائق",
  prompt_instruction: "التعليمات",
  date: "التاريخ",
  start_date: "من تاريخ",
  end_date: "إلى تاريخ",
  start_time: "من الساعة",
  end_time: "إلى الساعة",
  enabled: "مفعّل",
  is_active: "مفعّل",
  isActive: "مفعّل",
  skill_id: "المهارة",
  trigger_phrases: "عبارات التشغيل",
  allowed_tools: "الأدوات المسموحة",
  rule_title: "القاعدة",
  rule_instructions: "نص القاعدة",
  rule_category: "تصنيف القاعدة",
  trigger_keywords: "كلمات التشغيل",
  instructions: "التعليمات",
  content: "المحتوى",
  summary: "الملخص",
  restored_from: "النسخة المستعادة",
  revision_id: "رقم النسخة",
  draft_updated_at: "وقت حفظ المسودة",
  listing_id: "رقم الإعلان",
  role: "الدور",
  carrier: "شركة الشحن",
  username: "اسم المستخدم",
  password: "كلمة المرور",
  api_key: "مفتاح الربط",
};
const LABEL_ORDER = Object.keys(ARG_LABELS);

/** Added by the server to route the call; not part of what is being approved. */
const ROUTING_ARGS = ["company_id", "companyId", "user_id", "agent_id", "agentId", "conversation_id", "thread_id", "approved", "draft_id"];
const SECRET_ARG = /password|api_?key|token|secret/i;

/** Fields the title line already shows, per tool. */
const TITLE_ARGS: Record<string, string[]> = {
  manage_agent_skill: ["name", "action"],
  update_agent_identity: ["name"],
  record_learned_rule: ["name", "rule_title"],
  report_platform_request: ["title"],
  update_agent_instructions: ["target", "mode"],
};

const REPEATS: Record<string, string> = { daily: "يوم", weekly: "أسبوع", monthly: "شهر" };
const ZONED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/;
/** The server schedules on Cairo time, whatever this computer's clock is set to. */
const CAIRO_TIME = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Cairo" });

const text = (value: unknown): string => String(value ?? "").trim();
const isWhatsApp = (args: Args) => text(args["channel"]).toLowerCase() === "whatsapp";

function formatValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(value.some((item) => item && typeof item === "object") ? "\n" : "، ");
  }
  if (value && typeof value === "object") {
    return listArgs(value as Args, []).map((row) => `${row.label}: ${row.value}`).join(" · ");
  }
  const raw = text(value);
  const time = ZONED_TIME.test(raw) ? new Date(raw) : null;
  return time && !Number.isNaN(time.getTime()) ? `${CAIRO_TIME.format(time)} بتوقيت القاهرة` : raw;
}

function listArgs(args: Args, skip: string[]): ApprovalDetail[] {
  const rank = (key: string) => (LABEL_ORDER.includes(key) ? LABEL_ORDER.indexOf(key) : LABEL_ORDER.length);
  return Object.keys(args)
    .filter((key) => !skip.includes(key))
    .sort((a, b) => rank(a) - rank(b))
    .map((key) => {
      const value = formatValue(args[key]);
      return { label: ARG_LABELS[key] ?? key, value: value && SECRET_ARG.test(key) ? "••••••" : value };
    })
    .filter((row) => row.value);
}

/** Who gets a broadcast and when: the defaults the server applies are spelled out, not left blank. */
function broadcastDetails(args: Args): ApprovalDetail[] {
  const whatsapp = isWhatsApp(args);
  const cap = Math.min(5000, Math.max(1, Number(args["max_recipients"]) || 500));
  const audience = !whatsapp
    ? "كل من راسل الصفحة خلال آخر 24 ساعة"
    : text(args["audience_list_id"])
      ? `قائمة عملاء محفوظة (${text(args["audience_list_id"])})`
      : "لم تُحدَّد قائمة عملاء";

  const unit = REPEATS[text(args["recurrence"]).toLowerCase()];
  const every = Math.min(12, Math.max(1, Number(args["recurrence_interval"]) || 1));
  const clock = [args["send_hour"], args["send_minute"] ?? 0].map((part) => text(part).padStart(2, "0")).join(":");
  const timing = unit
    ? `يتكرر تلقائيًا كل ${every > 1 ? `${every} ` : ""}${unit} الساعة ${clock} بتوقيت القاهرة، إلى أن توقفه`
    : formatValue(args["scheduled_at"]) || "فور الاعتماد";

  return [
    { label: "القالب", value: whatsapp ? text(args["wa_template_name"]) : "" },
    { label: "الرسالة", value: text(args["message"]) },
    { label: "المستلمون", value: `${audience}، بحد أقصى ${cap}${unit ? " في كل مرة" : ""}` },
    { label: "الموعد", value: timing },
    ...listArgs(args, [
      ...ROUTING_ARGS,
      ...["action", "channel", "message", "wa_template_name", "audience_list_id", "max_recipients", "limit"],
      ...["scheduled_at", "recurrence", "recurrence_interval", "send_hour", "send_minute"],
    ]),
  ].filter((row) => row.value);
}

/** A broadcast as the customer gets it, and whether approving it starts something that keeps going. */
export function broadcastPreview(tool: string, args: Args): { message: string; named: boolean; repeats: string | null } | null {
  if (tool !== BROADCAST_TOOL) return null;
  const message = text(args["message"]);
  const filled = message.replace(/\{\s*first_?name\s*\}/gi, "سارة");
  return { message: filled, named: filled !== message, repeats: REPEATS[text(args["recurrence"]).toLowerCase()] ?? null };
}

export function approvalToolLabel(tool: string, args: Args): string {
  // One tool sends on both channels.
  return tool === BROADCAST_TOOL && isWhatsApp(args) ? "رسائل واتساب الجماعية" : getAgentToolLabel(tool);
}

/** Everything the approval will run with, except `shown`: the fields the card already renders. */
export function approvalDetails(tool: string, args: Args, shown: string[]): ApprovalDetail[] {
  if (tool === BROADCAST_TOOL) return broadcastDetails(args);
  return listArgs(args, [...ROUTING_ARGS, ...(TITLE_ARGS[tool] ?? []), ...shown]);
}

export function describeApproval(tool: string, args: Args): string {
  const name = text(args["name"] || args["skill_id"] || args["rule_title"]);
  const action = text(args["action"]).toLowerCase();

  if (tool === "manage_agent_skill") {
    if (action === "update") return `تعديل مهارة${name ? ` «${name}»` : ""}`;
    if (action === "delete") return `حذف مهارة${name ? ` «${name}»` : ""}`;
    if (action === "revert") return `استرجاع نسخة سابقة${name ? ` لمهارة «${name}»` : ""}`;
    return `إنشاء مهارة${name ? ` «${name}»` : ""}`;
  }
  if (tool === "update_agent_identity") {
    return `تغيير اسم الوكيل${name ? ` إلى «${name}»` : ""}`;
  }
  if (tool === "update_agent_instructions") {
    const target = text(args["target"]).toUpperCase();
    const mode = text(args["mode"] || "append").toLowerCase();
    const file = INSTRUCTION_FILE_LABELS[target] || target;
    if (mode === "patch") {
      return `${text(args["new_snippet"] ?? args["content"]) ? "تعديل جزئي في" : "حذف سطور من"} ${file}`;
    }
    if (mode === "revert") {
      return `استرجاع النسخة السابقة من ${file}`;
    }
    return `${mode === "replace" ? "استبدال" : "إضافة إلى"} ${file}`;
  }
  if (tool === "record_learned_rule") {
    return `تثبيت قاعدة تشغيلية${name ? `: «${name}»` : ""}`;
  }
  if (tool === "report_platform_request") {
    const title = text(args["title"]);
    return `رفع طلب لفريق منصة MaxP${title ? `: «${title}»` : ""}`;
  }
  return approvalToolLabel(tool, args);
}
