import { getAgentToolLabel } from "@/lib/agentLabels";

type Args = Record<string, unknown>;

export interface ApprovalDetail {
  label: string;
  value: string;
}

const BROADCAST_TOOL = "facebook_broadcast_24h_manage";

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
  cost: "التكلفة",
  stock: "المخزون",
  set_stock: "تعيين المخزون",
  min_stock: "الحد الأدنى للمخزون",
  variant_name_or_sku: "المقاس / اللون",
  apply_to_all_variants: "تطبيق على كل المقاسات والألوان",
  variants: "المتغيرات (المقاسات والألوان)",
  images: "الصور",
  add_images: "إضافة صور",
  pixel_id: "معرف البكسل (Pixel ID)",
  pixel_name: "اسم البكسل",
  enable_pixel: "تفعيل البكسل",
  set_primary: "تعيين كبكسل رئيسي",
  currency: "العملة",
  quantity: "الكمية",
  quantity_delta: "تغيير الكمية",
  amount: "المبلغ",
  total: "الإجمالي",
  app_name: "التطبيق",
  app_slug: "معرف التطبيق",
  billing_cycle: "دورة الفوترة",
  subscription_cost: "قيمة الاشتراك",
  wallet_balance_before: "رصيد المحفظة الحالي",
  wallet_balance_after: "الرصيد بعد الخصم",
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
  draft_id: "رقم المسودة",
  draft_ids: "المسودات",
  video_url: "رابط الفيديو",
  video_id: "معرّف الفيديو",
  image_url: "رابط الصورة",
  creative_type: "نوع الكرياتيف",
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
  skills: "المهارات",
  tools: "الأدوات",
  duration: "المدة",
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
  education_demo_lead_assign: ["plan_summary", "from_employee", "to_employees", "lead_ids", "count"],
  workspace_app_manage: ["plan_summary", "approved_max_cost", "app_slug"],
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

export function approvalToolLabel(tool: string, args: Args): string {
  // One tool sends on both channels.
  return tool === BROADCAST_TOOL && isWhatsApp(args) ? "رسائل واتساب الجماعية" : getAgentToolLabel(tool);
}

const WORKSPACE_APP_ACTION_LABELS: Record<string, string> = {
  activate: "تفعيل",
  renew: "تجديد",
  deactivate: "إلغاء تفعيل",
};
const WORKSPACE_APP_CYCLE_LABELS: Record<string, string> = {
  monthly: "شهري",
  yearly: "سنوي",
};

function workspaceAppDetails(args: Args): ApprovalDetail[] {
  const actionKey = text(args["action"]).toLowerCase();
  const cycleKey = text(args["billing_cycle"]).toLowerCase();
  const base: ApprovalDetail[] = [
    { label: "التطبيق", value: text(args["app_name"]) || text(args["app_slug"]) },
    { label: "الإجراء", value: WORKSPACE_APP_ACTION_LABELS[actionKey] || text(args["action"]) },
    { label: "دورة الفوترة", value: actionKey === "deactivate" ? "" : (WORKSPACE_APP_CYCLE_LABELS[cycleKey] || text(args["billing_cycle"])) },
    { label: "قيمة الاشتراك", value: text(args["subscription_cost"]) },
    { label: "رصيد المحفظة الحالي", value: text(args["wallet_balance_before"]) },
    { label: "الرصيد بعد الخصم", value: text(args["wallet_balance_after"]) },
  ];
  return base.filter((row) => row.value);
}

/** True when an approval is an agent asking to borrow or permanently add tools. */
export function isToolRequest(tool: string, args: Args): boolean {
  return (
    tool === "update_agent_capabilities" &&
    text(args["action"]).toLowerCase() === "add" &&
    typeof args["duration"] === "string" &&
    args["duration"].trim().length > 0
  );
}

/** A request about tools only: its title names them and says whether they come or go. */
export function namesTools(tool: string, args: Args): boolean {
  return (
    tool === "update_agent_capabilities" &&
    Array.isArray(args["tools"]) &&
    args["tools"].length > 0 &&
    !(Array.isArray(args["skills"]) && args["skills"].length > 0)
  );
}

/** Everything the approval will run with, except `shown`: the fields the card already renders. */
export function approvalDetails(tool: string, args: Args, shown: string[]): ApprovalDetail[] {
  if (tool === BROADCAST_TOOL) return broadcastDetails(args);
  if (tool === "workspace_app_manage") return workspaceAppDetails(args);
  const inTitle = namesTools(tool, args) ? ["action", "tools", "duration"] : (TITLE_ARGS[tool] ?? []);
  return listArgs(args, [...ROUTING_ARGS, ...inTitle, ...shown]);
}
