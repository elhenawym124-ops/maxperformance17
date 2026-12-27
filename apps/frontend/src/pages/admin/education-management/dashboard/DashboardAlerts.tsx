import React from "react";
import { AlertTriangle, GraduationCap, Clock } from "lucide-react";
import type { EducationEnrollment, EducationSession } from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface DashboardAlertsProps {
  isEn: boolean;
  lowHoursEnrollments: EducationEnrollment[];
  unassignedEnrollments: EducationEnrollment[];
  overdueSessions: EducationSession[];
  setActiveDrawer: (target: DrawerTarget | null) => void;
  setEnrollmentModal?: (e: Partial<EducationEnrollment> | null | undefined) => void;
  handleConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
}

export const DashboardAlerts: React.FC<DashboardAlertsProps> = ({
  isEn,
  lowHoursEnrollments,
  unassignedEnrollments,
  overdueSessions,
  setActiveDrawer,
  setEnrollmentModal,
  handleConfirmSession,
}) => {
  return (
    <>
      {/* 3. Actionable Smart Alerts Bar */}
      {(lowHoursEnrollments.length > 0 ||
        unassignedEnrollments.length > 0 ||
        overdueSessions.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Low Hours Alert */}
          {lowHoursEnrollments.length > 0 && (
            <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-destructive dark:text-destructive flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
                  {isEn
                    ? "Low Hours Balance (< 2h)"
                    : "باقات قاربت على النفاد (أقل من ساعتين)"}
                </span>
                <span className="font-mono text-xs font-bold bg-destructive/20 text-destructive dark:text-destructive px-2 py-0.5 rounded-full">
                  {lowHoursEnrollments.length}
                </span>
              </div>
              <div className="space-y-1.5 pt-1">
                {lowHoursEnrollments.slice(0, 3).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-background/80 text-xs border border-destructive/20"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setActiveDrawer({
                          type: "student",
                          id: e.studentId,
                        })
                      }
                      className="font-medium text-foreground hover:text-primary hover:underline truncate"
                    >
                      {e.student
                        ? `${e.student.firstName} ${e.student.lastName || ""}`
                        : (isEn ? "Student" : "طالب")}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-bold text-destructive dark:text-destructive text-[11px]">
                        {e.remainingHours} {isEn ? "hrs" : "س"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDrawer(null);
                          setEnrollmentModal?.({ studentId: e.studentId });
                        }}
                        className="px-2 py-0.5 bg-destructive hover:bg-destructive text-white rounded text-[10px] font-semibold"
                      >
                        {isEn ? "Renew" : "تجديد"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unassigned Instructors Alert */}
          {unassignedEnrollments.length > 0 && (
            <div className="bg-warning/10 border border-warning/20 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-warning dark:text-warning flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-warning shrink-0" />
                  {isEn ? "Unassigned Instructors" : "اشتراكات بدون مدرس"}
                </span>
                <span className="font-mono text-xs font-bold bg-warning/20 text-warning dark:text-warning px-2 py-0.5 rounded-full">
                  {unassignedEnrollments.length}
                </span>
              </div>
              <div className="space-y-1.5 pt-1">
                {unassignedEnrollments.slice(0, 3).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-background/80 text-xs border border-warning/20"
                  >
                    <span className="font-medium text-foreground truncate">
                      {e.student
                        ? `${e.student.firstName} ${e.student.lastName || ""}`
                        : (isEn ? "Student" : "طالب")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDrawer(null);
                        setEnrollmentModal?.(e);
                      }}
                      className="px-2 py-0.5 bg-warning hover:bg-warning text-white rounded text-[10px] font-semibold shrink-0"
                    >
                      {isEn ? "Assign Instructor" : "تعيين مدرس"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Overdue / Need Confirmation Alert */}
          {overdueSessions.length > 0 && (
            <div className="bg-info/10 border border-info/20 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-info dark:text-info flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-info shrink-0" />
                  {isEn
                    ? "Pending Confirmation"
                    : "حصص بحاجة لتأكيد الحضور"}
                </span>
                <span className="font-mono text-xs font-bold bg-info/20 text-info dark:text-info px-2 py-0.5 rounded-full">
                  {overdueSessions.length}
                </span>
              </div>
              <div className="space-y-1.5 pt-1">
                {overdueSessions.slice(0, 3).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-background/80 text-xs border border-info/20"
                  >
                    <span className="font-medium text-foreground truncate">
                      {s.student?.firstName} • {s.subject?.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleConfirmSession?.(s.id)}
                      className="px-2 py-0.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-[10px] font-semibold shrink-0"
                    >
                      {isEn ? "Confirm" : "تأكيد"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
