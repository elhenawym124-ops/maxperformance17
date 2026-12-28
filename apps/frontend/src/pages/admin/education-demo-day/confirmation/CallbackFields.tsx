import { useMemo } from "react";
import { buildCallbackChoices, utcToCairoLocalInput } from "./time";

interface CallbackFieldsProps {
  isEn: boolean;
  localValue: string;
  onLocalValueChange: (value: string) => void;
  note: string;
  onNoteChange: (value: string) => void;
  disabled?: boolean;
}

export function CallbackFields({
  isEn,
  localValue,
  onLocalValueChange,
  note,
  onNoteChange,
  disabled = false,
}: CallbackFieldsProps) {
  const choices = useMemo(() => buildCallbackChoices(new Date(), isEn), [isEn]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {choices.map((choice) => {
          const inputValue = utcToCairoLocalInput(choice.date);
          const active = inputValue === localValue;
          return (
            <button
              key={choice.key}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onLocalValueChange(inputValue)}
              className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border/70 bg-card text-foreground hover:bg-muted"
              }`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>

      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span>{isEn ? "Callback time (Cairo)" : "موعد المعاودة (بتوقيت القاهرة)"}</span>
        <input
          type="datetime-local"
          value={localValue}
          disabled={disabled}
          onChange={(event) => onLocalValueChange(event.target.value)}
          className="h-9 rounded-lg border border-border/70 bg-card px-2.5 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span>{isEn ? "Note" : "ملاحظة"}</span>
        <textarea
          rows={2}
          value={note}
          disabled={disabled}
          onChange={(event) => onNoteChange(event.target.value)}
          className="rounded-lg border border-border/70 bg-card px-2.5 py-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
      </label>
    </div>
  );
}
