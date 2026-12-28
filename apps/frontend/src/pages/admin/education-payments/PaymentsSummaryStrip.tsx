import React from "react";
import { money } from "./shared";
import { PAYMENT_METHOD_LABELS } from "./types";
import type { PaymentsSummary } from "./types";

type TargetTab = "ledger" | "dues";

export interface PaymentsSummaryStripProps {
  isEn: boolean;
  summary: PaymentsSummary | null;
  loading: boolean;
  range: { from: string; to: string };
  onSelect: (tab: TargetTab) => void;
}

interface Cell {
  key: string;
  label: string;
  amount: number;
  note: string;
  tab: TargetTab;
  danger?: boolean;
}

/** One surface: four figures, then the period total and the split by payment method. */
export const PaymentsSummaryStrip: React.FC<PaymentsSummaryStripProps> = ({ isEn, summary, loading, range, onSelect }) => {
  const currency = isEn ? "EGP" : "ج.م";
  const count = (n: number | undefined, en: string, ar: string) => `${n || 0} ${isEn ? en : ar}`;
  const cells: Cell[] = [
    {
      key: "today",
      label: isEn ? "Collected today" : "محصّل اليوم",
      amount: summary?.today.amount || 0,
      note: count(summary?.today.count, "payments", "دفعة"),
      tab: "ledger",
    },
    {
      key: "month",
      label: isEn ? "Collected this month" : "محصّل الشهر ده",
      amount: summary?.month.amount || 0,
      note: count(summary?.month.count, "payments", "دفعة"),
      tab: "ledger",
    },
    {
      key: "outstanding",
      label: isEn ? "Not collected yet" : "مستحق لسه ما اتحصّلش",
      amount: summary?.outstanding.amount || 0,
      note: count(summary?.outstanding.count, "subscriptions", "اشتراك"),
      tab: "dues",
    },
    {
      key: "overdue",
      label: isEn ? "Overdue installments" : "أقساط متأخرة",
      amount: summary?.overdueInstallments.amount || 0,
      note: count(summary?.overdueInstallments.count, "installments", "قسط"),
      tab: "dues",
      danger: Boolean(summary?.overdueInstallments.count),
    },
  ];
  const methods = Object.entries(summary?.byMethod || {}).filter(([, v]) => v.count > 0);

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="grid grid-cols-2 sm:grid-cols-4 [&>*]:border-border/70 [&>*+*]:border-s max-sm:[&>*:nth-child(3)]:border-s-0 max-sm:[&>*:nth-child(n+3)]:border-t">
        {cells.map((cell) => (
          <button
            key={cell.key}
            type="button"
            onClick={() => onSelect(cell.tab)}
            className="min-w-0 px-4 py-3 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          >
            <span className="block truncate text-xs font-medium text-muted-foreground">{cell.label}</span>
            {loading && !summary ? (
              <span className="mt-2 block h-6 w-24 animate-pulse rounded bg-muted" aria-hidden="true" />
            ) : (
              <span className="mt-1 flex items-baseline gap-1">
                <span
                  className={`font-mono text-xl font-bold tabular-nums sm:text-2xl ${cell.danger ? "text-destructive" : "text-foreground"}`}
                >
                  {money(cell.amount)}
                </span>
                <span className="text-xs text-muted-foreground">{currency}</span>
              </span>
            )}
            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{cell.note}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-baseline gap-1">
          <span>{isEn ? "Period" : "الفترة"}</span>
          <span className="font-mono tabular-nums" dir="ltr">
            {range.from} - {range.to}
          </span>
          <span className="font-mono font-semibold tabular-nums text-foreground">{money(summary?.range.amount)}</span>
          <span>{currency}</span>
        </span>
        {methods.map(([method, value]) => (
          <span key={method} className="inline-flex items-baseline gap-1">
            <span className="text-foreground">
              {isEn ? PAYMENT_METHOD_LABELS[method]?.en || method : PAYMENT_METHOD_LABELS[method]?.ar || method}
            </span>
            <span className="font-mono tabular-nums text-foreground">{money(value.amount)}</span>
            <span className="font-mono tabular-nums">({value.count})</span>
          </span>
        ))}
      </div>
    </section>
  );
};
