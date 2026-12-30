import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { QueueItem } from "./types";
import { FormSheet } from "../../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  focusAndScroll,
} from "../../education-management/forms/fieldStyles";
import { CallbackTimeFields } from "../forms/CallbackTimeFields";
import { buildCallbackChoices, cairoLocalToUtc, utcToCairoLocalInput } from "./time";
import { errorMessage } from "./format";

interface CallbackDialogProps {
  lead: QueueItem | null;
  open: boolean;
  isEn: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: { nextCallbackAt: string; notes: string | null }) => Promise<void>;
}

export function CallbackDialog({ lead, open, isEn, busy, onClose, onSubmit }: CallbackDialogProps) {
  const [localValue, setLocalValue] = useState("");
  const [note, setNote] = useState("");
  const [timeError, setTimeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const savingRef = useRef(false);
  const timeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = buildCallbackChoices(new Date(), isEn)[0];
    setLocalValue(first ? utcToCairoLocalInput(first.date) : "");
    setNote("");
    setTimeError(null);
    setError(null);
  }, [open, lead?.kind, lead?.id, isEn]);

  if (!open) return null;

  const isSaving = busy || submitting;

  const handleClose = () => {
    if (!savingRef.current && !busy) onClose();
  };

  const handleSubmit = async () => {
    if (savingRef.current || busy) return;
    const date = cairoLocalToUtc(localValue);
    if (!localValue) {
      setTimeError(isEn ? "Choose a callback time" : "اختر موعد المعاودة");
      focusAndScroll(timeInputRef.current);
      return;
    }
    if (!date) {
      setTimeError(isEn ? "Invalid date or time" : "التاريخ أو الوقت غير صالح");
      focusAndScroll(timeInputRef.current);
      return;
    }
    if (date.getTime() <= Date.now()) {
      setTimeError(isEn ? "Callback time must be in the future" : "موعد المعاودة لازم يكون في المستقبل");
      focusAndScroll(timeInputRef.current);
      return;
    }

    savingRef.current = true;
    setSubmitting(true);
    setTimeError(null);
    setError(null);
    try {
      await onSubmit({ nextCallbackAt: date.toISOString(), notes: note.trim() || null });
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not save the callback" : "فشل حفظ موعد المعاودة"));
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={handleClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={() => void handleSubmit()} disabled={isSaving} className={BTN_PRIMARY_CLS}>
        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {isSaving
            ? isEn ? "Saving..." : "جارٍ الحفظ..."
            : isEn ? "Save callback" : "حفظ المعاودة"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Schedule callback" : "معاودة اتصال"}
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

        {error ? (
          <p role="alert" className={ERROR_CLS}>
            {error}
          </p>
        ) : null}
      </div>
    </FormSheet>
  );
}
