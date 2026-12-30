import React, { useId } from "react";
import type { DemoDayEventType } from "../types";
import { EducationSegments } from "../../education-management/EducationSegments";
import { FormSection } from "../../education-management/forms/FormSection";
import {
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
} from "../../education-management/forms/fieldStyles";
import { formatEventTypeLabel, toAsciiDigits } from "../helpers";

export interface DemoDayExtraSectionsProps {
  isEn: boolean;
  isEdit: boolean;
  eventType: DemoDayEventType;
  onEventTypeChange: (next: DemoDayEventType) => void;
  price: string;
  onPriceChange: (next: string) => void;
  priceError?: string;
  priceRef: React.RefObject<HTMLInputElement>;
  hasEventTypeValue: boolean;
  subjects: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  subjectId: string;
  onSubjectIdChange: (next: string) => void;
  teacherId: string;
  onTeacherIdChange: (next: string) => void;
  hasSubjectOrTeacher: boolean;
  description: string;
  onDescriptionChange: (next: string) => void;
  hasDescription: boolean;
  notes: string;
  onNotesChange: (next: string) => void;
  hasNotes: boolean;
}

export const DemoDayExtraSections: React.FC<DemoDayExtraSectionsProps> = ({
  isEn,
  isEdit,
  eventType,
  onEventTypeChange,
  price,
  onPriceChange,
  priceError,
  priceRef,
  hasEventTypeValue,
  subjects,
  teachers,
  subjectId,
  onSubjectIdChange,
  teacherId,
  onTeacherIdChange,
  hasSubjectOrTeacher,
  description,
  onDescriptionChange,
  hasDescription,
  notes,
  onNotesChange,
  hasNotes,
}) => {
  const uid = useId();
  const priceId = `${uid}-price`;
  const subjectSelectId = `${uid}-subject`;
  const teacherSelectId = `${uid}-teacher`;
  const descId = `${uid}-desc`;
  const notesId = `${uid}-notes`;

  const selectedSubjectName = subjects.find((s) => s.id === subjectId)?.name || "";
  const selectedTeacherName = teachers.find((t) => t.id === teacherId)?.name || "";
  const subjectTeacherSummary = [selectedSubjectName, selectedTeacherName].filter(Boolean).join(" · ") || undefined;
  const eventTypeValue = formatEventTypeLabel(
    eventType,
    eventType === "CAMP" ? Number(price) || null : null,
    isEn,
  );

  return (
    <>
      <FormSection
        label={isEn ? "Event type & price" : "نوع الفعالية والسعر"}
        value={eventTypeValue}
        defaultOpen={Boolean((isEdit && hasEventTypeValue) || priceError)}
      >
        <div className="space-y-1">
          <span className={LABEL_CLS}>{isEn ? "Event type" : "نوع الفعالية"}</span>
          <EducationSegments<DemoDayEventType>
            label={isEn ? "Event type" : "نوع الفعالية"}
            value={eventType}
            onChange={onEventTypeChange}
            options={[
              { value: "DEMO", label: isEn ? "Free demo" : "ديمو مجاني" },
              { value: "WEBINAR", label: isEn ? "Webinar" : "ويبنار" },
              { value: "CAMP", label: isEn ? "Paid camp" : "كامب مدفوع" },
            ]}
          />
        </div>

        {eventType === "CAMP" ? (
          <div className="space-y-1">
            <label htmlFor={priceId} className={LABEL_CLS}>
              {isEn ? "Camp price (EGP)" : "سعر الكامب (ج.م)"} *
            </label>
            <input
              ref={priceRef}
              id={priceId}
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={price}
              onChange={(e) => onPriceChange(toAsciiDigits(e.target.value).replace(/[^\d.]/g, ""))}
              placeholder={isEn ? "e.g. 500" : "500"}
              className={`${FIELD_CLS} font-mono tabular-nums text-start`}
            />
            {priceError ? <p role="alert" className={ERROR_CLS}>{priceError}</p> : null}
          </div>
        ) : null}
      </FormSection>

      <FormSection
        label={isEn ? "Subject & teacher" : "المادة والمدرس"}
        value={subjectTeacherSummary}
        defaultOpen={isEdit && hasSubjectOrTeacher}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={subjectSelectId} className={LABEL_CLS}>
              {isEn ? "Subject" : "المادة"}
            </label>
            <select
              id={subjectSelectId}
              value={subjectId}
              onChange={(e) => onSubjectIdChange(e.target.value)}
              className={FIELD_CLS}
            >
              <option value="">{isEn ? "-- None --" : "-- بدون --"}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor={teacherSelectId} className={LABEL_CLS}>
              {isEn ? "Teacher" : "المدرس"}
            </label>
            <select
              id={teacherSelectId}
              value={teacherId}
              onChange={(e) => onTeacherIdChange(e.target.value)}
              className={FIELD_CLS}
            >
              <option value="">{isEn ? "-- None --" : "-- بدون --"}</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        </div>
      </FormSection>

      <FormSection
        label={isEn ? "Description" : "الوصف"}
        defaultOpen={isEdit && hasDescription}
      >
        <div className="space-y-1">
          <label htmlFor={descId} className={LABEL_CLS}>
            {isEn ? "Short description" : "وصف مختصر"}
          </label>
          <textarea
            id={descId}
            rows={2}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            className={TEXTAREA_CLS}
          />
        </div>
      </FormSection>

      <FormSection
        label={isEn ? "Notes" : "ملاحظات"}
        defaultOpen={isEdit && hasNotes}
      >
        <div className="space-y-1">
          <label htmlFor={notesId} className={LABEL_CLS}>
            {isEn ? "Internal notes" : "ملاحظات داخلية"}
          </label>
          <textarea
            id={notesId}
            rows={2}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            className={TEXTAREA_CLS}
          />
        </div>
      </FormSection>
    </>
  );
};
