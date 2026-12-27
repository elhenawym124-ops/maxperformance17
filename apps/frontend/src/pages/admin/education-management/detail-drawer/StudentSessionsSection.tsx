import React from "react";
import { Clock, Plus } from "lucide-react";
import type {
  EducationStudent,
  EducationSession,
} from "../types";
import { getSessionStatus } from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { formatSafeDateTime } from "./drawerUtils";

export interface StudentSessionsSectionProps {
  student: EducationStudent;
  studentSessions: EducationSession[];
  isEn: boolean;
  onClose: () => void;
  onConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  onOpenScheduleSession?: (prefill?: Partial<EducationSession>) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const StudentSessionsSection: React.FC<StudentSessionsSectionProps> = ({
  student,
  studentSessions,
  isEn,
  onClose,
  onConfirmSession,
  onOpenScheduleSession,
  onSelectDrawer,
}) => {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-primary" />
          {isEn ? "Sessions History" : "سجل وجدول الحصص"}
          <span className="text-muted-foreground font-mono text-[11px]">
            ({studentSessions.length})
          </span>
        </h4>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenScheduleSession?.({
              studentId: student.id,
            });
          }}
          className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          {isEn ? "Schedule" : "جدولة حصة جديدة"}
        </button>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
        {studentSessions.slice(0, 8).map((s) => {
          const { date, time } = formatSafeDateTime(s.scheduledAt, isEn);
          return (
            <div
              key={s.id}
              className="p-2.5 rounded-lg border border-border/60 bg-card text-xs space-y-1.5 hover:border-primary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSelectDrawer?.({ type: "session", id: s.id })
                  }
                  className={`${isEn ? "text-left" : "text-right"} hover:text-primary font-medium text-foreground truncate`}
                >
                  {s.subject?.name || (isEn ? "Subject" : "مادة دراسية")}
                  {s.topic ? ` - ${s.topic}` : ""}
                </button>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${
                    getSessionStatus(s.status, isEn).color
                  }`}
                >
                  {getSessionStatus(s.status, isEn).label}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                <span>
                  {date} {time}
                </span>
                <span>
                  {s.actualDuration || s.plannedDuration}{" "}
                  {isEn ? "min" : "دقيقة"}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[11px]">
                <span className="text-muted-foreground">
                  {isEn ? "Instructor: " : "المهندس: "}
                  <strong className="text-foreground">
                    {s.teacher?.name || "…"}
                  </strong>
                </span>

                {s.status === "SCHEDULED" && onConfirmSession && (
                  <button
                    type="button"
                    onClick={() => onConfirmSession(s.id)}
                    className="px-2 py-0.5 rounded bg-success/10 hover:bg-success/20 text-success dark:text-success border border-success/20 text-[10px] font-semibold"
                  >
                    {isEn ? "Confirm" : "تأكيد الحضور"}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {studentSessions.length === 0 && (
          <div className="p-4 rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground">
            {isEn ? "No sessions yet" : "لا توجد حصص مسجلة حتى الآن"}
          </div>
        )}
      </div>
    </div>
  );
};
