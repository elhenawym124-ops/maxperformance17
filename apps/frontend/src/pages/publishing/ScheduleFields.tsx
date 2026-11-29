import { CalendarClock } from "lucide-react";

interface ScheduleFieldsProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
  minValue: string;
  invalid?: boolean;
}

export default function ScheduleFields({
  enabled,
  onEnabledChange,
  value,
  onValueChange,
  minValue,
  invalid,
}: ScheduleFieldsProps) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onEnabledChange(!enabled)}
        className="flex min-h-10 w-full items-center justify-between gap-3 text-start active:scale-[0.97]"
      >
        <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
          <CalendarClock className="h-4 w-4 text-muted-foreground" />
          جدولة النشر
        </span>
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            enabled ? "bg-petrol" : "bg-muted"
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-card transition-all ${
              enabled ? "start-[18px]" : "start-0.5"
            }`}
          />
        </span>
      </button>

      {enabled && (
        <input
          type="datetime-local"
          value={value}
          min={minValue}
          onChange={(event) => onValueChange(event.target.value)}
          aria-invalid={invalid}
          className={`w-full rounded-md border bg-background px-3 py-2 text-xs text-foreground outline-none focus:ring-1 ${
            invalid
              ? "border-destructive focus:border-destructive focus:ring-destructive"
              : "border-border/70 focus:border-petrol focus:ring-petrol"
          }`}
        />
      )}
    </div>
  );
}
