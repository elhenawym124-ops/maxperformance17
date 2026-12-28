import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import type { OutcomePayload, QueueItem } from "./types";
import { buildCallbackChoices, cairoLocalToUtc, utcToCairoLocalInput } from "./time";
import { errorMessage } from "./format";
import { CallbackFields } from "./CallbackFields";

const OUTCOME_OPTIONS: Array<{ type: OutcomePayload["type"]; ar: string; en: string }> = [
  { type: "confirm", ar: "تأكيد", en: "Confirm" },
  { type: "unreached", ar: "لم يرد", en: "No answer" },
  { type: "busy", ar: "مشغول", en: "Busy" },
  { type: "callback", ar: "معاودة اتصال", en: "Callback" },
  { type: "wrong_number", ar: "رقم غلط", en: "Wrong number" },
  { type: "cancel", ar: "إلغاء", en: "Cancel" },
];

interface OutcomeDialogProps {
  lead: QueueItem | null;
  sessionId: string | null;
  open: boolean;
  isEn: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: OutcomePayload) => Promise<void>;
}

export function OutcomeDialog({ lead, sessionId, open, isEn, busy, onClose, onSubmit }: OutcomeDialogProps) {
  const [callbackSelected, setCallbackSelected] = useState(false);
  const [localValue, setLocalValue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCallbackSelected(false);
    setLocalValue("");
    setNote("");
    setError(null);
  }, [open, lead?.kind, lead?.id, sessionId]);

  const runSubmit = async (payload: OutcomePayload) => {
    if (busy || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not record the call outcome" : "فشل تسجيل نتيجة المكالمة"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOption = async (type: OutcomePayload["type"]) => {
    if (busy || submitting) return;
    if (type === "callback") {
      const first = buildCallbackChoices(new Date(), isEn)[0];
      setLocalValue(first ? utcToCairoLocalInput(first.date) : "");
      setCallbackSelected(true);
      setError(null);
      return;
    }
    await runSubmit({ type });
  };

  const handleCallbackSubmit = async () => {
    const date = cairoLocalToUtc(localValue);
    if (!localValue) {
      setError(isEn ? "Choose a callback time" : "اختر موعد المعاودة");
      return;
    }
    if (!date) {
      setError(isEn ? "Invalid date or time" : "التاريخ أو الوقت غير صالح");
      return;
    }
    if (date.getTime() <= Date.now()) {
      setError(isEn ? "Callback time must be in the future" : "موعد المعاودة لازم يكون في المستقبل");
      return;
    }
    await runSubmit({ type: "callback", nextCallbackAt: date.toISOString(), notes: note.trim() || null });
  };

  const disabled = busy || submitting;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen && !disabled) onClose();
      }}
    >
      <DialogContent className="rounded-xl border border-border/70 bg-card p-4 text-foreground sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-foreground">
            {isEn ? "Call outcome" : "نتيجة المكالمة"}
          </DialogTitle>
        </DialogHeader>
        {lead ? (
          <div className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{lead.studentName}</span>
            <span aria-hidden="true"> · </span>
            <span dir="ltr" className="font-mono tabular-nums">
              {lead.phone}
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {OUTCOME_OPTIONS.map((option) => (
            <button
              key={option.type}
              type="button"
              disabled={disabled}
              onClick={() => void handleOption(option.type)}
              aria-pressed={option.type === "callback" ? callbackSelected : undefined}
              className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                option.type === "confirm"
                  ? "border-transparent bg-primary text-primary-foreground hover:bg-primary/90"
                  : option.type === "callback" && callbackSelected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border/70 bg-card text-foreground hover:bg-muted"
              }`}
            >
              {isEn ? option.en : option.ar}
            </button>
          ))}
        </div>

        {callbackSelected ? (
          <>
            <CallbackFields
              isEn={isEn}
              localValue={localValue}
              onLocalValueChange={(value) => {
                setLocalValue(value);
                setError(null);
              }}
              note={note}
              onNoteChange={setNote}
              disabled={disabled}
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={disabled}
                onClick={() => void handleCallbackSubmit()}
                className="inline-flex h-9 items-center rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
              >
                {isEn ? "Save callback" : "حفظ المعاودة"}
              </button>
            </div>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
