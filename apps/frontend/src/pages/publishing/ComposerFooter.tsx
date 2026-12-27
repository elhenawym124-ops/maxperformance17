import { CalendarClock, Send } from "lucide-react";
import TikTokConsent from "./TikTokConsent";

const secondaryButtonClass =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border/70 bg-card px-4 text-xs font-medium text-foreground transition-colors active:scale-[0.97] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

interface ComposerFooterProps {
  showConsent: boolean;
  paidConsent: boolean;
  showHint: boolean;
  error: string;
  hint: string;
  submitting: boolean;
  disabled: boolean;
  scheduleEnabled: boolean;
  onSubmit: (mode: "now" | "schedule" | "draft") => void;
}

export default function ComposerFooter({
  showConsent,
  paidConsent,
  showHint,
  error,
  hint,
  submitting,
  disabled,
  scheduleEnabled,
  onSubmit,
}: ComposerFooterProps) {
  return (
    <div className="border-t border-border/70 px-4 py-3 sm:px-5">
      {showConsent && <TikTokConsent paid={paidConsent} />}
      {(showHint || error) && (
        <p
          className={`mb-2 text-[11px] ${
            error ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {error || hint}
        </p>
      )}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => onSubmit("draft")}
          disabled={submitting}
          className={secondaryButtonClass}
        >
          حفظ كمسودة
        </button>
        <button
          type="button"
          onClick={() => onSubmit("now")}
          disabled={disabled}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-petrol px-4 text-xs font-semibold text-on-petrol transition-colors active:scale-[0.97] hover:bg-petrol-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {submitting ? "جاري الإرسال…" : "نشر الآن"}
        </button>
        <button
          type="button"
          onClick={() => onSubmit("schedule")}
          disabled={disabled || !scheduleEnabled}
          className={secondaryButtonClass}
        >
          <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
          جدولة
        </button>
      </div>
    </div>
  );
}
