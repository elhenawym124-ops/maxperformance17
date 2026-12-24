import { CreditCard } from "lucide-react";
import { type DentalLabCase, fmtMoney } from "../../shared";

interface InspectorFinancialOverviewProps {
  caseData: DentalLabCase;
}

export function InspectorFinancialOverview({
  caseData,
}: InspectorFinancialOverviewProps) {
  const total = Number(caseData.total) || 0;
  const paid = Number(caseData.paid) || 0;
  const remaining = Number(caseData.remaining) || 0;
  const isPaidFull = total > 0 && remaining <= 0;
  const isPartial = paid > 0 && remaining > 0;

  return (
    <div className="p-3 bg-white dark:bg-muted border border-border dark:border-border rounded-xl space-y-2">
      <div className="flex items-center justify-between border-b border-border dark:border-border pb-1.5">
        <span className="font-bold text-foreground dark:text-muted-foreground flex items-center gap-1.5">
          <CreditCard className="w-3.5 h-3.5 text-success" />
          <span>الحساب والمستحقات</span>
        </span>
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            isPaidFull
              ? "bg-success/10 text-success dark:bg-success/15 dark:text-success"
              : isPartial
              ? "bg-warning/15 text-warning-foreground dark:bg-warning/15 dark:text-warning"
              : "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive"
          }`}
        >
          {isPaidFull
            ? "مسدد بالكامل"
            : isPartial
            ? "مسدد جزئياً"
            : "غير مسدد"}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center pt-1">
        <div className="p-2 bg-muted dark:bg-muted rounded-lg">
          <span className="text-muted-foreground block text-[10px]">الإجمالي</span>
          <span className="font-bold font-mono tabular-nums text-foreground dark:text-muted-foreground text-xs">
            {fmtMoney(total)}
          </span>
        </div>

        <div className="p-2 bg-success/10 dark:bg-success/20 rounded-lg">
          <span className="text-success dark:text-success block text-[10px]">المدفوع</span>
          <span className="font-bold font-mono tabular-nums text-success dark:text-success text-xs">
            {fmtMoney(paid)}
          </span>
        </div>

        <div className="p-2 bg-destructive/10 dark:bg-destructive/20 rounded-lg">
          <span className="text-destructive dark:text-destructive block text-[10px]">المتبقي</span>
          <span className="font-bold font-mono tabular-nums text-destructive dark:text-destructive text-xs">
            {fmtMoney(remaining)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default InspectorFinancialOverview;
