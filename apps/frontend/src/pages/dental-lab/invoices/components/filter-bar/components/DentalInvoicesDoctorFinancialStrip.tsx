import React from "react";
import { fmtMoney } from "../../../../shared";
import type { ActiveDoctorStats } from "../types";

export interface DentalInvoicesDoctorFinancialStripProps {
  stats: ActiveDoctorStats;
}

export const DentalInvoicesDoctorFinancialStrip: React.FC<DentalInvoicesDoctorFinancialStripProps> = ({
  stats,
}) => {
  return (
    <div className="pt-2 border-t dark:border-border grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
      <div className="p-2.5 bg-muted dark:bg-muted rounded-lg">
        <span className="text-muted-foreground block text-[11px]">إجمالي الفواتير</span>
        <p className="text-sm sm:text-base font-bold text-foreground mt-0.5 font-mono">
          {fmtMoney(stats.totalBilled)} ج.م{" "}
          <span className="text-[10px] text-muted-foreground font-normal">
            ({stats.invoicesCount} فاتورة)
          </span>
        </p>
      </div>

      <div className="p-2.5 bg-success/10 dark:bg-success/20 rounded-lg">
        <span className="text-success dark:text-success block text-[11px]">إجمالي المسدد</span>
        <p className="text-sm sm:text-base font-bold text-success dark:text-success mt-0.5 font-mono">
          {fmtMoney(stats.totalPaid)} ج.م
        </p>
      </div>

      <div className="p-2.5 bg-destructive/10 dark:bg-destructive/20 rounded-lg">
        <span className="text-destructive dark:text-destructive block text-[11px]">المديونية الحالية المتبقية</span>
        <p className="text-sm sm:text-base font-bold text-destructive mt-0.5 font-mono">
          {fmtMoney(stats.outstanding)} ج.م
        </p>
      </div>

      <div className="p-2.5 bg-warning/10 dark:bg-warning/20 rounded-lg">
        <span className="text-warning-foreground dark:text-warning block text-[11px]">حالات غير مفوترة</span>
        <p className="text-sm sm:text-base font-bold text-warning-foreground dark:text-warning mt-0.5 font-mono">
          {stats.uninvoicedCases} حالة ({fmtMoney(stats.uninvoicedAmount)} ج.م)
        </p>
      </div>
    </div>
  );
};
