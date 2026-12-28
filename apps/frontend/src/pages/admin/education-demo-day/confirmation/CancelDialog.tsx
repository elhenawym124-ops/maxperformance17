import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import type { QueueItem } from "./types";
import { cancelReasonOptions, errorMessage } from "./format";

interface CancelDialogProps {
  lead: QueueItem | null;
  open: boolean;
  isEn: boolean;
  requireReason: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string | null) => Promise<void>;
}

export function CancelDialog({
  lead,
  open,
  isEn,
  requireReason,
  busy,
  onClose,
  onSubmit,
}: CancelDialogProps) {
  const options = cancelReasonOptions(isEn);
  const [selectedKey, setSelectedKey] = useState("");
  const [otherText, setOtherText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedKey("");
    setOtherText("");
    setError(null);
  }, [open, lead?.kind, lead?.id]);

  const buildReason = (): string | null => {
    const selected = options.find((option) => option.key === selectedKey);
    if (!selected) return null;
    if (selectedKey === "other") return otherText.trim() || null;
    return selected.label;
  };

  const handleSubmit = async () => {
    if (busy || submitting) return;
    const reason = buildReason();
    if (requireReason && !reason) {
      setError(
        selectedKey === "other"
          ? isEn
            ? "Write the cancel reason"
            : "اكتب سبب الإلغاء"
          : isEn
            ? "Cancel reason is required"
            : "سبب الإلغاء مطلوب"
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason);
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not cancel the lead" : "فشل إلغاء الليد"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen && !busy && !submitting) onClose();
      }}
    >
      <DialogContent className="rounded-xl border border-border/70 bg-card p-4 text-foreground sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-foreground">
            {isEn ? "Cancel lead" : "إلغاء الليد"}
          </DialogTitle>
        </DialogHeader>
        {lead ? <div className="text-xs font-semibold text-foreground">{lead.studentName}</div> : null}

        <div role="radiogroup" aria-label={isEn ? "Cancel reason" : "سبب الإلغاء"} className="flex flex-wrap gap-1.5">
          {options.map((option) => {
            const active = selectedKey === option.key;
            return (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={busy || submitting}
                onClick={() => {
                  setSelectedKey(option.key);
                  setError(null);
                }}
                className={`inline-flex min-h-8 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border/70 bg-card text-foreground hover:bg-muted"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {selectedKey === "other" ? (
          <input
            type="text"
            value={otherText}
            disabled={busy || submitting}
            onChange={(event) => {
              setOtherText(event.target.value);
              setError(null);
            }}
            aria-label={isEn ? "Cancel reason details" : "تفاصيل سبب الإلغاء"}
            placeholder={isEn ? "Write the reason" : "اكتب السبب"}
            className="h-9 w-full rounded-lg border border-border/70 bg-card px-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          />
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy || submitting}
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {isEn ? "Close" : "إغلاق"}
          </button>
          <button
            type="button"
            disabled={busy || submitting}
            onClick={handleSubmit}
            className="inline-flex h-9 items-center rounded-lg border border-transparent bg-destructive px-3.5 text-xs font-semibold text-primary-foreground hover:bg-destructive/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {isEn ? "Cancel lead" : "إلغاء الليد"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
