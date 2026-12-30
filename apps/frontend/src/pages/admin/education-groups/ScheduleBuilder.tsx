import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { EducationGroup } from "./types";
import { FIELD_CLS } from "../education-management/forms/fieldStyles";

export interface ScheduleBuilderProps {
  editingGroup: Partial<EducationGroup>;
  setEditingGroup: React.Dispatch<React.SetStateAction<Partial<EducationGroup> | null>>;
  weekDays: { id: string; label: string }[];
  isEn: boolean;
}

const DEFAULT_SLOTS = [
  { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" },
  { dayOfWeek: "TUESDAY", startTime: "17:00", endTime: "18:30", room: "" },
];

export function ScheduleBuilder({
  editingGroup,
  setEditingGroup,
  weekDays,
  isEn,
}: ScheduleBuilderProps) {
  const slots =
    editingGroup.scheduleSlots && editingGroup.scheduleSlots.length > 0
      ? editingGroup.scheduleSlots
      : DEFAULT_SLOTS;

  const updateSlots = (
    next: Array<{ dayOfWeek: string; startTime: string; endTime: string; room?: string }>
  ) => {
    setEditingGroup({
      ...editingGroup,
      scheduleSlots: next,
      scheduleDays: [...new Set(next.map((s) => s.dayOfWeek))],
      startTime: next[0]?.startTime || "17:00",
      endTime: next[0]?.endTime || "18:30",
    });
  };

  const presetCls =
    "inline-flex min-h-10 shrink-0 items-center rounded-lg bg-muted px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80 active:scale-[0.97] sm:min-h-8";
  const compactFieldCls = `${FIELD_CLS} px-1.5 sm:px-2.5`;
  const timeFieldCls = `${FIELD_CLS} px-1.5 font-mono tabular-nums sm:px-2.5`;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() =>
            updateSlots([
              { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" },
              { dayOfWeek: "TUESDAY", startTime: "17:00", endTime: "18:30", room: "" },
            ])
          }
          className={presetCls}
        >
          {isEn ? "Sat & Tue" : "سبت وثلاثاء"}
        </button>
        <button
          type="button"
          onClick={() =>
            updateSlots([
              { dayOfWeek: "SUNDAY", startTime: "18:00", endTime: "19:30", room: "" },
              { dayOfWeek: "WEDNESDAY", startTime: "18:00", endTime: "19:30", room: "" },
            ])
          }
          className={presetCls}
        >
          {isEn ? "Sun & Wed" : "أحد وأربعاء"}
        </button>
        <button
          type="button"
          onClick={() =>
            updateSlots([
              { dayOfWeek: "FRIDAY", startTime: "14:00", endTime: "16:00", room: "" },
              { dayOfWeek: "SATURDAY", startTime: "11:00", endTime: "13:00", room: "" },
            ])
          }
          className={presetCls}
        >
          {isEn ? "Fri & Sat" : "جمعة وسبت"}
        </button>
        <button
          type="button"
          onClick={() =>
            updateSlots([
              ...slots,
              { dayOfWeek: "MONDAY", startTime: "17:00", endTime: "18:30", room: "" },
            ])
          }
          className="ms-auto inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-[0.97] sm:min-h-8"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isEn ? "Add slot" : "إضافة موعد"}</span>
        </button>
      </div>

      <div className="space-y-1.5">
        <div
          aria-hidden="true"
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] gap-1.5 text-xs font-medium text-muted-foreground"
        >
          <span>{isEn ? "Day" : "اليوم"}</span>
          <span>{isEn ? "From" : "من"}</span>
          <span>{isEn ? "To" : "إلى"}</span>
          <span className={slots.length > 1 ? "w-10 sm:w-9" : "w-0"} />
        </div>

        <div className="divide-y divide-border/70">
          {slots.map((slot, sIdx, allSlots) => (
            <div
              key={sIdx}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] items-center gap-1.5 py-1.5"
            >
              <div className="min-w-0">
                <label htmlFor={`group-slot-day-${sIdx}`} className="sr-only">
                  {isEn ? `Slot ${sIdx + 1} day` : `يوم الموعد ${sIdx + 1}`}
                </label>
                <select
                  id={`group-slot-day-${sIdx}`}
                  value={slot.dayOfWeek}
                  onChange={(e) => {
                    const updated = allSlots.map((s, i) =>
                      i === sIdx ? { ...s, dayOfWeek: e.target.value } : s
                    );
                    updateSlots(updated);
                  }}
                  className={compactFieldCls}
                >
                  {weekDays.map((wd) => (
                    <option key={wd.id} value={wd.id}>
                      {wd.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor={`group-slot-start-${sIdx}`} className="sr-only">
                  {isEn ? `Slot ${sIdx + 1} start time` : `بداية الموعد ${sIdx + 1}`}
                </label>
                <input
                  id={`group-slot-start-${sIdx}`}
                  type="time"
                  dir="ltr"
                  value={slot.startTime}
                  onChange={(e) => {
                    const updated = allSlots.map((s, i) =>
                      i === sIdx ? { ...s, startTime: e.target.value } : s
                    );
                    updateSlots(updated);
                  }}
                  className={timeFieldCls}
                />
              </div>

              <div className="min-w-0">
                <label htmlFor={`group-slot-end-${sIdx}`} className="sr-only">
                  {isEn ? `Slot ${sIdx + 1} end time` : `نهاية الموعد ${sIdx + 1}`}
                </label>
                <input
                  id={`group-slot-end-${sIdx}`}
                  type="time"
                  dir="ltr"
                  value={slot.endTime}
                  onChange={(e) => {
                    const updated = allSlots.map((s, i) =>
                      i === sIdx ? { ...s, endTime: e.target.value } : s
                    );
                    updateSlots(updated);
                  }}
                  className={timeFieldCls}
                />
              </div>

              {allSlots.length > 1 ? (
                <button
                  type="button"
                  onClick={() => updateSlots(allSlots.filter((_, i) => i !== sIdx))}
                  aria-label={isEn ? "Remove slot" : "حذف الموعد"}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-9 sm:min-w-9"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <span className="w-0" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
