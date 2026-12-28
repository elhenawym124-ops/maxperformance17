import React from "react";
import type { TFunction } from "i18next";
import { BookOpen, CalendarPlus, Check, Clock, Pencil, Trash2, User, UserX, Users, X } from "lucide-react";
import type { EducationSession } from "./types";
import { CELL_CLS, getSessionStatus } from "./types";

export interface EducationSessionsListProps {
  sessions: EducationSession[];
  isEn: boolean;
  t: TFunction;
  onNavigateGroups: () => void;
  onConfirmSession: (id: string, actualDuration?: number) => Promise<void>;
  onMarkNoShow: (id: string) => Promise<void>;
  onCancelSession: (id: string) => Promise<void>;
  onCancelGroupSession: (session: { id: string; groupId?: string }) => Promise<void>;
  onScheduleMakeup?: (id: string) => void;
  onEditSession: (session: EducationSession) => void;
  onDeleteSession: (id: string) => Promise<void>;
}

const isGroupSession = (s: EducationSession) => s.sessionType === "GROUP";

const formatSessionDate = (scheduledAt: string, isEn: boolean) => {
  const d = new Date(scheduledAt);
  const locale = isEn ? "en-US" : "ar-EG";
  return `${d.toLocaleDateString(locale)} ${d.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

export const EducationSessionsList: React.FC<EducationSessionsListProps> = ({
  sessions,
  isEn,
  t,
  onNavigateGroups,
  onConfirmSession,
  onMarkNoShow,
  onCancelSession,
  onCancelGroupSession,
  onScheduleMakeup,
  onEditSession,
  onDeleteSession,
}) => {
  const renderStudentLabel = (s: EducationSession) => {
    if (isGroupSession(s)) {
      return (
        <>
          <Users className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{s.groupName || (isEn ? "Group session" : "حصة مجموعة")}</span>
          {s.room ? (
            <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
              {s.room}
            </span>
          ) : null}
        </>
      );
    }

    return (
      <>
        <span className="truncate">
          {s.student ? `${s.student.firstName} ${s.student.lastName || ""}` : "…"}
        </span>
        {s.student?.code ? (
          <span
            className="shrink-0 rounded border border-primary/20 bg-primary/10 px-1 py-0.5 font-mono text-[10px] text-primary"
            dir="ltr"
          >
            #{s.student.code}
          </span>
        ) : null}
        {s.sessionType === "PRIVATE" ? (
          <span className="shrink-0 rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
            {isEn ? "Private" : "فردية"}
          </span>
        ) : null}
      </>
    );
  };

  return (
    <>
      <div className="divide-y divide-border/70 sm:hidden">
        {sessions.map((s) => {
          const status = getSessionStatus(s.status, isEn);
          const group = isGroupSession(s);
          return (
            <div key={s.id} className="space-y-2 px-3 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                    {renderStudentLabel(s)}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <User className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{s.teacher?.name || (isEn ? "Unassigned teacher" : "مدرس غير محدد")}</span>
                  </div>
                  {group ? (
                    <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                      <span className="rounded border border-success/20 bg-success/10 px-1.5 py-0.5 text-success">
                        {isEn ? "Present" : "حاضر"}{" "}
                        <span className="font-mono tabular-nums">{s.presentCount || 0}</span>
                      </span>
                      <span className="rounded border border-destructive/20 bg-destructive/10 px-1.5 py-0.5 text-destructive">
                        {isEn ? "Absent" : "غائب"}{" "}
                        <span className="font-mono tabular-nums">{s.absentCount || 0}</span>
                      </span>
                    </div>
                  ) : null}
                </div>
                <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${status.color}`}>
                  {status.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{formatSessionDate(s.scheduledAt, isEn)}</span>
                </div>
                <span className="rounded-md bg-muted/60 px-2 py-0.5 text-[11px] text-foreground">
                  <span className="font-mono tabular-nums">{s.actualDuration || s.plannedDuration}</span>{" "}
                  {isEn ? "min" : "دقيقة"}
                </span>
              </div>

              {s.subject?.name ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                    <BookOpen className="h-3 w-3" aria-hidden="true" />
                    {s.subject.name}
                  </span>
                  {s.topic ? (
                    <span className="truncate text-[11px] text-muted-foreground">({s.topic})</span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                {group ? (
                  <>
                    <button
                      type="button"
                      onClick={onNavigateGroups}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {isEn ? "Log attendance" : "تسجيل الحضور"}
                    </button>
                    {s.status === "SCHEDULED" ? (
                      <button
                        type="button"
                        onClick={() => onCancelGroupSession({ id: s.id, groupId: s.groupId })}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-destructive/20 bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
                        aria-label={isEn ? "Cancel this session" : "إلغاء هذه الحصة"}
                        title={isEn ? "Cancel this session" : "إلغاء هذه الحصة"}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEn ? "Cancel" : "إلغاء"}
                      </button>
                    ) : null}
                  </>
                ) : (
                  <>
                    {s.status === "SCHEDULED" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onConfirmSession(s.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-success/20 bg-success/10 px-2.5 py-1 text-xs font-medium text-success transition-colors hover:bg-success/20"
                          aria-label={String(t("education.dashboard.confirmSession", isEn ? "Confirm attendance" : "تأكيد الحضور"))}
                          title={String(t("education.dashboard.confirmSession", isEn ? "Confirm attendance" : "تأكيد الحضور"))}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("education.actions.confirm", isEn ? "Confirm" : "تأكيد")}
                        </button>
                        <button
                          type="button"
                          onClick={() => onMarkNoShow(s.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-warning/20 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning transition-colors hover:bg-warning/20"
                          aria-label={isEn ? "Mark no-show" : "تسجيل غياب الطالب"}
                          title={isEn ? "Mark no-show" : "تسجيل غياب الطالب"}
                        >
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          {isEn ? "No-show" : "غياب"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onCancelSession(s.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-destructive/20 bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
                          aria-label={String(t("education.dashboard.cancelSession", isEn ? "Cancel session" : "إلغاء الحصة"))}
                          title={String(t("education.dashboard.cancelSession", isEn ? "Cancel session" : "إلغاء الحصة"))}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
                        </button>
                      </>
                    ) : null}
                    {s.status === "CONFIRMED" && typeof onScheduleMakeup === "function" ? (
                      <button
                        type="button"
                        onClick={() => onScheduleMakeup(s.id)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEn ? "Make-up" : "تعويض"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onEditSession(s)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border/70 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label={String(t("education.actions.edit", isEn ? "Edit" : "تعديل"))}
                      title={String(t("education.actions.edit", isEn ? "Edit" : "تعديل"))}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("education.actions.edit", isEn ? "Edit" : "تعديل")}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(s.id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border/70 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      aria-label={isEn ? "Delete session" : "حذف الحصة"}
                      title={isEn ? "Delete session" : "حذف الحصة"}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {isEn ? "Delete" : "حذف"}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[700px]">
          <thead>
            <tr className="border-b border-border/70 bg-muted/40 text-xs text-muted-foreground">
              {[
                t("education.enrollments.student", isEn ? "Student" : "الطالب"),
                t("education.enrollments.teacher", isEn ? "Teacher" : "المدرس"),
                t("education.enrollments.subject", isEn ? "Subject" : "المادة"),
                t("education.sessions.dateAndTime", isEn ? "Date & Time" : "التاريخ والوقت"),
                t("education.sessions.plannedDuration", isEn ? "Duration" : "المدة"),
                t("education.subjects.status", isEn ? "Status" : "الحالة"),
                "",
              ].map((h, i) => (
                <th key={i} className={`${i === 6 ? "text-end" : "text-start"} px-4 py-3 font-semibold`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {sessions.map((s) => {
              const status = getSessionStatus(s.status, isEn);
              const group = isGroupSession(s);
              return (
                <tr key={s.id} className="transition-colors hover:bg-muted/30">
                  <td className={`${CELL_CLS} font-medium text-foreground`}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderStudentLabel(s)}
                      {group ? (
                        <>
                          <span className="rounded border border-success/20 bg-success/10 px-1 py-0.5 text-[10px] text-success">
                            {isEn ? "P" : "حاضر"}{" "}
                            <span className="font-mono tabular-nums">{s.presentCount || 0}</span>
                          </span>
                          <span className="rounded border border-destructive/20 bg-destructive/10 px-1 py-0.5 text-[10px] text-destructive">
                            {isEn ? "A" : "غائب"}{" "}
                            <span className="font-mono tabular-nums">{s.absentCount || 0}</span>
                          </span>
                        </>
                      ) : null}
                    </div>
                  </td>
                  <td className={`${CELL_CLS} text-muted-foreground`}>{s.teacher?.name || "…"}</td>
                  <td className={`${CELL_CLS} text-muted-foreground`}>{s.subject?.name || "…"}</td>
                  <td className={`${CELL_CLS} font-mono tabular-nums text-muted-foreground`}>
                    {formatSessionDate(s.scheduledAt, isEn)}
                  </td>
                  <td className={`${CELL_CLS} text-foreground`}>
                    <span className="font-mono tabular-nums">{s.actualDuration || s.plannedDuration}</span>{" "}
                    {isEn ? "min" : "دقيقة"}
                  </td>
                  <td className={CELL_CLS}>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${status.color}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className={CELL_CLS}>
                    <div className="flex items-center justify-end gap-1">
                      {group ? (
                        <>
                          <button
                            type="button"
                            onClick={onNavigateGroups}
                            className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary/10"
                            aria-label={isEn ? "Log attendance" : "تسجيل الحضور"}
                            title={isEn ? "Log attendance" : "تسجيل الحضور"}
                          >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          {s.status === "SCHEDULED" ? (
                            <button
                              type="button"
                              onClick={() => onCancelGroupSession({ id: s.id, groupId: s.groupId })}
                              className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive/10"
                              aria-label={isEn ? "Cancel this session" : "إلغاء هذه الحصة"}
                              title={isEn ? "Cancel this session" : "إلغاء هذه الحصة"}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {s.status === "SCHEDULED" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onConfirmSession(s.id)}
                                className="rounded-md p-1.5 text-success transition-colors hover:bg-success/10"
                                aria-label={String(t("education.dashboard.confirmSession", isEn ? "Confirm attendance" : "تأكيد الحضور"))}
                                title={String(t("education.dashboard.confirmSession", isEn ? "Confirm attendance" : "تأكيد الحضور"))}
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMarkNoShow(s.id)}
                                className="rounded-md p-1.5 text-warning transition-colors hover:bg-warning/10"
                                aria-label={isEn ? "Mark no-show" : "تسجيل غياب الطالب"}
                                title={isEn ? "Mark no-show" : "تسجيل غياب الطالب"}
                              >
                                <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancelSession(s.id)}
                                className="rounded-md p-1.5 text-destructive transition-colors hover:bg-destructive/10"
                                aria-label={String(t("education.dashboard.cancelSession", isEn ? "Cancel session" : "إلغاء الحصة"))}
                                title={String(t("education.dashboard.cancelSession", isEn ? "Cancel session" : "إلغاء الحصة"))}
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : null}
                          {s.status === "CONFIRMED" && typeof onScheduleMakeup === "function" ? (
                            <button
                              type="button"
                              onClick={() => onScheduleMakeup(s.id)}
                              className="rounded-md p-1.5 text-primary transition-colors hover:bg-primary/10"
                              aria-label={isEn ? "Schedule make-up" : "حصة تعويض"}
                              title={isEn ? "Schedule make-up" : "حصة تعويض"}
                            >
                              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onEditSession(s)}
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            aria-label={String(t("education.actions.edit", isEn ? "Edit details" : "تفاصيل"))}
                            title={String(t("education.actions.edit", isEn ? "Edit details" : "تفاصيل"))}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSession(s.id)}
                            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            aria-label={isEn ? "Delete session" : "حذف الحصة"}
                            title={isEn ? "Delete session" : "حذف الحصة"}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
