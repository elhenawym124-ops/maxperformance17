import { useCallback, useEffect, useState } from "react";
import { AlertOctagon, Banknote, Clock, Hourglass } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from "recharts";
import DeferredResponsiveContainer from "../../../../../components/ui/DeferredResponsiveContainer";
import {
  AutoBadge,
  CHART_PALETTE,
  CHART_TOOLTIP_STYLE,
  EmptyState,
  ErrorState,
  KpiCard,
  LoadingState,
  MovementCard,
  StatusPill,
  fetchMovement,
  formatCurrency,
  formatDateTime,
  formatDuration,
  formatNumber,
  type MovementFilterProps,
  TruncatedNotice,
} from "../orderMovementShared";

interface AgingBucket {
  key: string;
  label: string;
  count: number;
  revenue: number;
}

interface AgingOrder {
  orderId: string;
  orderNumber: string;
  status: string;
  ageHours: number;
  total: number;
  customerName: string | null;
  governorate: string | null;
  lastTransitionAt: string | null;
  lastTransitionBy: string | null;
  lastTransitionAuto: boolean;
  updatedAt: string | null;
}

interface AgingData {
  truncated?: boolean;
  summary: {
    totalAged: number;
    oldestHours: number;
    totalRevenue: number;
    stuckOver7d: number;
  };
  buckets: AgingBucket[];
  orders: AgingOrder[];
}

export default function AgingTab({ startDate, endDate, mode }: MovementFilterProps) {
  const [data, setData] = useState<AgingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchMovement<AgingData>("aging", {
        startDate,
        endDate,
        mode,
        minAgeHours: 24,
      });
      setData(payload);
    } catch {
      setError("تعذر تحميل تحليل الطلبات المعلقة");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data || data.summary.totalAged === 0) return <EmptyState />;

  const { summary } = data;

  return (
    <div className="space-y-6">
      <TruncatedNotice truncated={data?.truncated} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="إجمالي المعلّق"
          value={formatNumber(summary.totalAged)}
          icon={Hourglass}
        />
        <KpiCard
          label="الأقدم"
          value={formatDuration(summary.oldestHours)}
          icon={Clock}
          gradient="from-warning to-warning"
        />
        <KpiCard
          label="قيمة الفلوس المحبوسة"
          value={formatCurrency(summary.totalRevenue)}
          icon={Banknote}
          gradient="from-destructive to-destructive"
        />
        <KpiCard
          label="أكثر من أسبوع"
          value={formatNumber(summary.stuckOver7d)}
          icon={AlertOctagon}
          gradient="from-info to-primary"
          hint="طلبات معلقة منذ أكثر من 7 أيام"
        />
      </div>

      <MovementCard
        title="التوزيع حسب العمر"
        subtitle="عدد الطلبات المعلقة في كل فترة زمنية"
      >
        <div className="h-[280px]">
          <DeferredResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={data.buckets}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.12} />
              <XAxis dataKey="label" stroke="var(--color-muted-foreground)" fontSize={12} interval={0} />
              <YAxis stroke="var(--color-muted-foreground)" fontSize={12} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: "rgba(99,102,241,0.06)" }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const item = payload[0];
                  if (!item) return null;
                  const bucket = item.payload as AgingBucket | undefined;
                  if (!bucket) return null;
                  return (
                    <div
                      style={CHART_TOOLTIP_STYLE}
                      className="rounded-xl px-3 py-2"
                    >
                      <div className="text-sm font-semibold text-foreground">
                        {bucket.label}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatNumber(bucket.count)} طلب
                      </div>
                      <div className="text-xs text-muted-foreground">
                        إيراد {formatCurrency(bucket.revenue)}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                {data.buckets.map((bucket, index) => (
                  <Cell
                    key={bucket.key}
                    fill={CHART_PALETTE[index % CHART_PALETTE.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </DeferredResponsiveContainer>
        </div>
        <div className="mt-4 space-y-2">
          {data.buckets.map((bucket, index) => (
            <div
              key={bucket.key}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: CHART_PALETTE[index % CHART_PALETTE.length],
                  }}
                />
                <span className="truncate text-foreground">
                  {bucket.label}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {formatNumber(bucket.count)}
                </span>
                <span className="w-20 text-left">
                  {formatCurrency(bucket.revenue)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </MovementCard>

      <MovementCard
        title="قائمة الطلبات المعلقة"
        subtitle="أقدم الطلبات المعلقة أولاً"
      >
        {data.orders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-border text-xs font-semibold text-muted-foreground dark:border-border dark:text-muted-foreground">
                  <th className="px-4 py-3">رقم الطلب</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">العمر</th>
                  <th className="px-4 py-3 text-left">الإجمالي</th>
                  <th className="px-4 py-3">العميل</th>
                  <th className="px-4 py-3">المحافظة</th>
                  <th className="px-4 py-3">آخر حركة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border dark:divide-border">
                {data.orders.map((order) => (
                  <tr
                    key={order.orderId}
                    className="transition-colors hover:bg-muted/50/30"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                      {order.orderNumber}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill code={order.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-foreground">
                      {formatDuration(order.ageHours)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-left text-sm font-semibold text-foreground">
                      {formatCurrency(order.total)}
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-sm text-foreground">
                      {order.customerName || "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                      {order.governorate || "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(order.lastTransitionAt)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground/80">
                            {order.lastTransitionBy || "-"}
                          </span>
                          <AutoBadge auto={order.lastTransitionAuto} />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-muted-foreground">
            لا توجد طلبات معلقة في هذه الفترة
          </div>
        )}
      </MovementCard>
    </div>
  );
}
