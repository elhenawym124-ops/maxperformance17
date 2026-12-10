import React from "react";
import { formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import { MonthFinance } from "../finance/types";

interface Props {
  currency?: string;
  finance: MonthFinance;
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
  onGoToFinance: () => void;
}

const Kpi: React.FC<{ label: string; value: string; sub?: string; tone?: string }> = ({
  label,
  value,
  sub,
  tone = "text-foreground",
}) => (
  <div className="bg-card px-3 py-2.5">
    <p className="text-[12px] text-muted-foreground">{label}</p>
    <p className={`mt-0.5 text-[16px] font-bold tabular-nums ${tone}`}>{value}</p>
    {sub && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{sub}</p>}
  </div>
);

export const ClientOverviewTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  finance,
  spend,
  sales,
  orders,
  roas,
  cpa,
  aov,
  onGoToFinance,
}) => {
  const collectRate = finance.revenue > 0 ? Math.min(100, Math.round((finance.collected / finance.revenue) * 100)) : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 lg:grid-cols-4">
        <Kpi
          label="إيراد الشهر"
          value={`${formatNumber(finance.revenue)} ${currency}`}
          sub={`أتعاب ${formatNumber(finance.fee)}`}
        />
        <Kpi
          label="مصروفات الشهر"
          value={`${formatNumber(finance.expenses)} ${currency}`}
          tone={finance.expenses > 0 ? "text-destructive" : "text-foreground"}
        />
        <Kpi
          label="صافي الربح"
          value={`${formatNumber(finance.profit)} ${currency}`}
          sub={finance.revenue > 0 ? `هامش ${finance.margin.toFixed(0)}%` : "—"}
          tone={finance.profit >= 0 ? "text-success" : "text-destructive"}
        />
        <Kpi
          label="مستحق على العميل"
          value={`${formatNumber(finance.outstanding)} ${currency}`}
          sub={`محصّل ${formatNumber(finance.collected)}`}
          tone={finance.outstanding > 0 ? "text-warning" : "text-success"}
        />
      </div>

      <div className="rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-muted-foreground">نسبة التحصيل</span>
          <button type="button" onClick={onGoToFinance} className="text-[12px] font-semibold text-primary hover:underline">
            التقرير الكامل ←
          </button>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${collectRate >= 100 ? "bg-success" : "bg-primary"}`}
              style={{ width: `${collectRate}%` }}
            />
          </div>
          <span className="text-[12px] font-bold tabular-nums text-foreground">{collectRate}%</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="الإنفاق" value={formatNumber(spend)} />
        <Kpi label="المبيعات" value={formatNumber(sales)} />
        <Kpi label="الأوردرات" value={formatNumber(orders)} />
        <Kpi label="ROAS" value={roas ? String(roas) : "—"} />
        <Kpi label="CPA" value={cpa ? formatNumber(cpa) : "—"} />
        <Kpi label="AOV" value={aov ? formatNumber(aov) : "—"} />
      </div>
    </div>
  );
};
