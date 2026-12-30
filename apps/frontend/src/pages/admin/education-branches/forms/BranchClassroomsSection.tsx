import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { FormSection } from "../../education-management/forms/FormSection";
import { FIELD_CLS } from "../../education-management/forms/fieldStyles";
import type { BranchClassroomDraft } from "./useBranchForm";

const CLASSROOM_TYPES = [
  { value: "THEORY", labelAr: "نظري", labelEn: "Theory" },
  { value: "LAB", labelAr: "معمل", labelEn: "Lab" },
  { value: "ROBOTICS", labelAr: "روبوتكس", labelEn: "Robotics" },
  { value: "WORKSHOP", labelAr: "ورشة", labelEn: "Workshop" },
];

export interface BranchClassroomsSectionProps {
  isEn: boolean;
  classrooms: BranchClassroomDraft[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onUpdate: (index: number, updates: Partial<BranchClassroomDraft>) => void;
}

export const BranchClassroomsSection: React.FC<BranchClassroomsSectionProps> = ({
  isEn,
  classrooms,
  onAdd,
  onRemove,
  onUpdate,
}) => {
  const nameCls = `${FIELD_CLS} px-2`;
  const seatsCls = `${FIELD_CLS} px-1.5 text-center font-mono tabular-nums`;
  const typeCls = `${FIELD_CLS} px-1.5`;

  return (
    <FormSection
      label={isEn ? "Classrooms" : "القاعات"}
      value={String(classrooms.length)}
      defaultOpen
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-[0.97] sm:min-h-8"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isEn ? "Add room" : "إضافة قاعة"}</span>
        </button>
      </div>

      {classrooms.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {isEn ? "No classrooms yet" : "لا توجد قاعات"}
        </p>
      ) : (
        <div className="space-y-1">
          <div
            aria-hidden="true"
            className="grid grid-cols-[minmax(0,1.25fr)_3.75rem_minmax(0,1fr)_auto] gap-1.5 text-xs font-medium text-muted-foreground"
          >
            <span>{isEn ? "Name" : "الاسم"}</span>
            <span className="text-center">{isEn ? "Seats" : "مقاعد"}</span>
            <span>{isEn ? "Type" : "النوع"}</span>
            <span className="w-10 sm:w-9" />
          </div>

          <div className="divide-y divide-border/70">
            {classrooms.map((room, idx) => (
              <div
                key={room.id || idx}
                className="grid grid-cols-[minmax(0,1.25fr)_3.75rem_minmax(0,1fr)_auto] items-center gap-1.5 py-1.5"
              >
                <div className="min-w-0">
                  <label htmlFor={`branch-room-name-${idx}`} className="sr-only">
                    {isEn ? `Room ${idx + 1} name` : `اسم القاعة ${idx + 1}`}
                  </label>
                  <input
                    id={`branch-room-name-${idx}`}
                    type="text"
                    value={room.name}
                    onChange={(e) => onUpdate(idx, { name: e.target.value })}
                    className={nameCls}
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor={`branch-room-seats-${idx}`} className="sr-only">
                    {isEn ? `Room ${idx + 1} seats` : `مقاعد القاعة ${idx + 1}`}
                  </label>
                  <input
                    id={`branch-room-seats-${idx}`}
                    type="number"
                    min={1}
                    max={500}
                    value={room.capacity}
                    onChange={(e) => onUpdate(idx, { capacity: e.target.value })}
                    className={seatsCls}
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor={`branch-room-type-${idx}`} className="sr-only">
                    {isEn ? `Room ${idx + 1} type` : `نوع القاعة ${idx + 1}`}
                  </label>
                  <select
                    id={`branch-room-type-${idx}`}
                    value={room.type || "THEORY"}
                    onChange={(e) => onUpdate(idx, { type: e.target.value })}
                    className={typeCls}
                  >
                    {CLASSROOM_TYPES.map((ct) => (
                      <option key={ct.value} value={ct.value}>
                        {isEn ? ct.labelEn : ct.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => onRemove(idx)}
                  aria-label={isEn ? "Remove room" : "حذف القاعة"}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-9 sm:min-w-9"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </FormSection>
  );
};
