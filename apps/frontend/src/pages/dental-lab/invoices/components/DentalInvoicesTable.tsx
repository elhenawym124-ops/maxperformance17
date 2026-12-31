import { useCallback, type Dispatch, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { CreditCard, Loader2, X as XMarkIcon } from "lucide-react";
import type { DentalInvoice } from "../../shared";
import { canPay } from "../types/dentalInvoicesTypes";
import { DentalInvoiceRow } from "./DentalInvoiceRow";

export interface DentalInvoicesTableProps {
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  rows: DentalInvoice[];
  selectedIds: Set<string>;
  onSelectionChange: Dispatch<SetStateAction<Set<string>>>;
  onRowClick: (inv: DentalInvoice) => void;
  onPaymentClick: (inv: DentalInvoice) => void;
  onCancelPaymentClick: (inv: DentalInvoice) => void;
  onVoidClick: (inv: DentalInvoice) => void;
}

export function DentalInvoicesTable({
  loading,
  error,
  onClearError,
  rows,
  selectedIds,
  onSelectionChange,
  onRowClick,
  onPaymentClick,
  onCancelPaymentClick,
  onVoidClick,
}: DentalInvoicesTableProps) {
  const { t } = useTranslation();
  const payable = rows.filter(canPay);
  const allSelected = payable.length > 0 && payable.every((inv) => selectedIds.has(inv.id));
  const toggle = useCallback(
    (id: string) =>
      onSelectionChange((before) => {
        const ids = new Set(before);
        if (!ids.delete(id)) ids.add(id);
        return ids;
      }),
    [onSelectionChange]
  );

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between bg-destructive/10 dark:bg-destructive/15 text-destructive dark:text-destructive border border-destructive dark:border-destructive rounded-lg px-4 py-2 text-sm">
          <span>{error}</span>
          <button
            onClick={onClearError}
            className="p-1 hover:bg-destructive/20 dark:hover:bg-destructive/20 rounded"
            aria-label="إغلاق التنبيه"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Invoices Table */}
      <div className="bg-white dark:bg-muted rounded-xl border dark:border-border overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground/80">
            <CreditCard className="w-10 h-10 mx-auto mb-3 text-muted-foreground dark:text-foreground" />
            <p className="text-base font-semibold text-muted-foreground">
              {t("dentalLab.invoices.noData")}
            </p>
            <p className="text-xs text-muted-foreground mt-1">جرّب تغيير فلاتر البحث أو الطبيب المحدد</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-right tabular-nums">
              <thead className="border-b dark:border-border bg-muted dark:bg-muted text-muted-foreground dark:text-muted-foreground font-bold">
                <tr>
                  <th className="p-0">
                    <label className="flex items-center justify-center min-w-11 min-h-11 cursor-pointer">
                      <input
                        type="checkbox"
                        className="rounded border-border text-primary focus:ring-primary w-4 h-4 cursor-pointer align-middle"
                        checked={allSelected}
                        disabled={!payable.length}
                        onChange={() => onSelectionChange(new Set(allSelected ? [] : payable.map((inv) => inv.id)))}
                        aria-label="تحديد كل الفواتير غير المسددة"
                      />
                    </label>
                  </th>
                  <th className="py-3 px-3.5 whitespace-nowrap">رقم الفاتورة</th>
                  <th className="py-3 px-3 whitespace-nowrap">تاريخ الفاتورة</th>
                  <th className="py-3 px-3 whitespace-nowrap">تاريخ الدخول</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">{t("dentalLab.invoices.doctorName")}</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">الحالة / المريض</th>
                  <th className="py-3 px-3 whitespace-nowrap">{t("dentalLab.invoices.total")}</th>
                  <th className="py-3 px-3 whitespace-nowrap">{t("dentalLab.invoices.paid")}</th>
                  <th className="py-3 px-3 whitespace-nowrap">{t("dentalLab.invoices.remaining")}</th>
                  <th className="py-3 px-3 whitespace-nowrap">الاستحقاق</th>
                  <th className="py-3 px-3 whitespace-nowrap">{t("dentalLab.common.status")}</th>
                  <th className="py-3 px-3.5 whitespace-nowrap text-center">
                    {t("dentalLab.common.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-border">
                {rows.map((inv) => (
                  <DentalInvoiceRow
                    key={inv.id}
                    inv={inv}
                    selected={selectedIds.has(inv.id)}
                    t={t}
                    onToggle={toggle}
                    onRowClick={onRowClick}
                    onPaymentClick={onPaymentClick}
                    onCancelPaymentClick={onCancelPaymentClick}
                    onVoidClick={onVoidClick}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default DentalInvoicesTable;
