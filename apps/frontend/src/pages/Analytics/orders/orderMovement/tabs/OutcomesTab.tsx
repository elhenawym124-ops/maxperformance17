import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  Package,
  Target,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import DeferredResponsiveContainer from "../../../../../components/ui/DeferredResponsiveContainer";
import {
  AutoBadge,
  CHART_TOOLTIP_STYLE,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  MovementCard,
  StatusPill,
  fetchMovement,
  formatCurrency,
  formatNumber,
  formatPercent,
  getStatusLabel,
  statusChartColor,
  type MovementFilterProps,
  TruncatedNotice,
} from "../orderMovementShared";

interface OutcomesSummary {
  totalOrders: number;
  delivered: number;
  failed: number;
  pending: number;
  successRate: number;
  deliveredRevenue: number;
  lostRevenue: number;
  failedRevenue: number;
}

interface OutcomeRow {
  status: string;
  count: number;
  percent: number;
  revenue: number;
  avgOrderValue: number;
  isTerminal: boolean;
}

interface ReasonRow {
  reason: string;
  count: number;
  revenue: number;
  status: string;
}

interface OutcomesData {
  truncated?: boolean;
  summary: OutcomesSummary;
  outcomes: OutcomeRow[];
  reasons: ReasonRow[];
  modeSplit: { manual: number; auto: number };
}

export default function OutcomesTab({ startDate, endDate, mode }: MovementFilterProps) {
  const [data, setData] = useState<OutcomesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchMovement<OutcomesData>("outcomes", {
        startDate,
        endDate,
        mode,
      });
      setData(payload);
    } catch {
      setError("تعذر تحميل النتائج النهائية");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const pieData = useMemo(
    () =>
      data?.outcomes.map((row) => ({ status: row.status, count: row.count })) ??
      [],
    [data],
  );

  const barData = useMemo(
    () =>
      data?.outcomes.map((row) => ({
        status: row.status,
        label: getStatusLabel(row.status),
        revenue: row.revenue,
      })) ?? [],
    [data],
  );

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data || data.summary.totalOrders === 0) return <EmptyState />;

  const { summary } = data;
  const manualPct = summary.totalOrders
    ? (data.modeSplit.manual / summary.totalOrders) * 100
    : 0;
  const autoPct = summary.totalOrders
    ? (data.modeSplit.auto / summary.totalOrders) * 100
    : 0;

  return (
    <div className="space-y-6">
      <TruncatedNotice truncated={data?.truncated} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="إجمالي الطلبات"
          value={formatNumber(summary.totalOrders)}
          icon={Package}
        />
        <KpiCard
          label="مُسلَّم"
          value={formatNumber(summary.delivered)}
          icon={CheckCircle2}
          gradient="from-success to-success"
          hint={formatCurrency(summary.deliveredRevenue)}
        />
        <KpiCard
          label="فاشل"
          value={formatNumber(summary.failed)}
          icon={XCircle}
          gradient="from-destructive to-destructive"
          hint={formatCurrency(summary.failedRevenue)}
        />
        <KpiCard
          label="نسبة النجاح"
          value={formatPercent(summary.successRate)}
          icon={Target}
          gradient="from-info to-primary"
        />
        <KpiCard
          label="الإيراد الضائع"
          value={formatCurrency(summary.lostRevenue)}
          icon={Banknote}
          gradient="from-warning to-warning"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <MovementCard
          title="توزيع النتائج"
          subtitle="عدد الطلبات حسب الحالة النهائية"
        >
          <div className="h-[280px]">
            <DeferredResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="count"
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={95}
                  paddingAngle={2}
                  strokeWidth={0}
                >
                  {pieData.map((entry, index) => (
                    <Cell
                      key={`cell-${entry.status}`}
                      fill={statusChartColor(entry.status, index)}
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0];
                    if (!item) return null;
                    const status = (
                      item.payload as { status?: string } | undefined
                    )?.status;
                    return (
                      <div
                        style={CHART_TOOLTIP_STYLE}
                        className="rounded-xl px-3 py-2"
                      >
                        <div className="text-sm font-semibold text-foreground">
                          {status ? getStatusLabel(status) : "-"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatNumber(Number(item.value ?? 0))} طلب
                        </div>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </DeferredResponsiveContainer>
          </div>
          <div className="mt-4 space-y-2">
            {data.outcomes.map((row) => (
              <div
                key={row.status}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: statusChartColor(row.status) }}
                  />
                  <span className="truncate text-foreground">
                    {getStatusLabel(row.status)}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {formatNumber(row.count)}
                  </span>
                  <span className="w-12 text-left">
                    {formatPercent(row.percent)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </MovementCard>

        <MovementCard
          title="الإيراد حسب النتيجة"
          subtitle="إجمالي قيمة الطلبات لكل حالة نهائية"
        >
          <div className="h-[320px]">
            <DeferredResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={barData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#374151"
                  opacity={0.12}
                />
                <XAxis
                  dataKey="label"
                  stroke="var(--color-muted-foreground)"
                  fontSize={12}
                  interval={0}
                />
                <YAxis stroke="var(--color-muted-foreground)" fontSize={12} />
                <Tooltip
                  cursor={{ fill: "rgba(99,102,241,0.06)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0];
                    if (!item) return null;
                    const status = (
                      item.payload as { status?: string } | undefined
                    )?.status;
                    return (
                      <div
                        style={CHART_TOOLTIP_STYLE}
                        className="rounded-xl px-3 py-2"
                      >
                        <div className="text-sm font-semibold text-foreground">
                          {status ? getStatusLabel(status) : "-"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatCurrency(Number(item.value ?? 0))}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
                  {barData.map((entry, index) => (
                    <Cell
                      key={`bar-${entry.status}`}
                      fill={statusChartColor(entry.status, index)}
                    />
                  ))}
                </Bar>
              </BarChart>
            </DeferredResponsiveContainer>
          </div>
        </MovementCard>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <MovementCard
          title="أسباب الفشل"
          subtitle="آخر سبب مسجل للطلبات الفاشلة"
          className="xl:col-span-2"
        >
          {data.reasons.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-right">
                <thead>
                  <tr className="border-b border-border text-xs font-semibold text-muted-foreground dark:border-border dark:text-muted-foreground">
                    <th className="px-4 py-3">السبب</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3 text-center">العدد</th>
                    <th className="px-4 py-3 text-left">الإيراد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border dark:divide-border">
                  {data.reasons.map((row) => (
                    <tr
                      key={row.reason}
                      className="transition-colors hover:bg-muted/50/30"
                    >
                      <td className="max-w-[320px] truncate px-4 py-3 text-sm text-foreground dark:text-muted-foreground">
                        {row.reason}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill code={row.status} />
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-semibold text-foreground">
                        {formatNumber(row.count)}
                      </td>
                      <td className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                        {formatCurrency(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-muted-foreground">
              لا توجد أسباب مسجلة للطلبات الفاشلة
            </div>
          )}
        </MovementCard>

        <MovementCard
          title="الحركات اليدوية والتلقائية"
          subtitle="تصنيف الطلبات حسب آخر حركة"
        >
          <div className="space-y-6">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AutoBadge auto={false} />
                  <span className="text-sm font-medium text-foreground">
                    يدوي
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {formatNumber(data.modeSplit.manual)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatPercent(manualPct)}
                  </span>
                </div>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-info to-info"
                  style={{ width: `${manualPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AutoBadge auto />
                  <span className="text-sm font-medium text-foreground">
                    تلقائي
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {formatNumber(data.modeSplit.auto)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatPercent(autoPct)}
                  </span>
                </div>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-primary to-primary"
                  style={{ width: `${autoPct}%` }}
                />
              </div>
            </div>
            <p className="pt-1 text-xs text-muted-foreground">
              من إجمالي {formatNumber(summary.totalOrders)} طلب في الفترة المحددة
            </p>
          </div>
        </MovementCard>
      </div>
    </div>
  );
}
