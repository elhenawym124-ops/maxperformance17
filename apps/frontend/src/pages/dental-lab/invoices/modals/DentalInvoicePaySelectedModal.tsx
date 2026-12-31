import { useState } from "react";
import { toast } from "sonner";
import { Banknote, Loader2, X as XMarkIcon } from "lucide-react";
import { addInvoicePayment, fmtMoney, MODAL_CONTENT_CLS, MODAL_INPUT_CLS, type DentalInvoice } from "../../shared";

interface DentalInvoicePaySelectedModalProps {
  invoices: DentalInvoice[];
  onClose: () => void;
  /** Called after each round with the invoices that were paid in it */
  onPaid: (paid: DentalInvoice[]) => void;
}

const sumRemaining = (list: DentalInvoice[]) => list.reduce((sum, inv) => sum + inv.remaining, 0);

export function DentalInvoicePaySelectedModal({ invoices, onClose, onPaid }: DentalInvoicePaySelectedModalProps) {
  const [method, setMethod] = useState("CASH");
  const [note, setNote] = useState("");
  const [current, setCurrent] = useState(0);
  const [failed, setFailed] = useState<{ number: string; reason: string }[]>([]);
  const saving = current > 0;

  const doctors = new Map<string, DentalInvoice[]>();
  invoices.forEach((inv) => {
    const name = inv.doctorName || "…";
    doctors.set(name, [...(doctors.get(name) || []), inv]);
  });

  // One at a time: each payment moves the same treasury balance
  const save = async () => {
    if (saving) return;
    const paid: DentalInvoice[] = [];
    const errors: typeof failed = [];
    setFailed([]);
    for (const [i, inv] of invoices.entries()) {
      setCurrent(i + 1);
      try {
        await addInvoicePayment(
          inv.id,
          { amount: inv.remaining, method, note: note.trim() || undefined },
          { _skipErrorToast: true }
        );
        paid.push(inv);
      } catch (e) {
        const answer = (e as { response?: { data?: { error?: string } } }).response;
        errors.push({
          number: inv.invoiceNumber || inv.id.slice(0, 8),
          reason: answer ? answer.data?.error || "فشل تسجيل السداد" : "الاتصال اتقطع، والسداد وقف عندها",
        });
        // The rest would fail the same way
        if (!answer) break;
      }
    }
    setCurrent(0);
    setFailed(errors);
    if (paid.length) toast.success(`تم سداد ${fmtMoney(sumRemaining(paid))} ج.م (عدد الفواتير: ${paid.length})`);
    onPaid(paid);
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-selected-title"
        className={`${MODAL_CONTENT_CLS} max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <Banknote className="w-5 h-5 text-success" />
            <h3 id="pay-selected-title" className="text-base sm:text-lg font-bold">
              سداد المحدد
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

        {failed.length > 0 && (
          <div role="alert" className="mb-3 max-h-32 overflow-y-auto rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <p className="font-bold">فواتير متسددتش:</p>
            {failed.map((f) => (
              <p key={f.number}>
                <span className="font-mono">{f.number}</span> - {f.reason}
              </p>
            ))}
          </div>
        )}

        <div className="divide-y divide-border border-y border-border max-h-48 overflow-y-auto">
          {[...doctors].map(([name, list]) => (
            <div key={name} className="flex items-center gap-3 py-2 text-sm">
              <span className="font-semibold">{name}</span>
              <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                عدد الفواتير: {list.length}
              </span>
              <span className="ms-auto font-bold tabular-nums whitespace-nowrap">{fmtMoney(sumRemaining(list))} ج.م</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between py-3 text-sm font-bold">
          <span>الإجمالي ({invoices.length})</span>
          <span className="tabular-nums">{fmtMoney(sumRemaining(invoices))} ج.م</span>
        </div>

        <fieldset disabled={saving} className="space-y-3.5">
          <label className="block text-xs font-semibold text-foreground">
            طريقة الدفع
            <select className={`${MODAL_INPUT_CLS} mt-1`} value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="CASH">نقدي (كاش)</option>
              <option value="BANK">تحويل بنكي</option>
              <option value="VODAFONE_CASH">فودافون كاش / محفظة</option>
              <option value="CARD">فيزا / بطاقة</option>
              <option value="OTHER">أخرى</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-foreground">
            ملاحظة
            <input
              className={`${MODAL_INPUT_CLS} mt-1`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="رقم الإيصال أو ملاحظة..."
            />
          </label>
        </fieldset>

        <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-border mt-4">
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
            disabled={saving || !invoices.length}
            className="px-5 py-2 text-sm bg-success text-white rounded-lg disabled:opacity-50 flex items-center gap-2 font-medium tabular-nums"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? `جاري السداد ${current} من ${invoices.length}` : `سداد ${fmtMoney(sumRemaining(invoices))} ج.م`}
          </button>
        </div>
      </div>
    </div>
  );
}
