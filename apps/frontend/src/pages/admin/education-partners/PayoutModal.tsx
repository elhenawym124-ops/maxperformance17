import { useEffect, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { createPayout } from "./partnersApi";
import { currencyUnit, methodLabel, money } from "./format";
import type { PayoutMethod } from "./types";

export interface PayoutModalProps {
  open: boolean;
  partnerId: string;
  partnerName: string;
  dueAmount: number;
  isEn: boolean;
  defaultMethod?: PayoutMethod;
  account?: string | null;
  onClose: () => void;
  onPaid: () => void;
}

const METHODS: PayoutMethod[] = ["CASH", "TRANSFER", "INSTAPAY", "WALLET", "OTHER"];

const INPUT_CLASS =
  "mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";

export function PayoutModal({
  open,
  partnerId,
  partnerName,
  dueAmount,
  isEn,
  defaultMethod,
  account,
  onClose,
  onPaid,
}: PayoutModalProps) {
  const [method, setMethod] = useState<PayoutMethod>(defaultMethod ?? "CASH");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setMethod(defaultMethod ?? "CASH");
    setReference("");
    setNotes("");
    setError("");
  }, [open, defaultMethod]);

  if (!open) return null;

  const unit = currencyUnit(isEn);
  const formattedDue = money(dueAmount);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createPayout(partnerId, {
        method,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(isEn ? "Payout recorded" : "تم صرف المستحق بنجاح");
      onPaid();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      const fallback = isEn ? "Failed to record payout" : "تعذر تنفيذ الصرف";
      setError(msg || fallback);
      toast.error(msg || fallback);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs sm:p-4"
      dir={isEn ? "ltr" : "rtl"}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="payout-modal-title"
        className="w-full max-w-md space-y-3 rounded-xl border border-border/70 bg-card p-4"
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
          <h2 id="payout-modal-title" className="truncate text-sm font-semibold text-foreground">
            {isEn ? "Pay due" : "صرف المستحق"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            title={isEn ? "Close" : "إغلاق"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-2 border-b border-border/70 pb-3">
          <span className="truncate text-xs text-muted-foreground">{partnerName}</span>
          <span className="shrink-0 text-base font-bold text-warning">
            <span className="font-mono tabular-nums">{formattedDue}</span>{" "}
            <span className="text-xs font-medium text-muted-foreground">{unit}</span>
          </span>
        </div>

        {account ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2 text-xs">
            <span className="shrink-0 text-muted-foreground">{isEn ? "Account" : "الحساب"}</span>
            <span dir="ltr" className="min-w-0 truncate font-mono font-semibold text-foreground">
              {account}
            </span>
          </div>
        ) : null}

        <label className="block text-[11px] font-medium text-muted-foreground">
          {isEn ? "Payment method" : "طريقة الصرف"}
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PayoutMethod)}
            className={INPUT_CLASS}
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {methodLabel(m, isEn)}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] font-medium text-muted-foreground">
          {isEn ? "Reference" : "المرجع"}
          <input
            type="text"
            dir="ltr"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
        </label>

        <label className="block text-[11px] font-medium text-muted-foreground">
          {isEn ? "Notes" : "ملاحظات"}
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </label>

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-lg border border-border/70 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] sm:h-9"
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="submit"
            disabled={saving || dueAmount <= 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60 sm:h-9"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>
              {isEn ? "Pay " : "صرف "}
              <span className="font-mono tabular-nums">{formattedDue}</span> {unit}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
