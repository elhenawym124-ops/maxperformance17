import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { FormSection } from "../FormSection";
import { BTN_SECONDARY_CLS, FIELD_CLS } from "../fieldStyles";

export interface PackageSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

export interface PackageScheduleSectionProps {
  isEn: boolean;
  uid: string;
  slots: PackageSlot[];
  defaultOpen: boolean;
  onAdd: () => void;
  onUpdate: (idx: number, patch: Partial<PackageSlot>) => void;
  onRemove: (idx: number) => void;
}

const WEEK_DAYS = [
  { id: "SATURDAY", labelAr: "السبت", labelEn: "Saturday" },
  { id: "SUNDAY", labelAr: "الأحد", labelEn: "Sunday" },
  { id: "MONDAY", labelAr: "الاثنين", labelEn: "Monday" },
  { id: "TUESDAY", labelAr: "الثلاثاء", labelEn: "Tuesday" },
  { id: "WEDNESDAY", labelAr: "الأربعاء", labelEn: "Wednesday" },
  { id: "THURSDAY", labelAr: "الخميس", labelEn: "Thursday" },
  { id: "FRIDAY", labelAr: "الجمعة", labelEn: "Friday" },
];

export const PackageScheduleSection: React.FC<PackageScheduleSectionProps> = ({
  isEn,
  uid,
  slots,
  defaultOpen,
  onAdd,
  onUpdate,
  onRemove,
}) => {
  return (
    <FormSection
      label={isEn ? "Schedule" : "المواعيد"}
      value={slots.length > 0 ? String(slots.length) : undefined}
      defaultOpen={defaultOpen}
    >
      {slots.length > 0 ? (
        <div className="space-y-2">
          {slots.map((slot, idx) => {
            const dayId = `${uid}-slot-${idx}-day`;
            const startId = `${uid}-slot-${idx}-start`;
            const endId = `${uid}-slot-${idx}-end`;
            return (
              <div
                key={idx}
                className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5"
              >
                <div>
                  <label htmlFor={dayId} className="sr-only">
                    {isEn ? `Day ${idx + 1}` : `اليوم ${idx + 1}`}
                  </label>
                  <select
                    id={dayId}
                    className={`${FIELD_CLS} px-1.5`}
                    value={slot.dayOfWeek}
                    onChange={(e) => onUpdate(idx, { dayOfWeek: e.target.value })}
                  >
                    {WEEK_DAYS.map((wd) => (
                      <option key={wd.id} value={wd.id}>
                        {isEn ? wd.labelEn : wd.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={startId} className="sr-only">
                    {isEn ? `Start time ${idx + 1}` : `من ${idx + 1}`}
                  </label>
                  <input
                    id={startId}
                    type="time"
                    dir="ltr"
                    className={`${FIELD_CLS} px-1.5 font-mono tabular-nums`}
                    value={slot.startTime}
                    onChange={(e) => onUpdate(idx, { startTime: e.target.value })}
                  />
                </div>

                <div>
                  <label htmlFor={endId} className="sr-only">
                    {isEn ? `End time ${idx + 1}` : `إلى ${idx + 1}`}
                  </label>
                  <input
                    id={endId}
                    type="time"
                    dir="ltr"
                    className={`${FIELD_CLS} px-1.5 font-mono tabular-nums`}
                    value={slot.endTime}
                    onChange={(e) => onUpdate(idx, { endTime: e.target.value })}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onRemove(idx)}
                  aria-label={isEn ? "Delete slot" : "حذف الموعد"}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-8 sm:min-w-8"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      <button type="button" onClick={onAdd} className={`${BTN_SECONDARY_CLS} gap-1.5`}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{isEn ? "Add slot" : "إضافة موعد"}</span>
      </button>
    </FormSection>
  );
};
