import React from "react";
import { Trash2 } from "lucide-react";
import type { EducationSubject } from "../../types";
import { FormSection } from "../FormSection";
import { FIELD_CLS } from "../fieldStyles";

export interface TeacherRateItem {
  subjectId: string;
  hourlyRate: number;
}

export interface TeacherRatesSectionProps {
  isEn: boolean;
  uid: string;
  subjects: EducationSubject[];
  subjectRates: TeacherRateItem[];
  defaultOpen: boolean;
  onAdd: (subjectId: string) => void;
  onUpdate: (subjectId: string, hourlyRate: number) => void;
  onDelete: (subjectId: string) => void;
}

export const TeacherRatesSection: React.FC<TeacherRatesSectionProps> = ({
  isEn,
  uid,
  subjects,
  subjectRates,
  defaultOpen,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const remainingSubjects = subjects.filter(
    (s) => s.isActive && !subjectRates.some((sr) => sr.subjectId === s.id)
  );
  const addSelectId = `${uid}-add-rate-subject`;

  return (
    <FormSection
      label={isEn ? "Hourly rate" : "سعر الساعة"}
      value={subjectRates.length > 0 ? String(subjectRates.length) : undefined}
      defaultOpen={defaultOpen}
    >
      {subjectRates.length > 0 ? (
        <div className="space-y-2">
          {subjectRates.map((sr) => {
            const subj = subjects.find((s) => s.id === sr.subjectId);
            const rateId = `${uid}-rate-${sr.subjectId}`;
            const label = subj?.name || "—";
            return (
              <div
                key={sr.subjectId}
                className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto_auto] items-center gap-2"
              >
                <span className="truncate text-xs font-medium text-foreground">{label}</span>
                <div>
                  <label htmlFor={rateId} className="sr-only">
                    {label}
                  </label>
                  <input
                    id={rateId}
                    type="number"
                    min={0}
                    dir="ltr"
                    className={`${FIELD_CLS} px-2 font-mono tabular-nums`}
                    value={sr.hourlyRate}
                    onChange={(e) => onUpdate(sr.subjectId, e.target.value === "" ? 0 : Number(e.target.value))}
                  />
                </div>
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                  {isEn ? "EGP/hr" : "ج.م/س"}
                </span>
                <button
                  type="button"
                  onClick={() => onDelete(sr.subjectId)}
                  aria-label={isEn ? `Delete ${label}` : `حذف ${label}`}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-8 sm:min-w-8"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {remainingSubjects.length > 0 ? (
        <div>
          <label htmlFor={addSelectId} className="sr-only">
            {isEn ? "Add subject rate" : "إضافة مادة"}
          </label>
          <select
            id={addSelectId}
            className={FIELD_CLS}
            value=""
            onChange={(e) => {
              if (e.target.value) onAdd(e.target.value);
            }}
          >
            <option value="">{isEn ? "+ Add subject" : "+ إضافة مادة"}</option>
            {remainingSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </FormSection>
  );
};
