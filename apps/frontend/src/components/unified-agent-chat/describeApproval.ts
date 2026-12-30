import { getAgentToolLabel } from "@/lib/agentLabels";
import { packageCycleLabel } from "@/pages/competitors/packageCycle";
import { isToolRequest } from "./approvalDetails";

const INSTRUCTION_FILE_LABELS: Record<string, string> = {
  SOUL: "الهوية والأسلوب (SOUL)",
  AGENTS: "قواعد التنسيق (AGENTS)",
  TOOLS: "دليل الأدوات (TOOLS)",
  PERSONA: "تعليمات المتجر (PERSONA)",
};

const ARG_LABELS: Record<string, string> = {
  name: "الاسم",
  title: "العنوان",
  product_name: "المنتج",
  competitor_name: "المنافس",
  order_number: "الطلب",
  new_price: "السعر الجديد",
  price: "السعر",
  quantity: "الكمية",
  status: "الحالة",
  reason: "السبب",
  discount_value: "قيمة الخصم",
  skill_id: "المهارة",
  rule_title: "القاعدة",
};

/** What the merchant approves, in Arabic: a title line, then one line per item. */
export function describeApproval(tool: string, args: Record<string, unknown>): string {
  const name = String(args["name"] || args["skill_id"] || args["rule_title"] || "").trim();
  const action = String(args["action"] || "").trim().toLowerCase();

  if (isToolRequest(tool, args)) {
    const rawTools = Array.isArray(args["tools"]) ? args["tools"] : [];
    const labels = rawTools.map((t) => getAgentToolLabel(String(t || ""))).filter(Boolean);
    return labels.length ? `محتاج أداة «${labels.join("، ")}»` : getAgentToolLabel(tool);
  }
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
    const target = String(args["target"] || "").toUpperCase();
    const mode = String(args["mode"] || "append").toLowerCase();
    const file = INSTRUCTION_FILE_LABELS[target] || target;
    if (mode === "patch") {
      const rep = args["new_snippet"] !== undefined && args["new_snippet"] !== null
        ? String(args["new_snippet"]).trim()
        : String(args["content"] || "").trim();
      return `${rep ? "تعديل جزئي في" : "حذف سطور من"} ${file}`;
    }
    if (mode === "revert") {
      return `استرجاع النسخة السابقة من ${file}`;
    }
    return `${mode === "replace" ? "استبدال" : "إضافة إلى"} ${file}`;
  }
  if (tool === "education_demo_lead_assign") {
    // Written by the server with the employees' names; the arguments hold only their ids.
    return String(args["plan_summary"] || "").trim() || getAgentToolLabel(tool);
  }
  if (tool === "workspace_app_manage") {
    return String(args["plan_summary"] || "").trim() || getAgentToolLabel(tool);
  }
  if (tool === "record_learned_rule") {
    return `تثبيت قاعدة تشغيلية${name ? `: «${name}»` : ""}`;
  }
  if (tool === "report_platform_request") {
    const reqTitle = String(args["title"] || "").trim();
    return `رفع طلب لفريق منصة MaxP${reqTitle ? `: «${reqTitle}»` : ""}`;
  }

  if (tool === "competitor_save") {
    // List every item: the merchant approves exactly what will be saved.
    const list = (value: unknown) => (Array.isArray(value) ? (value as Array<Record<string, unknown>>) : []);
    const products = list(args["products"]).map((p) => {
      // The daily competitor run asks about one changed price at a time.
      const was = p["old_price"] ? `كان ${p["old_price"]}، بقى ` : "";
      const price = was + [p["price"], p["currency"]].filter(Boolean).join(" ");
      return `${p["name"]} (${price}${p["billing"] ? `، ${packageCycleLabel({ cycle: p["billing"] })}` : ""})`;
    });
    const ads = list(args["ads"]).map((ad) => `إعلان: ${String(ad["headline"] || ad["text"] || "").slice(0, 70)}`);
    return [`حفظ بيانات منافس${name ? ` «${name}»` : ""}`, ...products, ...ads].join("\n");
  }

  const label = getAgentToolLabel(tool);
  const details = Object.entries(ARG_LABELS)
    .map(([key, ar]) => {
      const val = args[key];
      if (val === undefined || val === null || val === "") return "";
      return `${ar}: ${String(val).slice(0, 70)}`;
    })
    .filter(Boolean)
    .slice(0, 3);
  return details.length ? `${label} — ${details.join(" · ")}` : label;
}
