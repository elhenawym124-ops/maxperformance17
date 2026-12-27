import React from "react";
import { useTranslation } from "react-i18next";
import {
  X,
  Clock,
  User,
  BookOpen,
  Calendar as CalendarIcon,
  Pencil,
  Check,
  GraduationCap,
  Loader2,
  Users,
} from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalTimeStr, type StatusConfigMap } from "./calendarUtils";

export interface CalendarSessionDetailModalProps {
  isEn: boolean;
  selectedSession: EducationSession;
  setSelectedSession: React.Dispatch<React.SetStateAction<EducationSession | null>>;
  STATUS_CONFIG: StatusConfigMap;
  actionLoading: string | null;
  handleConfirmSession: (id: string, actualDuration?: number) => Promise<void>;
  handleCancelSession: (id: string) => Promise<void>;
  setSessionModal: React.Dispatch<React.SetStateAction<Partial<EducationSession> | null | undefined>>;
}

export const CalendarSessionDetailModal: React.FC<CalendarSessionDetailModalProps> = ({
  isEn, selectedSession, setSelectedSession, STATUS_CONFIG, actionLoading,
  handleConfirmSession, handleCancelSession, setSessionModal,
}) => {
  const { t } = useTranslation();
  return (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedSession(null)}
        >
          <div
            className="bg-card border border-border/80 rounded-xl shadow-2xl p-4 sm:p-6 max-w-md w-full mx-auto space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border/80">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">{t("education.calendar.sessionDetailsTitle", isEn ? "Session Details & Actions" : "تفاصيل وإجراءات الحصة")}</h3>
                  <span className="text-[11px] text-muted-foreground font-mono">
                    ID: {selectedSession.id.slice(0, 8)}...
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {/* Student or Group Class */}
              <div className="flex items-center gap-3 p-3 bg-muted/30 border border-border/60 rounded-xl">
                {selectedSession.sessionType === "GROUP" ? (
                  <Users className="w-5 h-5 text-primary flex-shrink-0" />
                ) : (
                  <User className="w-5 h-5 text-primary flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground text-xs truncate">
                    {selectedSession.sessionType === "GROUP"
                      ? selectedSession.groupName
                      : `${selectedSession.student?.firstName || ""} ${selectedSession.student?.lastName || ""}`.trim() || (isEn ? "Student" : "طالب")}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {selectedSession.sessionType === "GROUP"
                      ? (isEn ? `Group Class ${selectedSession.room ? `(${selectedSession.room})` : ""}` : `مجموعة دراسية ${selectedSession.room ? `(قاعة: ${selectedSession.room})` : ""}`)
                      : t("education.calendar.enrolledStudent", isEn ? "Enrolled Student" : "الطالب المقيد")}
                  </p>
                </div>
              </div>

              {/* Teacher */}
              <div className="flex items-center gap-3 p-3 bg-muted/30 border border-border/60 rounded-xl">
                <GraduationCap className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-foreground text-xs">
                    {selectedSession.teacher?.name || (isEn ? "Unspecified Instructor" : "مهندس غير محدد")}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{t("education.calendar.assignedTeacher", isEn ? "Assigned Instructor" : "المدرس / المهندس المسؤول")}</p>
                </div>
              </div>

              {/* Subject */}
              <div className="flex items-center gap-3 p-3 bg-muted/30 border border-border/60 rounded-xl">
                <BookOpen className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-foreground text-xs">
                    {selectedSession.subject?.name || (isEn ? "Unspecified Subject" : "مادة غير محددة")}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{t("education.calendar.subject", isEn ? "Academic Subject" : "المادة الدراسية")}</p>
                </div>
              </div>

              {/* Timing */}
              <div className="flex items-center gap-3 p-3 bg-muted/30 border border-border/60 rounded-xl">
                <Clock className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-foreground text-xs font-mono tabular-nums">
                    {new Date(selectedSession.scheduledAt).toLocaleDateString("ar-EG", {
                      weekday: "long",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}{" "}
                    - {isEn ? "at" : "الساعة"} {toLocalTimeStr(selectedSession.scheduledAt)}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                    {t("education.calendar.durationLabel", isEn ? "Duration:" : "المدة المحددة:")} {selectedSession.actualDuration || selectedSession.plannedDuration} {t("education.calendar.minutes", isEn ? "minutes" : "دقيقة")}
                  </p>
                </div>
              </div>

              {/* Status */}
              <div className="flex justify-between items-center p-3 rounded-xl border border-border/60 bg-card">
                <span className="text-muted-foreground font-medium">{t("education.calendar.currentStatus", isEn ? "Current Session Status" : "حالة الحصة الحالية")}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    STATUS_CONFIG[selectedSession.status]?.badge || ""
                  }`}
                >
                  {STATUS_CONFIG[selectedSession.status]?.label || selectedSession.status}
                </span>
              </div>

              {/* Topic & Notes */}
              {selectedSession.topic && (
                <div className="p-3 bg-muted/30 border border-border/60 rounded-xl">
                  <p className="text-[11px] text-muted-foreground mb-1">{t("education.calendar.lessonTopic", isEn ? "Lesson Topic" : "موضوع الدرس")}</p>
                  <p className="font-medium text-foreground text-xs">{selectedSession.topic}</p>
                </div>
              )}

              {selectedSession.notes && (
                <div className="p-3 bg-muted/30 border border-border/60 rounded-xl">
                  <p className="text-[11px] text-muted-foreground mb-1">{t("education.calendar.additionalNotes", isEn ? "Additional Notes" : "ملاحظات إضافية")}</p>
                  <p className="text-foreground text-xs">{selectedSession.notes}</p>
                </div>
              )}
            </div>

            {/* Operational Actions Buttons */}
            <div className="pt-3 border-t border-border/80 flex flex-wrap gap-2 items-center justify-between">
              <div className="flex items-center gap-1.5 flex-wrap">
                {selectedSession.status === "SCHEDULED" && (
                  <button
                    type="button"
                    disabled={actionLoading === selectedSession.id}
                    onClick={() => handleConfirmSession(selectedSession.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-success text-white rounded-lg text-xs font-semibold hover:bg-success shadow-xs"
                  >
                    {actionLoading === selectedSession.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    {t("education.calendar.confirmAttendance", isEn ? "Confirm Attendance" : "تأكيد الحضور")}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const toEdit = { ...selectedSession };
                    setSelectedSession(null);
                    setSessionModal(toEdit);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-card border border-border/80 text-foreground hover:bg-muted rounded-lg text-xs font-semibold shadow-xs"
                >
                  <Pencil className="w-3.5 h-3.5 text-primary" />
                  {t("education.calendar.reschedule", isEn ? "Edit Schedule" : "تعديل الموعد")}
                </button>

                {selectedSession.status !== "CANCELLED" && (
                  <button
                    type="button"
                    disabled={actionLoading === selectedSession.id}
                    onClick={() => handleCancelSession(selectedSession.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 rounded-lg text-xs font-medium"
                  >
                    {actionLoading === selectedSession.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <X className="w-3.5 h-3.5" />
                    )}
                    {isEn ? "Cancel" : "إلغاء"}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="px-3 py-1.5 bg-muted text-foreground text-xs font-medium rounded-lg hover:bg-muted/80"
              >
                {isEn ? "Close" : "إغلاق"}
              </button>
            </div>
          </div>
        </div>
  );
};
