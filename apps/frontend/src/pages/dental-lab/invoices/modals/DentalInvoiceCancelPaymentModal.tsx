import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Undo2, X as XMarkIcon } from "lucide-react";
import type { InvoicePaymentModalProps } from "../types/dentalInvoicesTypes";
import { cancelInvoicePayments, fmtDateTime, fmtMoney, MODAL_CONTENT_CLS } from "../../shared";

const METHODS: Record<string, string> = {
  CASH: "نقدي",
  BANK: "تحويل بنكي",
  VODAFONE_CASH: "فودافون كاش / محفظة",
  CARD: "فيزا / بطاقة",
  OTHER: "أخرى",
};

export function DentalInvoiceCancelPaymentModal({ invoice, onClose, onSaved }: InvoicePaymentModalProps) {
  const payments = invoice.payments || [];
  const [chosen, setChosen] = useState(() => payments.map((p) => p.id));
  const [saving, setSaving] = useState(false);
  const all = chosen.length === payments.length;
  const amount = all
    ? invoice.paid
    : payments.filter((p) => chosen.includes(p.id)).reduce((sum, p) => sum + p.amount, 0);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await cancelInvoicePayments(invoice.id, chosen);
      toast.success(`تم إلغاء سداد ${fmtMoney(amount)} ج.م`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "فشل إلغاء السداد");
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-payment-title"
        className={`${MODAL_CONTENT_CLS} max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <Undo2 className="w-5 h-5 text-destructive" />
            <h3 id="cancel-payment-title" className="text-base sm:text-lg font-bold">
              إلغاء السداد
            </h3>
          </div>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            className="p-1 hover:bg-muted rounded-lg"
            aria-label="إغلاق"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="text-sm font-semibold text-foreground mb-3">
          {[invoice.doctorName, invoice.case?.patientName].filter(Boolean).join(" / ")}
          <span className="block text-xs font-normal text-muted-foreground font-mono tabular-nums">
            {invoice.invoiceNumber}
          </span>
        </div>

        <div className="divide-y divide-border border-y border-border max-h-64 overflow-y-auto">
          {payments.map((p) => (
            <label key={p.id} className="flex items-center gap-3 py-2.5 text-sm">
              {payments.length > 1 && (
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-destructive"
                  checked={chosen.includes(p.id)}
                  onChange={() =>
                    setChosen((ids) => (ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id]))
                  }
                />
              )}
              <span className="font-bold tabular-nums whitespace-nowrap">{fmtMoney(p.amount)} ج.م</span>
              <span className="text-xs text-muted-foreground ms-auto text-end">
                {METHODS[p.method || "CASH"] || p.method} • {fmtDateTime(p.createdAt)}
                {p.note && <span className="block">{p.note}</span>}
              </span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between py-3 text-sm">
          <span className="text-muted-foreground">المتبقي بعد الإلغاء</span>
          <span className="font-bold text-destructive tabular-nums">
            {fmtMoney(Math.max(0, invoice.total - invoice.paid + amount))} ج.م
          </span>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm text-foreground border border-border rounded-lg hover:bg-muted disabled:opacity-50"
          >
            رجوع
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || amount <= 0}
            className="px-5 py-2 text-sm bg-destructive text-destructive-foreground rounded-lg disabled:opacity-50 flex items-center gap-2 font-medium"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {`إلغاء سداد ${fmtMoney(amount)} ج.م`}
          </button>
        </div>
      </div>
    </div>
  );
}
