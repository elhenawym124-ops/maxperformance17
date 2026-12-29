import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import DeferredResponsiveContainer from "../../components/ui/DeferredResponsiveContainer";
import { formatCount, formatMoney, formatShort } from "./format";
import type { DashboardTimelinePoint } from "./types";

type Props = {
  points: DashboardTimelinePoint[];
  unit?: "hour" | "day" | "month";
  currency?: string | null;
  /** False when the server left the sales figures out for this user. */
  showSales: boolean;
};

const pointLabel = (key: string, unit: Props["unit"], locale: string): string => {
  if (unit === "hour") return `${key}:00`;
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return unit === "month"
    ? date.toLocaleDateString(locale, { month: "short" })
    : date.toLocaleDateString(locale, { day: "numeric", month: "short" });
};

export default function SalesChart({ points, unit, currency, showSales }: Props) {
  const { t: translate, i18n } = useTranslation();
  const t = translate as (key: string) => string;
  const [selected, setSelected] = useState<"sales" | "orders">("sales");
  const metric = showSales ? selected : "orders";
  const title = t(showSales ? "companyDashboard.overview.chartTitle" : "companyDashboard.rangeStats.orders");
  const locale = i18n.language?.startsWith("ar") ? "ar-EG-u-nu-latn" : "en-US";
  const format = (value: number) => (metric === "sales" ? formatMoney(value, currency) : formatCount(value));

  const data = points.map((point) => ({
    label: pointLabel(point.key, unit, locale),
    current: metric === "sales" ? point.sales : point.orders,
    previous: metric === "sales" ? point.previousSales : point.previousOrders,
  }));
  const hasOrders = points.some((point) => (point.orders ?? 0) > 0);
  const hasPrevious = data.some((point) => (point.previous ?? 0) > 0);

  return (
    <section className="flex min-w-0 flex-col p-4 sm:p-5" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {showSales && (
          <div className="flex items-center gap-1 rounded-lg bg-muted/50 p-0.5">
            {(["sales", "orders"] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelected(id)}
                aria-pressed={metric === id}
                className="h-7 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors active:scale-[0.97] aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-2xs"
              >
                {t(id === "sales" ? "companyDashboard.overview.sales" : "companyDashboard.rangeStats.orders")}
              </button>
            ))}
          </div>
        )}
      </div>

      {!hasOrders && !hasPrevious ? (
        <div className="flex h-56 items-center justify-center text-sm text-muted-foreground">
          {t("companyDashboard.overview.noOrders")}
        </div>
      ) : (
        <>
          <div className="h-56 sm:h-64" dir="ltr">
            <DeferredResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeOpacity={0.6} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} />
                <YAxis width={44} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={formatShort} tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} />
                <Tooltip
                  cursor={{ stroke: "var(--color-border)" }}
                  contentStyle={{ borderRadius: 8, border: "1px solid var(--color-border)", background: "var(--color-card)", color: "var(--color-card-foreground)", fontSize: 12, direction: "inherit" }}
                  formatter={(value, name) => [format(Number(value)), name]}
                />
                {hasPrevious && (
                  <Line type="monotone" dataKey="previous" name={t("companyDashboard.overview.previousPeriod")} stroke="var(--color-muted-foreground)" strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
                )}
                <Area type="monotone" dataKey="current" name={t("companyDashboard.overview.thisPeriod")} stroke="var(--color-primary)" fill="var(--color-primary)" fillOpacity={0.1} strokeWidth={2} dot={data.length === 1} activeDot={{ r: 4 }} isAnimationActive={false} />
              </ComposedChart>
            </DeferredResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center gap-4 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-primary" />{t("companyDashboard.overview.thisPeriod")}</span>
            {hasPrevious && (
              <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-muted-foreground" />{t("companyDashboard.overview.previousPeriod")}</span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
