import React, { useMemo } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import {
  AgencyClientWithExpenses,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_KIND_LABEL,
  MonthFinance,
  expenseTreasuryLabel,
} from "./types";
import {
  adCustodyTotals,
  adMovesForMonth,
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
import { ClientWalletCard } from "./ClientWalletCard";

interface Props {
  currency?: string;
  client: AgencyClientWithExpenses;
  selectedMonth: string;
  onAddExpense: () => void;
  onDeleteExpense: (expenseId: string) => void;
  onConfirmExpense: (expenseId: string) => void;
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
          <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
        )}
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{sub}</p>}
    </div>
  );
};

const TreasuryChip: React.FC<{ status?: string }> = ({ status }) => {
  const chip = expenseTreasuryLabel(status);
  if (!chip) return null;
  const toneClass =
    chip.tone === "success"
      ? "bg-success/10 text-success"
      : chip.tone === "warning"
        ? "bg-warning/10 text-warning"
        : chip.tone === "danger"
          ? "bg-destructive/10 text-destructive"
          : "bg-muted text-muted-foreground";
  return <span className={`shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold ${toneClass}`}>{chip.label}</span>;
};

export const ClientFinanceTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  client,
  selectedMonth,
  onAddExpense,
  onDeleteExpense,
  onConfirmExpense,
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
  const adMoves = useMemo(() => adMovesForMonth(client, selectedMonth), [client, selectedMonth]);
  const custody = useMemo(() => adCustodyTotals(client), [client]);
  const hasCustody = custody.funded > 0 || custody.toppedUp > 0 || custody.refunded > 0;
  const toppedUpMonth = adMoves
    .filter((m) => m.kind === "AD_TOPUP")
    .reduce((sum, m) => sum + m.amount, 0);
  const refundedMonth = adMoves
    .filter((m) => m.kind === "AD_REFUND")
    .reduce((sum, m) => sum + m.amount, 0);
  const collectRate = month.revenue > 0 ? Math.min(100, Math.round((month.collected / month.revenue) * 100)) : 0;

  const handleExport = () => {
    const csv = buildFinanceCsv(client.name, series, currency);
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

      {/* محفظة العميل — الأرصدة من دفتر الحسابات */}
      <ClientWalletCard clientId={client.id} currency={currency} />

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

      {/* أمانة الإعلانات */}
      {hasCustody && (
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70">
          <FinancialCell
            label="أمانة العميل"
            value={custody.balance}
            sub={`ممول ${formatNumber(custody.funded)}`}
            tone={custody.balance > 0 ? "default" : "warning"}
          />
          <FinancialCell
            label="مشحون على الحسابات"
            value={custody.toppedUp}
            sub={`مصروف ${formatNumber(custody.spent)}`}
          />
          <FinancialCell
            label="متبقي عند المنصة"
            value={custody.adCredit}
            sub={custody.refunded > 0 ? `مردود ${formatNumber(custody.refunded)}` : "من غير ردود"}
            tone={custody.adCredit > 0 ? "success" : "default"}
          />
        </div>
      )}

      {/* شريط التحصيل */}
      <div className="space-y-1.5 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-muted-foreground">
            التحصيل: <span className="font-semibold text-foreground tabular-nums">{formatNumber(month.collected)}</span>{" "}
            من <span className="font-semibold text-foreground tabular-nums">{formatNumber(month.revenue)}</span> {currency}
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
                <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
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
              حركة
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
                      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="truncate">
                          {EXPENSE_CATEGORY_LABEL[String(expense.category)] || expense.category}
                          {expense.date ? ` · ${expense.date}` : ""}
                        </span>
                        <TreasuryChip status={expense.treasuryStatus} />
                        {expense.treasuryStatus === "PENDING_CONFIRM" && (
                          <button
                            type="button"
                            onClick={() => onConfirmExpense(expense.id)}
                            className="shrink-0 rounded-full border border-border/70 px-1.5 py-px text-[10px] font-bold text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
                          >
                            تأكيد
                          </button>
                        )}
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

      {/* شحن ورد أمانة الإعلانات */}
      {adMoves.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-foreground">شحن ورد أمانة الإعلانات</h3>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              شحن {formatNumber(toppedUpMonth)} · رد {formatNumber(refundedMonth)}
            </span>
          </div>
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            {adMoves.map((move) => (
              <div key={move.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold text-foreground">
                    {move.title || EXPENSE_KIND_LABEL[String(move.kind)] || "حركة أمانة"}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="truncate">
                      {EXPENSE_KIND_LABEL[String(move.kind)] || ""}
                      {move.date ? ` · ${move.date}` : ""}
                    </span>
                    <TreasuryChip status={move.treasuryStatus} />
                    {move.treasuryStatus === "PENDING_CONFIRM" && (
                      <button
                        type="button"
                        onClick={() => onConfirmExpense(move.id)}
                        className="shrink-0 rounded-full border border-border/70 px-1.5 py-px text-[10px] font-bold text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
                      >
                        تأكيد
                      </button>
                    )}
                  </p>
                </div>
                <span
                  className={`shrink-0 tabular-nums text-[12px] font-bold ${
                    move.kind === "AD_REFUND" ? "text-warning" : "text-foreground"
                  }`}
                >
                  {formatNumber(move.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteExpense(move.id)}
                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:text-destructive"
                  aria-label={`حذف ${move.title || "الحركة"}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* جدول الشهور */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-foreground">الشهور ({MONTHS})</h3>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            صافي الربح {formatNumber(totals.profit)} · هامش {totals.margin.toFixed(0)}%
          </span>
        </div>
        <FinanceMonthlyTable series={series} selectedMonth={selectedMonth} currency={currency} />
      </section>

      {/* كشف الحساب */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-foreground">كشف حساب العميل</h3>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            إجمالي الإيراد {formatNumber(totals.revenue)} · محصّل {formatNumber(totals.collected)}
          </span>
        </div>
        <FinanceLedgerTable lines={ledger} currency={currency} />
      </section>
    </div>
  );
};
