import React, { useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type {
  EducationSession,
  EducationTeacher,
  EducationSubject,
  EducationEnrollment,
  EducationStudent,
} from "./types";
import { EducationSegments } from "./EducationSegments";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import { SessionEnrollmentField } from "./forms/study/SessionEnrollmentField";
import { SessionReadOnlyView } from "./forms/study/SessionReadOnlyView";
import { formatSessionType, toLocalDatetimeInput } from "./forms/study/sessionHelpers";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface SessionModalProps {
  session?: Partial<EducationSession> | null;
  teachers: EducationTeacher[];
  subjects: EducationSubject[];
  enrollments: EducationEnrollment[];
  students: EducationStudent[];
  onClose: () => void;
  onSave: (d: Partial<EducationSession>) => Promise<void>;
}

type FieldErrors = {
  enrollmentId?: string;
  teacherId?: string;
  scheduledAt?: string;
};

export const SessionModal: React.FC<SessionModalProps> = ({
  session,
  teachers,
  enrollments,
  students,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const uid = useId();
  const isEdit = Boolean(session?.id);
  const isLocked = isEdit && session?.status !== "SCHEDULED";

  const initialEnrollment = useMemo(
    () => enrollments.find((e) => e.id === session?.enrollmentId) || null,
    [enrollments, session?.enrollmentId]
  );

  const [enrollmentId, setEnrollmentId] = useState(session?.enrollmentId || "");
  const [teacherId, setTeacherId] = useState(
    session?.teacherId || initialEnrollment?.teacherId || initialEnrollment?.teacher?.id || ""
  );
  const [sessionType, setSessionType] = useState<"PRIVATE" | "GROUP">(
    session?.sessionType === "GROUP" ||
      (!session?.sessionType &&
        (initialEnrollment?.package as { packageType?: string } | undefined)?.packageType === "GROUP")
      ? "GROUP"
      : "PRIVATE"
  );
  const [scheduledAt, setScheduledAt] = useState(() => toLocalDatetimeInput(session?.scheduledAt));
  const [plannedDuration, setPlannedDuration] = useState<string>(
    session?.plannedDuration ? String(session.plannedDuration) : "60"
  );
  const [topic, setTopic] = useState(session?.topic || "");
  const [notes, setNotes] = useState(session?.notes || "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const enrollmentSearchRef = useRef<HTMLInputElement>(null);
  const teacherRef = useRef<HTMLSelectElement>(null);
  const scheduledAtRef = useRef<HTMLInputElement>(null);

  const selectedEnrollment = useMemo(
    () => enrollments.find((e) => e.id === enrollmentId) || null,
    [enrollments, enrollmentId]
  );

  const teacherOptions = useMemo(
    () => teachers.filter((tc) => tc.isActive !== false || tc.id === teacherId),
    [teachers, teacherId]
  );

  const studentLabel = session?.groupName
    ? session.groupName
    : session?.student
    ? `${session.student.firstName} ${session.student.lastName || ""}`.trim()
    : selectedEnrollment?.student
    ? `${selectedEnrollment.student.firstName} ${selectedEnrollment.student.lastName || ""}`.trim()
    : "—";

  const packageLabel = selectedEnrollment?.package?.name || session?.subject?.name || "";
  const subscriptionText = packageLabel ? `${studentLabel} - ${packageLabel}` : studentLabel;

  if (isLocked) {
    return (
      <SessionReadOnlyView
        isEn={isEn}
        session={session}
        teachers={teachers}
        subscriptionText={subscriptionText}
        closeLabel={t("education.actions.close", isEn ? "Close" : "إغلاق")}
        onClose={onClose}
      />
    );
  }

  const handleSubmit = async () => {
    if (savingRef.current) return;
    setSubmitError(null);

    const nextErrors: FieldErrors = {};
    let firstInvalid: HTMLElement | null = null;

    if (!isEdit && !enrollmentId) {
      nextErrors.enrollmentId = isEn ? "Subscription is required" : "اختيار الاشتراك مطلوب";
      firstInvalid = firstInvalid || enrollmentSearchRef.current;
    }

    const resolvedTeacherId =
      teacherId || selectedEnrollment?.teacherId || selectedEnrollment?.teacher?.id || "";

    if (!resolvedTeacherId) {
      nextErrors.teacherId = isEn ? "Teacher is required" : "اختيار المدرس مطلوب";
      firstInvalid = firstInvalid || teacherRef.current;
    }

    if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
      nextErrors.scheduledAt = isEn ? "Valid date and time required" : "تاريخ ووقت الحصة غير صالح";
      firstInvalid = firstInvalid || scheduledAtRef.current;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      focusAndScroll(firstInvalid);
      return;
    }

    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const durationNum = Number(plannedDuration) || 60;
      // With its time zone: the server would read a bare time in its own.
      const when = new Date(scheduledAt).toISOString();
      if (isEdit) {
        await onSave({
          id: session!.id,
          teacherId: resolvedTeacherId,
          scheduledAt: when,
          plannedDuration: durationNum,
          topic: (topic.trim() || null) as unknown as string | undefined,
          notes: (notes.trim() || null) as unknown as string | undefined,
        });
      } else {
        await onSave({
          ...(session || {}),
          enrollmentId,
          teacherId: resolvedTeacherId,
          sessionType,
          scheduledAt: when,
          plannedDuration: durationNum,
          topic: topic.trim(),
          notes: notes.trim(),
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setSubmitError(message || (isEn ? "Failed to save session" : "تعذر حفظ الحصة"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEdit
    ? isEn ? "Edit session" : "تعديل حصة"
    : isEn ? "Add session" : "إضافة حصة";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>{saving ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...") : t("education.actions.save", isEn ? "Save" : "حفظ")}</span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        {submitError ? (
          <p role="alert" className={ERROR_CLS}>
            {submitError}
          </p>
        ) : null}

        {isEdit ? (
          <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Subscription" : "الاشتراك"}</dt>
              <dd className="text-end font-semibold text-foreground">{subscriptionText}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Type" : "النوع"}</dt>
              <dd className="font-semibold text-foreground">
                {formatSessionType(session?.sessionType, isEn)}
              </dd>
            </div>
          </dl>
        ) : (
          <SessionEnrollmentField
            isEn={isEn}
            inputId={`${uid}-enrollment`}
            enrollments={enrollments}
            students={students}
            selectedEnrollment={selectedEnrollment}
            onSelect={(enr) => {
              setEnrollmentId(enr.id);
              const nextTeacher = enr.teacherId || enr.teacher?.id || "";
              setTeacherId(nextTeacher);
              setErrors((p) => ({ ...p, enrollmentId: undefined, teacherId: undefined }));
            }}
            onClear={() => setEnrollmentId("")}
            error={errors.enrollmentId}
            searchInputRef={enrollmentSearchRef}
          />
        )}

        <div className="space-y-1">
          <label htmlFor={`${uid}-teacher`} className={LABEL_CLS}>
            {isEn ? "Teacher" : "المدرس"} *
          </label>
          <select
            ref={teacherRef}
            id={`${uid}-teacher`}
            className={FIELD_CLS}
            value={teacherId}
            onChange={(e) => {
              setTeacherId(e.target.value);
              if (errors.teacherId) setErrors((p) => ({ ...p, teacherId: undefined }));
            }}
          >
            <option value="">{isEn ? "Select teacher" : "اختر المدرس"}</option>
            {teacherOptions.map((tc) => (
              <option key={tc.id} value={tc.id}>
                {tc.name}
              </option>
            ))}
          </select>
          {errors.teacherId ? <p role="alert" className={ERROR_CLS}>{errors.teacherId}</p> : null}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2.5 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <div className="space-y-1">
            <label htmlFor={`${uid}-when`} className={LABEL_CLS}>
              {isEn ? "Date & time" : "التاريخ والوقت"} *
            </label>
            <input
              ref={scheduledAtRef} id={`${uid}-when`} type="datetime-local" dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`} value={scheduledAt}
              onChange={(e) => { setScheduledAt(e.target.value); if (errors.scheduledAt) setErrors((p) => ({ ...p, scheduledAt: undefined })); }}
            />
            {errors.scheduledAt ? <p role="alert" className={ERROR_CLS}>{errors.scheduledAt}</p> : null}
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-duration`} className={LABEL_CLS}>
              {isEn ? "Minutes" : "الدقائق"}
            </label>
            <input id={`${uid}-duration`} type="number" min={15} step={15} dir="ltr" className={`${FIELD_CLS} font-mono tabular-nums`} value={plannedDuration} onChange={(e) => setPlannedDuration(e.target.value)} />
          </div>
        </div>

        {!isEdit ? (
          <div className="space-y-1">
            <span className={LABEL_CLS}>{isEn ? "Type" : "النوع"}</span>
            <EducationSegments<"PRIVATE" | "GROUP">
              value={sessionType}
              onChange={setSessionType}
              label={isEn ? "Session type" : "نوع الحصة"}
              options={[
                { value: "PRIVATE", label: isEn ? "Private" : "حصة فردية" },
                { value: "GROUP", label: isEn ? "Group" : "مجموعة" },
              ]}
            />
          </div>
        ) : null}

        <FormSection
          label={isEn ? "Details" : "تفاصيل"}
          defaultOpen={Boolean(isEdit && (session?.topic || session?.notes))}
        >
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
