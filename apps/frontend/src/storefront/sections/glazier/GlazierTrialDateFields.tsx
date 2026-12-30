import React from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import {
  describeDemoLocation,
  formatDemoDate,
  type DemoDayOption,
  type PlaceChoice,
} from "./trialBookingOffers";

const FIELD_CLASS =
  "glazier-frame w-full min-h-[48px] px-4 text-sm font-medium bg-white focus:outline-none";
const LABEL_CLASS = "block text-xs font-bold glazier-heading";

interface GlazierTrialDateFieldsProps {
  isCamp: boolean;
  loading: boolean;
  dates: DemoDayOption[];
  selectedDemo: DemoDayOption | null;
  onSelectDemo: (id: string) => void;
  places: PlaceChoice[];
  place: string;
  onPlaceChange: (label: string) => void;
}

/** Date of the assessment or the camp; without an open assessment date the parent picks a place and is called. */
export const GlazierTrialDateFields: React.FC<GlazierTrialDateFieldsProps> = ({
  isCamp,
  loading,
  dates,
  selectedDemo,
  onSelectDemo,
  places,
  place,
  onPlaceChange,
}) => {
  if (loading) {
    return (
      <div className="glazier-frame flex min-h-[48px] items-center gap-2 px-4 text-xs glazier-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>جارٍ تحميل المواعيد المتاحة…</span>
      </div>
    );
  }

  if (dates.length === 0) {
    return (
      <div className="space-y-2">
        <label htmlFor="glazier-place-select" className={LABEL_CLASS}>
          مكان التقييم
        </label>
        <select
          id="glazier-place-select"
          name="place"
          value={place}
          onChange={(e) => onPlaceChange(e.target.value)}
          className={FIELD_CLASS}
        >
          {places.map((choice) => (
            <option key={choice.label} value={choice.label}>
              {choice.label}
            </option>
          ))}
        </select>
        <p className="text-xs glazier-muted">سيتواصل معك فريق الأكاديمية لتحديد الموعد.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <label htmlFor="glazier-demo-select" className={LABEL_CLASS}>
        {isCamp ? "موعد المعسكر" : "موعد جلسة التقييم"}
      </label>
      <select
        id="glazier-demo-select"
        name="demoDayId"
        required
        value={selectedDemo?.id ?? ""}
        onChange={(e) => onSelectDemo(e.target.value)}
        className={FIELD_CLASS}
      >
        {dates.map((demo) => (
          <option key={demo.id} value={demo.id}>
            {demo.title} — {formatDemoDate(demo.scheduledAt)} — {describeDemoLocation(demo)}
            {typeof demo.spotsLeft === "number" ? ` — متبقي ${demo.spotsLeft} مقعد` : ""}
          </option>
        ))}
      </select>
      {selectedDemo ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] glazier-muted">
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            <bdi>{describeDemoLocation(selectedDemo)}</bdi>
          </span>
          {typeof selectedDemo.spotsLeft === "number" ? (
            <span className="font-mono tabular-nums">
              متبقي <bdi dir="ltr">{selectedDemo.spotsLeft}</bdi> من{" "}
              <bdi dir="ltr">{selectedDemo.capacity ?? "-"}</bdi> مقعد
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
