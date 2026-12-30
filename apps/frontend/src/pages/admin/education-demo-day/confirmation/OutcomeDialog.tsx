import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { OutcomePayload, QueueItem } from "./types";
import { FormSheet } from "../../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../../education-management/forms/fieldStyles";
import { CallbackTimeFields } from "../forms/CallbackTimeFields";
import { buildCallbackChoices, cairoLocalToUtc, utcToCairoLocalInput } from "./time";
import { errorMessage } from "./format";

const OUTCOME_OPTIONS: Array<{
  type: OutcomePayload["type"];
  ar: string;
  en: string;
}> = [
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
  const [selectedType, setSelectedType] = useState<OutcomePayload["type"] | null>(null);
  const [localValue, setLocalValue] = useState("");
  const [note, setNote] = useState("");
  const [timeError, setTimeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const savingRef = useRef(false);
  const timeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedType(null);
    setLocalValue("");
    setNote("");
    setTimeError(null);
    setError(null);
  }, [open, lead?.kind, lead?.id, sessionId]);

  if (!open) return null;

  const isSaving = busy || submitting;

  const handleClose = () => {
    if (!savingRef.current && !busy) onClose();
  };

  const run = async (payload: OutcomePayload) => {
    if (savingRef.current || busy) return;
    savingRef.current = true;
    setSubmitting(true);
    setTimeError(null);
    setError(null);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not record the call outcome" : "فشل تسجيل نتيجة المكالمة"));
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  // One press records the outcome: the team does this after every call. Only a callback needs a time first.
  const handleOption = (type: OutcomePayload["type"]) => {
    if (isSaving) return;
    setSelectedType(type);
    if (type !== "callback") {
      void run({ type });
      return;
    }
    setError(null);
    setTimeError(null);
    if (!localValue) {
      const first = buildCallbackChoices(new Date(), isEn)[0];
      setLocalValue(first ? utcToCairoLocalInput(first.date) : "");
    }
  };

  const handleCallbackSubmit = async () => {
    const date = localValue ? cairoLocalToUtc(localValue) : null;
    const problem = !localValue
      ? isEn ? "Choose a callback time" : "اختر موعد المعاودة"
      : !date
        ? isEn ? "Invalid date or time" : "التاريخ أو الوقت غير صالح"
        : date.getTime() <= Date.now()
          ? isEn ? "Callback time must be in the future" : "موعد المعاودة لازم يكون في المستقبل"
          : null;
    if (problem || !date) {
      setTimeError(problem);
      focusAndScroll(timeInputRef.current);
      return;
    }
    await run({ type: "callback", nextCallbackAt: date.toISOString(), notes: note.trim() || null });
  };

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={handleClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Close" : "إغلاق"}
      </button>
      {selectedType === "callback" ? (
        <button type="button" disabled={isSaving} onClick={() => void handleCallbackSubmit()} className={BTN_PRIMARY_CLS}>
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {isSaving ? (isEn ? "Saving..." : "جارٍ الحفظ...") : isEn ? "Save callback" : "حفظ المعاودة"}
          </span>
        </button>
      ) : null}
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Call outcome" : "نتيجة المكالمة"}
      onClose={handleClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        {lead ? (
          <div className="border-b border-border/70 pb-2.5 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{lead.studentName}</span>
            <span aria-hidden="true"> · </span>
            <span dir="ltr" className="font-mono tabular-nums text-foreground">
              {lead.phone}
            </span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <span className={LABEL_CLS}>{isEn ? "Outcome" : "النتيجة"}</span>
          <div
            role="group"
            aria-label={isEn ? "Call outcome" : "نتيجة المكالمة"}
            className="flex flex-wrap gap-1.5"
          >
            {OUTCOME_OPTIONS.map((option) => {
              const active = selectedType === option.type;
              return (
                <button
                  key={option.type}
                  type="button"
                  disabled={isSaving}
                  aria-pressed={active}
                  onClick={() => handleOption(option.type)}
                  className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 sm:min-h-9 ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/70 bg-card text-foreground hover:bg-muted"
                  }`}
                >
                  {isEn ? option.en : option.ar}
                </button>
              );
            })}
          </div>
        </div>

        {selectedType === "callback" ? (
          <CallbackTimeFields
            isEn={isEn}
            localValue={localValue}
            onLocalValueChange={(value) => {
              setLocalValue(value);
              if (timeError) setTimeError(null);
              if (error) setError(null);
            }}
            note={note}
            onNoteChange={setNote}
            timeError={timeError}
            timeInputRef={timeInputRef}
            disabled={isSaving}
          />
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
