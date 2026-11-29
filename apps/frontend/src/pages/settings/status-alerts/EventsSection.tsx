import React from "react";
import { ShoppingCart, RefreshCcw } from "lucide-react";
import type { StatusAlertEvents } from "./types";

interface EventsSectionProps {
  events: StatusAlertEvents;
  disabled?: boolean;
  onToggle: (key: keyof StatusAlertEvents) => void;
}

const EVENT_ROWS: Array<{
  key: keyof StatusAlertEvents;
  label: string;
  hint: string;
  icon: React.ElementType;
  testId: string;
}> = [
  {
    key: "newOrder",
    label: "طلب جديد",
    hint: "رسالة بتفاصيل الطلب لحظة وصوله من الموقع أو الإدخال اليدوي أو نقطة البيع",
    icon: ShoppingCart,
    testId: "event-new-order-toggle",
  },
  {
    key: "statusChange",
    label: "تغيير حالة الطلب",
    hint: "الحالات المختارة بالأسفل (يشمل الملغي والمرتجع عند اختيارهم)",
    icon: RefreshCcw,
    testId: "event-status-change-toggle",
  },
];

export const EventsSection: React.FC<EventsSectionProps> = ({ events, disabled, onToggle }) => {
  return (
    <div className="bg-card border border-border/70 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">الأحداث المُنبَّه عليها</h2>
        <span className="text-[11px] px-2 py-0.5 rounded bg-muted text-muted-foreground tabular-nums">
          {events.newOrder ? "الطلب الجديد مُفعّل" : "الطلب الجديد متوقف"}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {EVENT_ROWS.map((row) => {
          const isOn = Boolean(events[row.key]);
          const Icon = row.icon;
          return (
            <button
              key={row.key}
              type="button"
              role="switch"
              aria-checked={isOn}
              aria-label={row.label}
              data-testid={row.testId}
              disabled={disabled}
              onClick={() => onToggle(row.key)}
              className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-right transition-colors cursor-pointer disabled:opacity-50 ${
                isOn ? "border-primary/60 bg-primary/5" : "border-border/70 bg-background hover:bg-muted/30"
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${isOn ? "text-primary" : "text-muted-foreground"}`} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">{row.label}</div>
                  <div className="text-[11px] text-muted-foreground leading-relaxed">{row.hint}</div>
                </div>
              </div>
              <span
                className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  isOn ? "bg-primary" : "bg-muted"
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    isOn ? "-translate-x-4" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default EventsSection;
