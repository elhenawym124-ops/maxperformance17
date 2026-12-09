import React from "react";
import { MonthFinance } from "./types";
import { monthLabel } from "./calc";
import { formatNumber } from "../../dashboard/money";

interface Props {
  series: MonthFinance[];
  selectedMonth: string;
  currency: string;
}

const cell = "whitespace-nowrap px-3 py-2 text-[12px] tabular-nums";

/** جدول الشهور — تصاعدي، آخر شهر تحت، والشهر المفتوح مميز. */
export const FinanceMonthlyTable: React.FC<Props> = ({ series, selectedMonth, currency }) => {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <table className="w-full min-w-[620px] border-collapse text-right">
        <thead>
          <tr className="bg-muted/40 text-[12px] text-muted-foreground">
            <th className="px-3 py-2 font-semibold">الشهر</th>
            <th className="px-3 py-2 font-semibold">الإيراد</th>
            <th className="px-3 py-2 font-semibold">المصروفات</th>
            <th className="px-3 py-2 font-semibold">صافي الربح</th>
            <th className="px-3 py-2 font-semibold">الهامش</th>
            <th className="px-3 py-2 font-semibold">المحصّل</th>
            <th className="px-3 py-2 font-semibold">المتبقي</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {series.map((row) => {
            const isActive = row.month === selectedMonth;
            return (
              <tr key={row.month} className={isActive ? "bg-primary/5" : "bg-card"}>
                <td className={`${cell} font-semibold ${isActive ? "text-primary" : "text-foreground"}`}>
                  {monthLabel(row.month)}
                </td>
                <td className={cell}>{formatNumber(row.revenue)}</td>
                <td className={`${cell} ${row.expenses > 0 ? "text-destructive" : "text-muted-foreground"}`}>
                  {formatNumber(row.expenses)}
                </td>
                <td className={`${cell} font-bold ${row.profit >= 0 ? "text-success" : "text-destructive"}`}>
                  {formatNumber(row.profit)}
                </td>
                <td className={cell}>{row.revenue > 0 ? `${row.margin.toFixed(0)}%` : "—"}</td>
                <td className={cell}>{formatNumber(row.collected)}</td>
                <td className={`${cell} ${row.outstanding > 0 ? "text-warning" : "text-muted-foreground"}`}>
                  {formatNumber(row.outstanding)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-border/70 px-3 py-1.5 text-[11px] text-muted-foreground">
        الأرقام بالـ {currency} — نفس مصدر الفواتير والدفعات
      </p>
    </div>
  );
};
