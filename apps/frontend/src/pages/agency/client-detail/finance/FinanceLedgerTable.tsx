import React from "react";
import { LedgerLine } from "./types";
import { formatNumber } from "../../dashboard/money";

interface Props {
  lines: LedgerLine[];
  currency: string;
}

const cell = "whitespace-nowrap px-3 py-2 text-[12px] tabular-nums";

/** كشف حساب العميل: فواتير (مدين) ودفعات (دائن) برصيد جاري — الأحدث فوق. */
export const FinanceLedgerTable: React.FC<Props> = ({ lines, currency }) => {
  const rows = [...lines].reverse();
  const closing = lines.length > 0 ? lines[lines.length - 1]?.balance ?? 0 : 0;

  if (lines.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
        مفيش حركات مالية على العميل في الفترة دي
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <table className="w-full min-w-[520px] border-collapse text-right">
        <thead>
          <tr className="bg-muted/40 text-[12px] text-muted-foreground">
            <th className="px-3 py-2 font-semibold">التاريخ</th>
            <th className="px-3 py-2 font-semibold">البيان</th>
            <th className="px-3 py-2 font-semibold">مدين</th>
            <th className="px-3 py-2 font-semibold">دائن</th>
            <th className="px-3 py-2 font-semibold">الرصيد</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {rows.map((line) => (
            <tr key={line.id} className="bg-card">
              <td className={`${cell} text-muted-foreground`}>{line.date}</td>
              <td className="whitespace-nowrap px-3 py-2 text-[12px] text-foreground/90">{line.label}</td>
              <td className={cell}>{line.debit > 0 ? formatNumber(line.debit) : "—"}</td>
              <td className={`${cell} ${line.credit > 0 ? "text-success" : ""}`}>
                {line.credit > 0 ? formatNumber(line.credit) : "—"}
              </td>
              <td className={`${cell} font-semibold`}>{formatNumber(line.balance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border/70 bg-muted/20">
            <td className="px-3 py-2 text-[12px] font-bold" colSpan={4}>
              مستحق على العميل
            </td>
            <td className={`${cell} font-bold ${closing > 0 ? "text-warning" : "text-success"}`}>
              {formatNumber(closing)} {currency}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
