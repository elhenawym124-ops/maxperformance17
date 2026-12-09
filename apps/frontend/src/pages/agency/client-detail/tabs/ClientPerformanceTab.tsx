import React from "react";
import { CalendarDays, FileSpreadsheet } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatDayMonth, formatNumber } from "../../dashboard/money";
import { DailyLog } from "../../dashboard/types";
import { ConfirmDelete } from "../ConfirmDelete";

interface Props {
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
  budget: number;
  days: DailyLog[];
  onDeleteDay: (date: string) => void;
  onOpenPerformance: () => void;
}

export const ClientPerformanceTab: React.FC<Props> = ({
  spend,
  sales,
  orders,
  roas,
  cpa,
  aov,
  budget,
  days,
  onDeleteDay,
  onOpenPerformance,
}) => {
  const pacing = budget > 0 ? Math.round((spend / budget) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-foreground">أداء الشهر</h2>
        <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={onOpenPerformance}>
          <FileSpreadsheet className="me-1 size-3.5" />
          تسجيل / تحديث
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "الإنفاق", value: formatNumber(spend) },
          { label: "المبيعات", value: formatNumber(sales) },
          { label: "الأوردرات", value: formatNumber(orders) },
          { label: "ROAS", value: roas ? String(roas) : "—" },
          { label: "CPA", value: cpa ? formatNumber(cpa) : "—" },
          { label: "AOV", value: aov ? formatNumber(aov) : "—" },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-card px-3 py-2">
            <p className="text-[12px] text-muted-foreground">{kpi.label}</p>
            <p className="tabular-nums text-[14px] font-bold text-foreground">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="space-y-1 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">استهلاك الميزانية</span>
          <span className="tabular-nums text-muted-foreground">
            {formatNumber(spend)} / {formatNumber(budget)}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full ${pacing > 100 ? "bg-destructive" : pacing >= 90 ? "bg-warning" : "bg-primary"}`}
            style={{ width: `${Math.min(pacing, 100)}%` }}
          />
        </div>
        {budget > 0 && (
          <p className={`text-[12px] font-semibold ${pacing > 100 ? "text-destructive" : "text-muted-foreground"}`}>
            {pacing > 100 ? `تجاوز ${pacing - 100}%` : `${pacing}% من الميزانية`}
          </p>
        )}
      </div>

      <section className="space-y-2">
        <h3 className="text-[13px] font-bold text-foreground">الأيام المسجلة ({days.length})</h3>
        {days.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
            مفيش أيام مسجلة في الشهر ده
          </p>
        ) : (
          <div className="max-h-80 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card">
            {days.map((day) => (
              <div key={day.date} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <CalendarDays className="size-3.5" />
                  <span className="tabular-nums">{formatDayMonth(day.date)}</span>
                </span>
                <span className="tabular-nums text-foreground/85">
                  {formatNumber(day.adSpend)} / {formatNumber(day.salesRevenue)} · {formatNumber(day.ordersCount)} أوردر
                </span>
                <ConfirmDelete label={`أرشفة يوم ${day.date}`} onConfirm={() => onDeleteDay(day.date)} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
