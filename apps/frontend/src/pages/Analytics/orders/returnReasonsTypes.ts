export interface ReturnReasonAnalyticsSummary {
  totalReturns: number;
  totalOrders: number;
  returnRate: number;
  totalRefundValue: number;
  avgReturnValue: number;
  withReasonCount: number;
  withoutReasonCount: number;
  resolvedCount: number;
  resolutionRate: number;
  topReason: { reason: string; count: number; percentage: number } | null;
  topCategory: { category: string; count: number; percentage: number } | null;
}

export interface ReasonRow {
  id: string;
  reason: string;
  category: string;
  count: number;
  percentage: number;
  refundAmount: number;
  latestAt?: string | null;
}

export interface CategoryRow {
  category: string;
  count: number;
  percentage: number;
  refundAmount: number;
}

export interface StatusRow {
  status: string;
  count: number;
  percentage: number;
}

export interface TrendRow {
  date: string;
  count: number;
  refundAmount: number;
}

export interface ProductRow {
  product: string;
  count: number;
  refundAmount: number;
}

export interface RecentReturn {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  region: string;
  total: number;
  refundAmount: number;
  reason: string;
  category: string;
  status: string;
  receivedStatus: string;
  createdAt?: string | null;
  reviewUrl: string;
}

export interface ReturnReasonsAnalyticsData {
  summary: ReturnReasonAnalyticsSummary;
  reasonBreakdown: ReasonRow[];
  categoryBreakdown: CategoryRow[];
  statusBreakdown: StatusRow[];
  dailyTrend: TrendRow[];
  byProduct: ProductRow[];
  recentReturns: RecentReturn[];
}

export const STATUS_META: Record<
  string,
  { label: string; color: string; pill: string }
> = {
  PENDING: {
    label: "معلق",
    color: "var(--color-warning)",
    pill: "border-amber-500/20 text-warning bg-warning/10",
  },
  APPROVED: {
    label: "معتمد",
    color: "var(--color-info)",
    pill: "border-sky-500/20 text-info bg-info/10",
  },
  REJECTED: {
    label: "مرفوض",
    color: "var(--color-destructive)",
    pill: "border-rose-500/20 text-destructive bg-destructive/10",
  },
  COMPLETED: {
    label: "مكتمل",
    color: "var(--color-success)",
    pill: "border-emerald-500/20 text-success bg-success/10",
  },
};

export const PALETTE = [
  "var(--color-destructive)",
  "var(--color-warning)",
  "var(--color-info)",
  "var(--color-success)",
  "var(--color-primary)",
  "var(--color-warning)",
  "var(--color-info)",
  "var(--color-success)",
  "var(--color-primary)",
  "var(--color-destructive)",
];
