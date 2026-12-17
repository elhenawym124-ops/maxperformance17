/** أنواع تقرير المصروفات والأرباح لكل عميل — منفصلة عن types.ts بتاع الداشبورد. */
import type { AgencyClient } from "../../dashboard/types";

export type ExpenseCategoryKey =
  | "ADS"
  | "FREELANCER"
  | "TOOLS"
  | "PRODUCTION"
  | "MEDIA"
  | "OTHER";

export type ExpenseKind = "EXPENSE" | "AD_TOPUP" | "AD_REFUND";
export type ExpenseFundType = "FEES" | "AD_CUSTODY";

export interface ClientExpense {
  id: string;
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  date: string;
  category: ExpenseCategoryKey | string;
  title: string;
  amount: number;
  /** EXPENSE (تكلفة) | AD_TOPUP (شحن إعلانات) | AD_REFUND (رد أمانة) */
  kind?: ExpenseKind | string;
  fundType?: ExpenseFundType | string | null;
  paidFromTreasury?: boolean;
  method?: string | null;
  treasuryStatus?: string;
  treasuryPostingId?: string | null;
  notes?: string;
  createdAt?: string;
}

export interface AgencyClientWithExpenses extends AgencyClient {
  updatedAt?: string;
  expenses?: ClientExpense[];
  payments?: Array<{
    id: string;
    month: string;
    amount: number;
    method?: string;
    kind?: string;
    date?: string;
    createdAt?: string;
    reference?: string;
    note?: string;
  }>;
}

export interface MonthFinance {
  month: string;
  fee: number;
  services: number;
  extras: number;
  revenue: number;
  expenses: number;
  profit: number;
  margin: number;
  collected: number;
  outstanding: number;
}

export interface LedgerLine {
  id: string;
  date: string;
  label: string;
  kind: "invoice" | "payment";
  debit: number;
  credit: number;
  balance: number;
}

export const EXPENSE_CATEGORIES: Array<{ key: ExpenseCategoryKey; label: string }> = [
  { key: "FREELANCER", label: "فريلانسر / تنفيذ" },
  { key: "ADS", label: "إعلانات مدفوعة من الوكالة" },
  { key: "TOOLS", label: "أدوات واشتراكات" },
  { key: "PRODUCTION", label: "إنتاج وتصوير" },
  { key: "MEDIA", label: "شراء مساحات" },
  { key: "OTHER", label: "مصروف آخر" },
];

export const EXPENSE_CATEGORY_LABEL: Record<string, string> = EXPENSE_CATEGORIES.reduce(
  (acc, item) => ({ ...acc, [item.key]: item.label }),
  {},
);

export const EXPENSE_KINDS: Array<{ key: ExpenseKind; label: string }> = [
  { key: "EXPENSE", label: "مصروف" },
  { key: "AD_TOPUP", label: "شحن إعلانات" },
  { key: "AD_REFUND", label: "رد أمانة" },
];

export const EXPENSE_KIND_LABEL: Record<string, string> = EXPENSE_KINDS.reduce(
  (acc, item) => ({ ...acc, [item.key]: item.label }),
  {},
);

/** حالة الترحيل للخزينة — الشيب اللي بيتعرض جنب الحركة. */
export function expenseTreasuryLabel(status?: string): { label: string; tone: "success" | "warning" | "muted" | "danger" } | null {
  switch (String(status || "")) {
    case "POSTED":
      return { label: "في الخزينة", tone: "success" };
    case "PENDING_CONFIRM":
      return { label: "بانتظار التأكيد", tone: "warning" };
    case "PENDING":
    case "PENDING_RETRY":
      return { label: "بانتظار الترحيل", tone: "muted" };
    case "BLOCKED":
      return { label: "مرفوض", tone: "danger" };
    case "REVERSED":
      return { label: "معكوس", tone: "muted" };
    default:
      return null;
  }
}
