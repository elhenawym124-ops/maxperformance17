import React from "react";
import { apiClient } from "../../../../services/apiClient";
import { getStatusDisplay } from "../../../../utils/statusRegistry";
import { AlertTriangle, Inbox, RefreshCw, ArrowUpRight, ArrowDownRight } from "lucide-react";

export type MovementMode = "all" | "manual" | "auto";

export interface MovementFilterProps {
  startDate: string;
  endDate: string;
  mode: MovementMode;
  onSwitchToVelocity?: () => void;
}

export interface MovementHistoryEntry {
  status: string;
  oldStatus: string | null;
  changedBy: string | null;
  userName: string | null;
  reason: string | null;
  createdAt: string;
  auto: boolean;
}

export const fetchMovement = async <T,>(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T> => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  const res = await apiClient.get<{ success: boolean; data: T }>(
    `/analytics/order-movement/${path}?${qs.toString()}`,
  );
  return res.data.data;
};

export const getStatusLabel = (code: string): string => {
  const c = String(code || "").toUpperCase();
  if (!c) return "-";
  return getStatusDisplay(c).label;
};

export const getStatusColorClass = (code: string): string => {
  const c = String(code || "").toUpperCase();
  if (!c) return "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground";
  return getStatusDisplay(c).colorClass;
};

export const STATUS_CHART_COLORS: Record<string, string> = {
  PENDING: "var(--color-warning)",
  DRAFT: "var(--color-muted-foreground)",
  CONFIRMED: "var(--color-info)",
  SCHEDULED: "var(--color-warning)",
  ON_HOLD: "var(--color-warning)",
  PROCESSING: "var(--color-primary)",
  SHIPPED: "var(--color-primary)",
  DELIVERED: "var(--color-success)",
  CANCELLED: "var(--color-destructive)",
  DUPLICATE_ORDER: "var(--color-warning)",
  REFUNDED: "var(--color-muted-foreground)",
  PARTIALLY_REFUNDED: "var(--color-muted-foreground)",
  RETURNED: "var(--color-destructive)",
  PARTIALLY_RETURNED: "var(--color-destructive)",
  PARTIALLY_DELIVERED: "var(--color-info)",
  EXCHANGED: "var(--color-primary)",
  TRASH: "var(--color-muted-foreground)",
  READY_TO_SHIP: "var(--color-success)",
  OUT_FOR_DELIVERY: "var(--color-primary)",
  LOST: "var(--color-destructive)",
  PENDING_PREPARATION: "var(--color-warning)",
  PREPARING: "var(--color-info)",
  READY: "var(--color-success)",
  QUALITY_CHECK: "var(--color-info)",
  PACKAGED: "var(--color-info)",
  ON_HOLD_PREP: "var(--color-warning)",
  NOT_SHIPPED: "var(--color-muted-foreground)",
  STOCK_SHORTAGE: "var(--color-destructive)",
  SHORTAGE_FAILED: "var(--color-primary)",
  PENDING_CANCELLATION: "var(--color-destructive)",
};

export const CHART_PALETTE = [
  "var(--color-primary)", "var(--color-primary)", "var(--color-destructive)", "var(--color-warning)", "var(--color-success)",
  "var(--color-info)", "var(--color-destructive)", "var(--color-info)", "var(--color-primary)", "var(--color-warning)",
  "var(--color-success)", "var(--color-info)", "var(--color-destructive)", "var(--color-warning)", "var(--color-muted-foreground)",
];

export const statusChartColor = (code: string, index = 0): string => {
  const direct = STATUS_CHART_COLORS[String(code || "").toUpperCase()];
  if (direct) return direct;
  return CHART_PALETTE[index % CHART_PALETTE.length] ?? "var(--color-primary)";
};

export const formatNumber = (value: number | null | undefined): string =>
  (Number(value || 0)).toLocaleString("ar-EG");

export const formatCurrency = (value: number | null | undefined): string =>
  `${formatNumber(value)} ج.م`;

export const formatPercent = (value: number | null | undefined, digits = 1): string =>
  `${Number(value || 0).toFixed(digits)}%`;

export const formatDuration = (hours: number | null | undefined): string => {
  const h = Number(hours || 0);
  if (h <= 0) return "0س";
  if (h < 24) return `${Math.round(h)}س`;
  const days = Math.floor(h / 24);
  const rem = Math.round(h % 24);
  if (rem === 0) return `${days}يوم`;
  return `${days}يوم ${rem}س`;
};

export const formatDate = (value: string | null | undefined): string => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" });
};

export const formatDateTime = (value: string | null | undefined): string => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const CHART_TOOLTIP_STYLE = {
  borderRadius: "12px",
  border: "1px solid rgba(99,102,241,0.15)",
  boxShadow: "0 10px 30px -10px rgba(0,0,0,0.25)",
  background: "rgba(255,255,255,0.96)",
  backdropFilter: "blur(8px)",
} as const;

/* ─── Shared UI Components ─── */

export function MovementCard({
  title,
  subtitle,
  action,
  className = "",
  children,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-xl border border-border dark:border-border bg-card/80 shadow-sm shadow-gray-200/50 dark:shadow-none backdrop-blur-sm ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-border dark:border-border">
          <div>
            {title && <h3 className="text-base font-semibold text-foreground">{title}</h3>}
            {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  icon: Icon,
  gradient = "from-indigo-500 to-primary",
  hint,
  trend,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  gradient?: string;
  hint?: string;
  trend?: { direction: "up" | "down"; label: string };
}) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-br ${gradient} p-5 text-white shadow-lg shadow-primary/10 transition-transform duration-200 hover:-translate-y-0.5`}>
      <div className="absolute -top-6 -left-6 h-24 w-24 rounded-full bg-white/10 blur-xl" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-white/80 text-xs font-medium">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
          {hint && <p className="mt-1 text-white/70 text-[11px]">{hint}</p>}
          {trend && (
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium">
              {trend.direction === "up" ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
              {trend.label}
            </p>
          )}
        </div>
        {Icon && (
          <div className="rounded-xl bg-white/15 p-2.5 shrink-0">
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusPill({ code }: { code: string }) {
  const c = String(code || "").toUpperCase();
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${getStatusColorClass(c)}`}>
      {getStatusLabel(c)}
    </span>
  );
}

export function AutoBadge({ auto }: { auto: boolean }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
        auto
          ? "bg-violet-100 text-primary dark:bg-primary/30 dark:text-primary"
          : "bg-sky-100 text-info dark:bg-info/30 dark:text-info"
      }`}
    >
      {auto ? "تلقائي" : "يدوي"}
    </span>
  );
}

export function LoadingState() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 min-h-[300px]">
      <div className="relative h-12 w-12">
        <div className="absolute inset-0 rounded-full border-4 border-primary dark:border-primary/40" />
        <div className="absolute inset-0 rounded-full border-4 border-t-indigo-600 animate-spin" />
      </div>
      <p className="text-sm text-muted-foreground">جارٍ تحميل التحليل...</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 min-h-[240px] rounded-xl border border-destructive/60 dark:border-destructive/40 bg-destructive/50 dark:bg-destructive/20 p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive dark:bg-destructive/30">
        <AlertTriangle className="h-6 w-6 text-destructive" />
      </div>
      <p className="text-sm font-medium text-destructive dark:text-destructive">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-xl bg-destructive px-4 py-2 text-xs font-medium text-white transition hover:bg-destructive"
        >
          <RefreshCw className="h-3.5 w-3.5" /> إعادة المحاولة
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message = "لا توجد بيانات في هذه الفترة" }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 min-h-[240px] rounded-xl border border-dashed border-border bg-muted dark:bg-muted p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted dark:bg-muted">
        <Inbox className="h-6 w-6 text-muted-foreground/80" />
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

export function ModeToggle({ mode, onChange }: { mode: MovementMode; onChange: (m: MovementMode) => void }) {
  const options: { value: MovementMode; label: string }[] = [
    { value: "all", label: "الكل" },
    { value: "manual", label: "يدوي" },
    { value: "auto", label: "تلقائي" },
  ];
  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-muted dark:bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
            mode === o.value
              ? "bg-card shadow-sm text-primary dark:text-primary"
              : "text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TruncatedNotice({ truncated }: { truncated?: boolean }) {
  if (!truncated) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-warning/70 dark:border-warning/50 bg-warning/70 dark:bg-warning/20 px-4 py-3 text-xs text-warning dark:text-warning">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        الفترة كبيرة جداً والنتيجة مبنية على أول 50,000 طلب فقط — صغّر فترة التاريخ للحصول على نتائج كاملة.
      </span>
    </div>
  );
}
