import React from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays, X, BookOpen, User, Plus } from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalDateStr, toLocalTimeStr, type DayOverviewDate, type StatusConfigMap } from "./calendarUtils";

export interface CalendarDayModalProps {
  isEn: boolean;
  dayOverviewDate: DayOverviewDate;
  setDayOverviewDate: React.Dispatch<React.SetStateAction<DayOverviewDate | null>>;
  filteredSessions: EducationSession[];
  STATUS_CONFIG: StatusConfigMap;
  actionLoading: string | null;
  handleConfirmSession: (id: string, actualDuration?: number) => Promise<void>;
  setSelectedSession: React.Dispatch<React.SetStateAction<EducationSession | null>>;
  openAddSessionForDate: (dateStr: string) => void;
}

export const CalendarDayModal: React.FC<CalendarDayModalProps> = ({
  isEn, dayOverviewDate, setDayOverviewDate, filteredSessions, STATUS_CONFIG,
  actionLoading, handleConfirmSession, setSelectedSession, openAddSessionForDate,
}) => {
  const { t } = useTranslation();
  return (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => setDayOverviewDate(null)}
        >
          <div
            className="bg-card border border-border/80 rounded-xl shadow-2xl p-4 sm:p-5 max-w-lg w-full mx-auto space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border/80">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {t("education.calendar.daySessionsTitle", isEn ? "Sessions on" : "حصص يوم")} {dayOverviewDate.dayName}
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {dayOverviewDate.dateStr}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDayOverviewDate(null)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List of sessions for this day */}
            <div className="space-y-2">
              {filteredSessions.filter((s) => toLocalDateStr(s.scheduledAt) === dayOverviewDate.dateStr).length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  {t("education.calendar.noSessionsDay", isEn ? "No sessions on this day" : "لا توجد حصص في هذا اليوم")}
                </div>
              ) : (
                filteredSessions
                  .filter((s) => toLocalDateStr(s.scheduledAt) === dayOverviewDate.dateStr)
                  .map((s) => {
                    const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                    return (
                      <div
                        key={s.id}
                        className="p-3 rounded-xl border border-border/80 bg-background/60 space-y-2 hover:border-primary/40 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div className="font-bold text-xs text-foreground flex items-center gap-1 truncate">
                            {s.sessionType === "GROUP" && (
                              <span className="text-[9px] px-1.5 py-0.5 bg-primary/20 text-primary dark:text-primary rounded font-bold shrink-0">
                                {isEn ? "Group" : "مجموعة"}
                              </span>
                            )}
                            <span className="truncate">
                              {s.sessionType === "GROUP"
                                ? (s.groupName || (isEn ? "Group Class" : "مجموعة"))
                                : `${s.student?.firstName || ""} ${s.student?.lastName || ""}`.trim() || (isEn ? "Student" : "طالب")}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.badge}`}>
                            {st.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                          <div className="flex items-center gap-1 truncate">
                            <BookOpen className="w-3 h-3 text-primary shrink-0" />
                            <span className="truncate">{s.subject?.name || (isEn ? "Unspecified Subject" : "مادة غير محددة")}</span>
                          </div>
                          <div className="flex items-center gap-1 truncate">
                            <User className="w-3 h-3 text-muted-foreground shrink-0" />
                            <span className="truncate">{s.teacher?.name || (isEn ? "Unspecified Instructor" : "مدرس غير محدد")}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] pt-2 border-t border-border/60">
                          <div className="font-mono text-muted-foreground">
                            {toLocalTimeStr(s.scheduledAt)} ({s.plannedDuration} {t("education.calendar.minutes", isEn ? "min" : "دقيقة")})
                          </div>
                          <div className="flex items-center gap-1.5">
                            {s.status === "SCHEDULED" && (
                              <button
                                type="button"
                                disabled={actionLoading === s.id}
                                onClick={() => handleConfirmSession(s.id)}
                                className="px-2 py-0.5 bg-success/10 text-success rounded text-[11px] font-medium hover:bg-success/20"
                              >
                                {t("education.calendar.confirmBtn", isEn ? "Confirm" : "تأكيد")}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSession(s);
                                setDayOverviewDate(null);
                              }}
                              className="px-2 py-0.5 bg-muted text-foreground rounded text-[11px] font-medium hover:bg-muted/80"
                            >
                              {isEn ? "Actions" : "إجراءات"}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t border-border/80 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  openAddSessionForDate(dayOverviewDate.dateStr);
                  setDayOverviewDate(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                {t("education.calendar.bookForDayBtn", isEn ? "Book session for this day" : "إضافة حصة لهذا اليوم")}
              </button>

              <button
                type="button"
                onClick={() => setDayOverviewDate(null)}
                className="px-3 py-1.5 bg-muted text-foreground text-xs font-medium rounded-lg hover:bg-muted/80"
              >
                {isEn ? "Close" : "إغلاق"}
              </button>
            </div>
          </div>
        </div>
  );
};
