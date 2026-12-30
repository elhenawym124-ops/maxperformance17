import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { QueueItem } from "./types";
import { FormSheet } from "../../education-management/forms/FormSheet";
import {
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../../education-management/forms/fieldStyles";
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
  const uid = useId();
  const otherInputId = `${uid}-other`;
  const options = cancelReasonOptions(isEn);
  const [selectedKey, setSelectedKey] = useState("");
  const [otherText, setOtherText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const savingRef = useRef(false);
  const firstRadioRef = useRef<HTMLButtonElement>(null);
  const otherInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedKey("");
    setOtherText("");
    setError(null);
  }, [open, lead?.kind, lead?.id]);

  if (!open) return null;

  const isSaving = busy || submitting;

  const handleClose = () => {
    if (!savingRef.current && !busy) onClose();
  };

  const buildReason = (): string | null => {
    const selected = options.find((option) => option.key === selectedKey);
    if (!selected) return null;
    if (selectedKey === "other") return otherText.trim() || null;
    return selected.label;
  };

  const handleSubmit = async () => {
    if (savingRef.current || busy) return;
    const reason = buildReason();
    if (requireReason && !reason) {
      setError(
        selectedKey === "other"
          ? isEn
            ? "Write the cancel reason"
            : "اكتب سبب الإلغاء"
          : isEn
            ? "Cancel reason is required"
            : "سبب الإلغاء مطلوب",
      );
      focusAndScroll(selectedKey === "other" ? otherInputRef.current : firstRadioRef.current);
      return;
    }

    savingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason);
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not cancel the lead" : "فشل إلغاء الحجز"));
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={handleClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Close" : "إغلاق"}
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={() => void handleSubmit()}
        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-destructive px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-destructive/90 active:scale-[0.97] disabled:opacity-60 sm:min-h-9"
      >
        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {isSaving
            ? isEn ? "Cancelling..." : "جارٍ الإلغاء..."
            : isEn ? "Cancel lead" : "إلغاء الحجز"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Cancel lead" : "إلغاء الحجز"}
      onClose={handleClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        {lead ? (
          <div className="border-b border-border/70 pb-2.5 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{lead.studentName}</span>
            {lead.phone ? (
              <>
                <span aria-hidden="true"> · </span>
                <span dir="ltr" className="font-mono tabular-nums text-foreground">
                  {lead.phone}
                </span>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <span className={LABEL_CLS}>
            {isEn ? "Reason" : "السبب"}
            {requireReason ? " *" : ""}
          </span>
          <div
            role="radiogroup"
            aria-label={isEn ? "Cancel reason" : "سبب الإلغاء"}
            className="flex flex-wrap gap-1.5"
          >
            {options.map((option, idx) => {
              const active = selectedKey === option.key;
              return (
                <button
                  key={option.key}
                  ref={idx === 0 ? firstRadioRef : undefined}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isSaving}
                  onClick={() => {
                    setSelectedKey(option.key);
                    setError(null);
                  }}
                  className={`inline-flex min-h-10 items-center rounded-lg border px-3 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 sm:min-h-9 ${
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
        </div>

        {selectedKey === "other" ? (
          <div className="space-y-1">
            <label htmlFor={otherInputId} className={LABEL_CLS}>
              {isEn ? "Cancel reason details" : "تفاصيل سبب الإلغاء"}
              {requireReason ? " *" : ""}
            </label>
            <input
              ref={otherInputRef}
              id={otherInputId}
              type="text"
              value={otherText}
              disabled={isSaving}
              onChange={(e) => {
                setOtherText(e.target.value);
                setError(null);
              }}
              className={FIELD_CLS}
            />
          </div>
        ) : null}

        {error ? (
          <p role="alert" className={ERROR_CLS}>
            {error}
          </p>
        ) : null}
      </div>
    </FormSheet>
  );
}
