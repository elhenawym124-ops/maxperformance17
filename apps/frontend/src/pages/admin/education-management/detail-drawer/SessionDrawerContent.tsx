import React from "react";
import {
  Calendar,
  CheckCircle2,
  XCircle,
  Pencil,
} from "lucide-react";
import type { EducationSession } from "../types";
import { getSessionStatus } from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { formatSafeDateTime } from "./drawerUtils";

export interface SessionDrawerContentProps {
  session: EducationSession | undefined;
  isEn: boolean;
  onClose: () => void;
  onConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  onCancelSession?: (id: string) => Promise<void>;
  onOpenEditSession?: (session: EducationSession) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const SessionDrawerContent: React.FC<SessionDrawerContentProps> = ({
  session,
  isEn,
  onClose,
  onConfirmSession,
  onCancelSession,
  onOpenEditSession,
  onSelectDrawer,
}) => {
  if (!session) {
    return (
      <div className="p-6 text-center text-muted-foreground text-xs">
        {isEn ? "Session not found" : "تعذر العثور على بيانات الحصة"}
      </div>
    );
  }

  const { date, time } = formatSafeDateTime(session.scheduledAt, isEn);
  const student = session.student;
  const teacher = session.teacher;

  return (
    <div className="space-y-5">
      {/* Status Header */}
      <div className="bg-muted/40 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold border ${
              getSessionStatus(session.status, isEn).color
            }`}
          >
            {getSessionStatus(session.status, isEn).label}
          </span>
          <span className="text-xs text-muted-foreground">
            {session.actualDuration || session.plannedDuration}{" "}
            {isEn ? "minutes" : "دقيقة"}
          </span>
        </div>

        <div className="space-y-1">
          <h3 className="font-bold text-base text-foreground">
            {session.subject?.name || (isEn ? "Subject" : "مادة دراسية")}
          </h3>
          {session.topic && (
            <p className="text-xs text-muted-foreground">{session.topic}</p>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground pt-2 border-t border-border/50">
          <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>
            {date} {time}
          </span>
        </div>
      </div>

      {/* Student Info Card */}
      <div className="p-3.5 rounded-xl bg-muted/40 space-y-2">
        <div className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
          <span>{isEn ? "Student" : "الطالب"}</span>
          {session.studentId && (
            <button
              type="button"
              onClick={() =>
                onSelectDrawer?.({
                  type: "student",
                  id: session.studentId,
                })
              }
              className="text-primary hover:underline"
            >
              {isEn ? "View Profile" : "عرض الملف"}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between">
          <div className="font-bold text-sm text-foreground">
            {student
              ? `${student.firstName} ${student.lastName || ""}`
              : "…"}
          </div>
        </div>
      </div>

      {/* Teacher Info Card */}
      <div className="p-3.5 rounded-xl bg-muted/40 space-y-2">
        <div className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
          <span>{isEn ? "Instructor" : "المهندس"}</span>
          {session.teacherId && (
            <button
              type="button"
              onClick={() =>
                onSelectDrawer?.({
                  type: "teacher",
                  id: session.teacherId,
                })
              }
              className="text-primary hover:underline"
            >
              {isEn ? "View Profile" : "عرض الملف"}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between">
          <div className="font-bold text-sm text-foreground">
            {teacher?.name || (isEn ? "Unassigned Instructor" : "مهندس غير محدد")}
          </div>
        </div>
      </div>

      {/* Session Notes */}
      {session.notes && (
        <div className="p-3.5 rounded-xl bg-muted/40 space-y-1">
          <div className="text-[11px] font-semibold text-muted-foreground">
            {isEn ? "Session Notes" : "ملاحظات الحصة"}
          </div>
          <p className="text-xs text-foreground leading-relaxed">
            {session.notes}
          </p>
        </div>
      )}

      {/* Direct Actions */}
      <div className="space-y-2 pt-2 border-t border-border/70">
        {session.status === "SCHEDULED" && (
          <>
            <button
              type="button"
              onClick={async () => {
                if (onConfirmSession) {
                  await onConfirmSession(session.id);
                  onClose();
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isEn ? "Confirm Attendance & Complete" : "تأكيد الحضور وإتمام الحصة"}
            </button>

            <button
              type="button"
              onClick={async () => {
                if (onCancelSession) {
                  await onCancelSession(session.id);
                  onClose();
                }
              }}
              className="w-full py-2 px-4 rounded-xl bg-destructive/10 hover:bg-destructive/20 text-destructive dark:text-destructive border border-destructive/20 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <XCircle className="w-4 h-4" />
              {isEn ? "Cancel Session" : "إلغاء الحصة"}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenEditSession?.(session);
          }}
          className="w-full py-2 px-4 rounded-xl border border-border/80 bg-background hover:bg-muted font-semibold text-xs text-foreground inline-flex items-center justify-center gap-2"
        >
          <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
          {isEn ? "Edit Session Data" : "تعديل تفاصيل الحصة"}
        </button>
      </div>
    </div>
  );
};
