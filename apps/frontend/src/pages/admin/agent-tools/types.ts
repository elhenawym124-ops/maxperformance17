export interface ToolDefinition {
  name: string;
  description: string;
  description_overridden?: boolean;
  sideEffects: "read" | "write";
  requiresApproval: boolean;
  approvalMode?: string;
  source?: string;
  runtimeSource?: string;
  aliases?: string[];
  companyScoped?: boolean;
  group?: string;
  parameters?: Record<string, any>;
  schema?: Record<string, any>;
}

export interface AgentDefinition {
  id: string;
  name: string;
  role: string;
  icon: string;
  status: string;
  allowedTools: string[];
  toolAutonomy?: Record<string, string>;
  /** ai.agents.config — `approval_mode: "open"` means no per-write approval. */
  config?: { approval_mode?: string } & Record<string, unknown>;
}

export interface AgentToolInfo {
  id: string;
  name: string;
  role: string;
  icon: string;
  status: string;
  autonomy?: string;
}

export type ToolSideEffectFilter = "all" | "read" | "write";
export type ToolInstallFilter = "all" | "installed" | "uninstalled";

export interface ToolGroupMeta {
  key: string;
  labelAr: string;
  icon: string;
  colorClass: string;
}

export const KNOWN_TOOL_GROUPS: Record<string, ToolGroupMeta> = {
  all: { key: "all", labelAr: "الكل", icon: "", colorClass: "text-primary" },
  order: { key: "order", labelAr: "الطلبات والمبيعات", icon: "", colorClass: "text-warning" },
  product: { key: "product", labelAr: "كتالوج المنتجات", icon: "", colorClass: "text-info" },
  facebook: { key: "facebook", labelAr: "إعلانات ميتا وفيسبوك", icon: "", colorClass: "text-primary" },
  customer: { key: "customer", labelAr: "العملاء والمحادثات", icon: "", colorClass: "text-success" },
  inventory: { key: "inventory", labelAr: "المخزون والمستودعات", icon: "", colorClass: "text-info" },
  sales: { key: "sales", labelAr: "المبيعات والصفقات", icon: "", colorClass: "text-destructive" },
  shipping: { key: "shipping", labelAr: "الشحن والتوصيل", icon: "", colorClass: "text-warning" },
  medical: { key: "medical", labelAr: "العيادات والمواعيد", icon: "", colorClass: "text-success" },
  hotel: { key: "hotel", labelAr: "الفنادق والغرف", icon: "", colorClass: "text-warning" },
  governance: { key: "governance", labelAr: "الحوكمة والرقابة", icon: "", colorClass: "text-primary" },
  knowledge_base: { key: "knowledge_base", labelAr: "قاعدة المعرفة", icon: "", colorClass: "text-info" },
  hr: { key: "hr", labelAr: "الموارد البشرية", icon: "", colorClass: "text-success" },
  smart_seller: { key: "smart_seller", labelAr: "البيع الذكي", icon: "", colorClass: "text-primary" },
  system: { key: "system", labelAr: "النظام والبيئة", icon: "", colorClass: "text-muted-foreground" },
  mcp: { key: "mcp", labelAr: "بروتوكول MCP", icon: "", colorClass: "text-primary" },
  other: { key: "other", labelAr: "أخرى", icon: "", colorClass: "text-muted-foreground" },
};

export function getToolGroupMeta(groupName?: string): ToolGroupMeta {
  if (!groupName) return KNOWN_TOOL_GROUPS.other;
  const key = groupName.toLowerCase().trim();
  if (key in KNOWN_TOOL_GROUPS) {
    return KNOWN_TOOL_GROUPS[key];
  }
  // Heuristics
  if (key.includes("order") || key.includes("cart")) return KNOWN_TOOL_GROUPS.order;
  if (key.includes("product")) return KNOWN_TOOL_GROUPS.product;
  if (key.includes("fb") || key.includes("facebook") || key.includes("ad")) return KNOWN_TOOL_GROUPS.facebook;
  if (key.includes("customer") || key.includes("chat") || key.includes("whatsapp")) return KNOWN_TOOL_GROUPS.customer;
  if (key.includes("stock") || key.includes("inventory")) return KNOWN_TOOL_GROUPS.inventory;
  if (key.includes("clinic") || key.includes("medical") || key.includes("patient")) return KNOWN_TOOL_GROUPS.medical;
  if (key.includes("hotel") || key.includes("room")) return KNOWN_TOOL_GROUPS.hotel;
  if (key.includes("mcp")) return KNOWN_TOOL_GROUPS.mcp;
  return {
    key: groupName,
    labelAr: groupName,
    icon: "",
    colorClass: "text-muted-foreground",
  };
}
