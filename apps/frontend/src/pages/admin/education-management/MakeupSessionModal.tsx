import React, { useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationSession, EducationTeacher } from "./types";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import { toLocalDatetimeInput } from "./forms/study/sessionHelpers";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface MakeupSessionModalProps {
  session: Partial<EducationSession>;
  teachers: EducationTeacher[];
  onClose: () => void;
  /** Returns an error message on failure, or null on success. */
  onSave: (payload: {
    scheduledAt: string;
    plannedDuration?: number;
    teacherId?: string;
    topic?: string;
    notes?: string;
  }) => Promise<string | null>;
}

export const MakeupSessionModal: React.FC<MakeupSessionModalProps> = ({
  session,
  teachers,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const uid = useId();

  const [scheduledAt, setScheduledAt] = useState(() => toLocalDatetimeInput());
  const [plannedDuration, setPlannedDuration] = useState(
    String(session.actualDuration || session.plannedDuration || 60)
  );
  const [teacherId, setTeacherId] = useState(session.teacherId || session.teacher?.id || "");
  const [topic, setTopic] = useState(session.topic || "");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const savingRef = useRef(false);
  const scheduledAtRef = useRef<HTMLInputElement>(null);

  const studentLabel = session.student
    ? `${session.student.firstName} ${session.student.lastName || ""}`.trim()
    : session.groupName || (isEn ? "Session" : "حصة");

  const activeTeachers = useMemo(
    () => teachers.filter((teacher) => teacher.isActive !== false || teacher.id === teacherId),
    [teachers, teacherId]
  );

  const handleSubmit = async () => {
    if (savingRef.current) return;
    setDateError(null);
    setSubmitError(null);

    const parsed = new Date(scheduledAt);
    if (!scheduledAt || Number.isNaN(parsed.getTime())) {
      setDateError(isEn ? "Pick a valid date and time" : "اختر تاريخ ووقت صحيحين");
      focusAndScroll(scheduledAtRef.current);
      return;
    }
    if (parsed.getTime() < Date.now() - 60 * 1000) {
      setDateError(isEn ? "Make-up session must be in the future" : "موعد التعويض يجب أن يكون في المستقبل");
      focusAndScroll(scheduledAtRef.current);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const message = await onSave({
        scheduledAt: parsed.toISOString(),
        plannedDuration: Number(plannedDuration) || undefined,
        teacherId: teacherId || undefined,
        topic: topic.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      if (message) setSubmitError(message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setSubmitError(msg || (isEn ? "Failed to schedule make-up" : "تعذر حفظ حصة التعويض"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEn ? "Add make-up session" : "إضافة حصة تعويض";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.actions.save", isEn ? "Save" : "حفظ")}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">{isEn ? "Student" : "الطالب"}</dt>
            <dd className="font-semibold text-foreground">{studentLabel}</dd>
          </div>
        </dl>

        {submitError ? (
          <p role="alert" className={ERROR_CLS}>
            {submitError}
          </p>
        ) : null}

        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2.5 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <div className="space-y-1">
            <label htmlFor={`${uid}-when`} className={LABEL_CLS}>
              {isEn ? "Date & time" : "التاريخ والوقت"} *
            </label>
            <input
              ref={scheduledAtRef}
              id={`${uid}-when`}
              type="datetime-local"
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={scheduledAt}
              onChange={(e) => {
                setScheduledAt(e.target.value);
                if (dateError) setDateError(null);
              }}
            />
            {dateError ? <p role="alert" className={ERROR_CLS}>{dateError}</p> : null}
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-duration`} className={LABEL_CLS}>
              {isEn ? "Minutes" : "الدقائق"}
            </label>
            <input
              id={`${uid}-duration`}
              type="number"
              min={15}
              max={300}
              step={15}
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={plannedDuration}
              onChange={(e) => setPlannedDuration(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor={`${uid}-teacher`} className={LABEL_CLS}>
            {isEn ? "Teacher" : "المدرس"}
          </label>
          <select
            id={`${uid}-teacher`}
            className={FIELD_CLS}
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
          >
            <option value="">{isEn ? "Same teacher as original session" : "نفس مدرس الحصة الأصلية"}</option>
            {activeTeachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.name}
              </option>
            ))}
          </select>
        </div>

        <FormSection label={isEn ? "Details" : "تفاصيل"} value={topic.trim() || undefined}>
          <div className="space-y-1">
            <label htmlFor={`${uid}-topic`} className={LABEL_CLS}>
              {isEn ? "Topic" : "الموضوع"}
            </label>
            <input
              id={`${uid}-topic`}
              type="text"
              className={FIELD_CLS}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-notes`} className={LABEL_CLS}>
              {isEn ? "Notes" : "ملاحظات"}
            </label>
            <textarea
              id={`${uid}-notes`}
              rows={2}
              className={TEXTAREA_CLS}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};

export default MakeupSessionModal;
