import React, { useMemo } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import { AgencyClientWithExpenses, EXPENSE_CATEGORY_LABEL, MonthFinance } from "./types";
import {
  buildFinanceCsv,
  clientLedger,
  downloadCsv,
  expensesByCategory,
  expensesForMonth,
  financeSeries,
  financeTotals,
  monthFinance,
  monthLabel,
  monthRange,
} from "./calc";
import { FinanceMonthlyTable } from "./FinanceMonthlyTable";
import { FinanceLedgerTable } from "./FinanceLedgerTable";

interface Props {
  client: AgencyClientWithExpenses;
  selectedMonth: string;
  onAddExpense: () => void;
  onDeleteExpense: (expenseId: string) => void;
}

const MONTHS = 12;

const FinancialCell: React.FC<{
  label: string;
  value: number;
  sub?: string;
  tone?: "default" | "success" | "danger" | "warning";
  currency?: boolean;
}> = ({ label, value, sub, tone = "default", currency = true }) => {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "danger"
        ? "text-destructive"
        : tone === "warning"
          ? "text-warning"
          : "text-foreground";
  return (
    <div className="bg-card px-3 py-2.5">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-[16px] font-bold tabular-nums ${toneClass}`}>
        {formatNumber(value)}
        {currency && (
          <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{AGENCY_CURRENCY}</span>
        )}
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{sub}</p>}
    </div>
  );
};

export const ClientFinanceTab: React.FC<Props> = ({
  client,
  selectedMonth,
  onAddExpense,
  onDeleteExpense,
}) => {
  const month = useMemo<MonthFinance>(() => monthFinance(client, selectedMonth), [client, selectedMonth]);
  const series = useMemo<MonthFinance[]>(
    () => financeSeries(client, monthRange(MONTHS, selectedMonth)),
    [client, selectedMonth],
  );
  const totals = useMemo(() => financeTotals(series), [series]);
  const ledger = useMemo(
    () => clientLedger(client, monthRange(MONTHS, selectedMonth)),
    [client, selectedMonth],
  );
  const expenses = useMemo(() => expensesForMonth(client, selectedMonth), [client, selectedMonth]);
  const categories = useMemo(() => expensesByCategory(expenses), [expenses]);
  const collectRate = month.revenue > 0 ? Math.min(100, Math.round((month.collected / month.revenue) * 100)) : 0;

  const handleExport = () => {
    const csv = buildFinanceCsv(client.name, series, AGENCY_CURRENCY);
    downloadCsv(`ارباح-${client.name}-${selectedMonth}.csv`, csv);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-bold text-foreground">تقرير المصروفات والأرباح</h2>
          <p className="text-[12px] text-muted-foreground">
            {monthLabel(selectedMonth)} · آخر {MONTHS} شهر
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={handleExport}>
          تصدير CSV
        </Button>
      </div>

      {/* مؤشرات الشهر */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 lg:grid-cols-4">
        <FinancialCell label="إيراد الشهر" value={month.revenue} sub={`أتعاب ${formatNumber(month.fee)}`} />
        <FinancialCell
          label="مصروفات الشهر"
          value={month.expenses}
          sub={`${expenses.length} بند مسجل`}
          tone={month.expenses > 0 ? "danger" : "default"}
        />
        <FinancialCell
          label="صافي الربح"
          value={month.profit}
          sub={month.revenue > 0 ? `هامش ${month.margin.toFixed(0)}%` : "مفيش إيراد مسجل"}
          tone={month.profit >= 0 ? "success" : "danger"}
        />
        <FinancialCell
          label="مستحق على العميل"
          value={month.outstanding}
          sub={`محصّل ${formatNumber(month.collected)}`}
          tone={month.outstanding > 0 ? "warning" : "success"}
        />
      </div>

      {/* شريط التحصيل */}
      <div className="space-y-1.5 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-muted-foreground">
            التحصيل: <span className="font-semibold text-foreground tabular-nums">{formatNumber(month.collected)}</span>{" "}
            من <span className="font-semibold text-foreground tabular-nums">{formatNumber(month.revenue)}</span> {AGENCY_CURRENCY}
          </span>
          <span className="font-bold text-foreground tabular-nums">{collectRate}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full ${collectRate >= 100 ? "bg-success" : collectRate > 0 ? "bg-primary" : "bg-muted-foreground/40"}`}
            style={{ width: `${collectRate}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* تفصيل الإيراد */}
        <section className="space-y-2">
          <h3 className="text-[13px] font-bold text-foreground">تفصيل الإيراد</h3>
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">أتعاب نموذج التسعير</span>
              <span className="tabular-nums">{formatNumber(month.fee)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">الخدمات الشهرية المتعاقد عليها</span>
              <span className="tabular-nums">{formatNumber(month.services)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">بنود إضافية</span>
              <span className="tabular-nums">{formatNumber(month.extras)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px] font-bold">
              <span>الإجمالي</span>
              <span className="tabular-nums">
                {formatNumber(month.revenue)}
                <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{AGENCY_CURRENCY}</span>
              </span>
            </div>
          </div>
        </section>

        {/* مصروفات الشهر */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-foreground">مصروفات الشهر</h3>
            <Button size="sm" variant="outline" className="h-7 px-2 text-[12px] font-semibold" onClick={onAddExpense}>
              <Plus className="me-1 size-3.5" />
              مصروف
            </Button>
          </div>

          {expenses.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش مصروفات مسجلة على العميل في {monthLabel(selectedMonth)}
            </p>
          ) : (
            <div className="space-y-2">
              {categories.length > 1 && (
                <div className="space-y-1.5 rounded-lg border border-border/70 bg-card px-3 py-2.5">
                  {categories.map((cat) => (
                    <div key={cat.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-muted-foreground">{cat.label}</span>
                        <span className="tabular-nums text-foreground/80">{formatNumber(cat.amount)}</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary/70" style={{ width: `${cat.percent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="max-h-64 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card">
                {expenses.map((expense) => (
                  <div key={expense.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-foreground">{expense.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {EXPENSE_CATEGORY_LABEL[String(expense.category)] || expense.category}
                        {expense.date ? ` · ${expense.date}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums text-[12px] font-bold text-destructive">
                      {formatNumber(expense.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(expense.id)}
                      className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:text-destructive"
                      aria-label={`حذف ${expense.title}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* جدول الشهور */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-foreground">الشهور ({MONTHS})</h3>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            صافي الربح {formatNumber(totals.profit)} · هامش {totals.margin.toFixed(0)}%
          </span>
        </div>
        <FinanceMonthlyTable series={series} selectedMonth={selectedMonth} currency={AGENCY_CURRENCY} />
      </section>

      {/* كشف الحساب */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-foreground">كشف حساب العميل</h3>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            إجمالي الإيراد {formatNumber(totals.revenue)} · محصّل {formatNumber(totals.collected)}
          </span>
        </div>
        <FinanceLedgerTable lines={ledger} currency={AGENCY_CURRENCY} />
      </section>
    </div>
  );
};
