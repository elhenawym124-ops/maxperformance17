import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { rejectPartnerPayoutRequest } from "./partnersApi";
import { currencyUnit, formatDate, methodLabel, money } from "./format";
import type { PartnerPendingPayoutRequest } from "./types";

export interface PartnerRequestBarProps {
  partnerId: string;
  request: PartnerPendingPayoutRequest;
  isEn: boolean;
  onPay: () => void;
  onRejected: () => void;
}

const BTN =
  "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60 sm:h-9";

export function PartnerRequestBar({
  partnerId,
  request,
  isEn,
  onPay,
  onRejected,
}: PartnerRequestBarProps) {
  const [copied, setCopied] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!request.account) return;
    try {
      await navigator.clipboard.writeText(request.account);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setCopied(true);
      toast.success(isEn ? "Account copied" : "تم نسخ الحساب");
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(isEn ? "Failed to copy" : "تعذر النسخ");
    }
  };

  const handleReject = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError(isEn ? "Enter a rejection reason" : "اكتب سبب الرفض");
      return;
    }
    setRejecting(true);
    setError("");
    try {
      await rejectPartnerPayoutRequest(partnerId, trimmed);
      toast.success(isEn ? "Request rejected" : "تم رفض طلب الصرف");
      setRejectOpen(false);
      setReason("");
      onRejected();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      const fallback = isEn ? "Failed to reject request" : "تعذر رفض الطلب";
      setError(msg || fallback);
      toast.error(msg || fallback);
    } finally {
      setRejecting(false);
    }
  };

  return (
    <div className="space-y-2.5 border-b border-border/70 bg-muted/30 px-3.5 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="inline-flex shrink-0 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">
              {isEn ? "Payout request" : "طلب صرف"}
            </span>
            <span className="font-semibold text-foreground">
              <span className="font-mono tabular-nums">{money(request.amount)}</span>{" "}
              <span className="text-[11px] font-normal text-muted-foreground">{currencyUnit(isEn)}</span>
            </span>
            <span className="text-muted-foreground">{methodLabel(request.method, isEn)}</span>
            {request.account ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <span dir="ltr" className="truncate font-mono font-semibold text-foreground">
                  {request.account}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  aria-label={isEn ? "Copy account" : "نسخ الحساب"}
                  title={isEn ? "Copy account" : "نسخ الحساب"}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </span>
            ) : null}
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatDate(request.createdAt)}
            </span>
          </div>

          {request.accountChanged ? (
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-warning">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isEn ? "Account differs from last time" : "الحساب ده مختلف عن آخر مرة"}</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPay}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
          >
            {isEn ? "Pay" : "صرف"}
          </button>
          <button
            type="button"
            onClick={() => {
              setRejectOpen((prev) => !prev);
              setError("");
            }}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-destructive/30 bg-card px-3 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 active:scale-[0.97] sm:h-9"
          >
            {isEn ? "Reject" : "رفض"}
          </button>
        </div>
      </div>

      {rejectOpen ? (
        <form onSubmit={handleReject} noValidate className="flex flex-wrap items-end gap-2 border-t border-border/70 pt-2.5">
          <label className="min-w-[200px] flex-1 text-[11px] font-medium text-muted-foreground">
            {isEn ? "Rejection reason" : "سبب الرفض"}
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError("");
              }}
              className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary sm:h-9"
            />
          </label>
          <button
            type="submit"
            disabled={rejecting}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20 active:scale-[0.97] disabled:opacity-60 sm:h-9"
          >
            {rejecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {isEn ? "Confirm reject" : "تأكيد الرفض"}
          </button>
          <button
            type="button"
            disabled={rejecting}
            onClick={() => {
              setRejectOpen(false);
              setError("");
            }}
            className={BTN}
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          {error ? (
            <p role="alert" className="w-full text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
