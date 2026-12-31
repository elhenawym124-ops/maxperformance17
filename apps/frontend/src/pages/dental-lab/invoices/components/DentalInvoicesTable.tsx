import { useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { CreditCard, Loader2, X as XMarkIcon } from "lucide-react";
import type { DentalInvoice } from "../../shared";
import { canPay } from "../types/dentalInvoicesTypes";
import { DentalInvoiceRow } from "./DentalInvoiceRow";
import { RowsChunk } from "./RowsChunk";

const ROWS_PER_CHUNK = 25;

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

/** The rows that set the column widths, wherever they are in the list. */
const widestRows = (rows: DentalInvoice[]): DentalInvoice[] => {
  if (rows.length <= ROWS_PER_CHUNK) return [];
  const widest = (size: (inv: DentalInvoice) => number) => rows.reduce((a, b) => (size(b) > size(a) ? b : a));
  return [
    ...new Set([
      widest((inv) => inv.doctorName?.length ?? 0),
      widest((inv) => (inv.patientName || inv.case?.patientName || "").length),
      widest((inv) => inv.total),
      widest((inv) => Number(inv.paid > 0 && inv.remaining > 0)),
      widest((inv) => inv.notes?.length ?? 0),
    ]),
  ];
};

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
  const widest = useMemo(() => widestRows(rows), [rows]);
  const drawRow = (inv: DentalInvoice) => (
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
              {widest.length > 0 && (
                // Keeps the columns still while scrolling: these rows take width but no height
                <tbody
                  aria-hidden
                  className="invisible [&_*]:h-0! [&_*]:min-h-0! [&_*]:py-0! [&_*]:leading-0! [&_*]:border-y-0!"
                >
                  {widest.map(drawRow)}
                </tbody>
              )}
              {Array.from({ length: Math.ceil(rows.length / ROWS_PER_CHUNK) }, (_, i) => {
                const chunk = rows.slice(i * ROWS_PER_CHUNK, (i + 1) * ROWS_PER_CHUNK);
                return (
                  <RowsChunk key={i} count={chunk.length} startsDrawn={i === 0}>
                    {() => chunk.map(drawRow)}
                  </RowsChunk>
                );
              })}
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default DentalInvoicesTable;
