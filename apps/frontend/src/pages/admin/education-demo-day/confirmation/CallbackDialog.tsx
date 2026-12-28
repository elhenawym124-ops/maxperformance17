import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import type { QueueItem } from "./types";
import { buildCallbackChoices, cairoLocalToUtc, utcToCairoLocalInput } from "./time";
import { errorMessage } from "./format";
import { CallbackFields } from "./CallbackFields";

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
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const first = buildCallbackChoices(new Date(), isEn)[0];
    setLocalValue(first ? utcToCairoLocalInput(first.date) : "");
    setNote("");
    setError(null);
  }, [open, lead?.kind, lead?.id, isEn]);

  const handleSubmit = async () => {
    if (busy || submitting) return;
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
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ nextCallbackAt: date.toISOString(), notes: note.trim() || null });
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not save the callback" : "فشل حفظ موعد المعاودة"));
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
            {isEn ? "Schedule callback" : "معاودة اتصال"}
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
        <CallbackFields
          isEn={isEn}
          localValue={localValue}
          onLocalValueChange={(value) => {
            setLocalValue(value);
            setError(null);
          }}
          note={note}
          onNoteChange={setNote}
          disabled={busy || submitting}
        />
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
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="button"
            disabled={busy || submitting}
            onClick={handleSubmit}
            className="inline-flex h-9 items-center rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {isEn ? "Save" : "حفظ"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
