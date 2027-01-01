export interface TemplateCostRow {
  id: string;
  name: string;
  localName: string | null;
  language: string | null;
  category: string | null;
  status: string | null;
  sent: number;
  delivered: number;
  cost: number;
  costPerDelivered: number | null;
}

export interface TemplateCostsAccount {
  id: string;
  name: string;
  phoneNumber: string | null;
  isDefault: boolean;
}

export interface TemplateCostsResponse {
  success: boolean;
  range: { startDate: string; endDate: string; days: number };
  timezone: string | null;
  currency: string | null;
  accounts: TemplateCostsAccount[];
  selectedAccountId: string | null;
  selectedAccountName: string | null;
  summary: {
    totalCost: number;
    totalDelivered: number;
    totalSent: number;
    templateCount: number;
  };
  templates: TemplateCostRow[];
  warnings: string[];
  limits: { earliestDate: string; latestDate: string };
  reconciliation: {
    pricingTemplateCost: number;
    pricingTemplateVolume: number;
    pricingTotalCost: number;
    difference: number;
  } | null;
}

export const CATEGORY_LABELS: Record<string, string> = {
  MARKETING: "تسويقي",
  UTILITY: "خدمي",
  AUTHENTICATION: "مصادقة",
};

const STATUS_LABELS: Record<string, string> = {
  APPROVED: "معتمد",
  PENDING: "قيد المراجعة",
  REJECTED: "مرفوض",
  PAUSED: "موقوف",
  DISABLED: "معطّل",
  LIMIT_EXCEEDED: "تجاوز الحد",
  IN_APPEAL: "قيد الاستئناف",
  DELETED: "محذوف",
};

export function formatCost(value: number) {
  return (Number(value) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function formatCount(value: number) {
  return (Number(value) || 0).toLocaleString("en-US");
}

export function templateLabel(row: TemplateCostRow) {
  return row.localName || row.name;
}

export function statusLabel(status: string | null) {
  if (!status) return "";
  return STATUS_LABELS[status] || status;
}

export function templateMeta(row: TemplateCostRow) {
  return [
    row.localName ? row.name : null,
    row.language,
    statusLabel(row.status),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function categoryLabel(category: string | null) {
  if (!category) return "—";
  return CATEGORY_LABELS[category] || category;
}
