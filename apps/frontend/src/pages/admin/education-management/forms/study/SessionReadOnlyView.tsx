import React from "react";
import type { EducationSession, EducationTeacher } from "../../types";
import { FormSheet } from "../FormSheet";
import { BTN_SECONDARY_CLS } from "../fieldStyles";
import { formatSessionStatus, formatSessionType, formatSessionWhen } from "./sessionHelpers";

export interface SessionReadOnlyViewProps {
  isEn: boolean;
  session?: Partial<EducationSession> | null;
  teachers: EducationTeacher[];
  subscriptionText: string;
  closeLabel: string;
  onClose: () => void;
}

export const SessionReadOnlyView: React.FC<SessionReadOnlyViewProps> = ({
  isEn,
  session,
  teachers,
  subscriptionText,
  closeLabel,
  onClose,
}) => {
  const durationVal = session?.actualDuration || session?.plannedDuration || 60;
  const teacherName =
    session?.teacher?.name || teachers.find((tc) => tc.id === session?.teacherId)?.name || "—";

  const footer = (
    <div className="flex items-center justify-end">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {closeLabel}
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Session details" : "تفاصيل الحصة"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Status" : "الحالة"}</dt>
          <dd className="font-semibold text-foreground">
            {formatSessionStatus(session?.status || "", isEn)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Type" : "النوع"}</dt>
          <dd className="font-semibold text-foreground">
            {formatSessionType(session?.sessionType, isEn)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Subscription" : "الاشتراك"}</dt>
          <dd className="text-end font-semibold text-foreground">{subscriptionText}</dd>
        </div>
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Teacher" : "المدرس"}</dt>
          <dd className="font-semibold text-foreground">{teacherName}</dd>
        </div>
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Date & time" : "التاريخ والوقت"}</dt>
          <dd className="font-mono font-semibold text-foreground tabular-nums" dir="ltr">
            {formatSessionWhen(session?.scheduledAt)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 py-2.5">
          <dt className="text-muted-foreground">{isEn ? "Duration" : "المدة"}</dt>
          <dd className="font-semibold text-foreground">
            <span className="font-mono tabular-nums" dir="ltr">{durationVal}</span>{" "}
            {isEn ? "min" : "دقيقة"}
          </dd>
        </div>
        {session?.topic ? (
          <div className="flex items-start justify-between gap-2 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{isEn ? "Topic" : "الموضوع"}</dt>
            <dd className="text-end text-foreground">{session.topic}</dd>
          </div>
        ) : null}
        {session?.notes ? (
          <div className="flex items-start justify-between gap-2 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{isEn ? "Notes" : "ملاحظات"}</dt>
            <dd className="text-end text-foreground">{session.notes}</dd>
          </div>
        ) : null}
      </dl>
    </FormSheet>
  );
};
