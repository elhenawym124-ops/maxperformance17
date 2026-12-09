/** أنواع تقرير المصروفات والأرباح لكل عميل — منفصلة عن types.ts بتاع الداشبورد. */
import type { AgencyClient } from "../../dashboard/types";

export type ExpenseCategoryKey =
  | "ADS"
  | "FREELANCER"
  | "TOOLS"
  | "PRODUCTION"
  | "MEDIA"
  | "OTHER";

export interface ClientExpense {
  id: string;
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  date: string;
  category: ExpenseCategoryKey | string;
  title: string;
  amount: number;
  notes?: string;
  createdAt?: string;
}

export interface AgencyClientWithExpenses extends AgencyClient {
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
