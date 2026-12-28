import type { DemoDayEventType } from "./types";
import { toAsciiDigits } from "./helpers";

interface EventTypeFieldProps {
  eventType: DemoDayEventType;
  price: string;
  onEventTypeChange: (value: DemoDayEventType) => void;
  onPriceChange: (value: string) => void;
  isEn?: boolean;
}

const EVENT_TYPE_OPTIONS: Array<{
  value: DemoDayEventType;
  labelAr: string;
  labelEn: string;
}> = [
  { value: "DEMO", labelAr: "ديمو مجاني", labelEn: "Free demo" },
  { value: "WEBINAR", labelAr: "ويبنار", labelEn: "Webinar" },
  { value: "CAMP", labelAr: "كامب مدفوع", labelEn: "Paid camp" },
];

export function EventTypeField({
  eventType,
  price,
  onEventTypeChange,
  onPriceChange,
  isEn = false,
}: EventTypeFieldProps) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">
          {isEn ? "Event Type" : "نوع الفعالية"}
        </label>
        <div
          role="group"
          aria-label={isEn ? "Event type" : "نوع الفعالية"}
          className="grid grid-cols-3 gap-2"
        >
          {EVENT_TYPE_OPTIONS.map((option) => {
            const active = eventType === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onEventTypeChange(option.value)}
                className={`px-3 py-2 text-xs rounded-xl border transition-all active:scale-[0.98] ${
                  active
                    ? "bg-primary text-primary-foreground border-primary font-bold shadow-2xs"
                    : "bg-muted/40 text-muted-foreground border-border hover:bg-muted"
                }`}
              >
                {isEn ? option.labelEn : option.labelAr}
              </button>
            );
          })}
        </div>
      </div>

      {eventType === "CAMP" && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground">
            {isEn ? "Price (EGP)" : "السعر (ج.م)"} <span className="text-destructive">*</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            required
            value={price}
            onChange={(e) => onPriceChange(toAsciiDigits(e.target.value).replace(/[^\d.]/g, ""))}
            placeholder={isEn ? "e.g. 500" : "مثال: 500"}
            aria-label={isEn ? "Camp price (EGP)" : "سعر الكامب (ج.م)"}
            className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs focus:ring-1 focus:ring-primary focus:outline-none font-mono tabular-nums text-start"
          />
        </div>
      )}
    </div>
  );
}
