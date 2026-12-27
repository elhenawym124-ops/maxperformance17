import React from "react";
import { useTranslation } from "react-i18next";
import {
  Calendar as CalendarIcon,
  Plus,
  BookOpen,
  User,
  Clock,
  Loader2,
  Check,
} from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalTimeStr, type AgendaGroup, type StatusConfigMap } from "./calendarUtils";

export interface CalendarAgendaViewProps {
  isEn: boolean;
  agendaGroups: AgendaGroup[];
  setSessionModal: React.Dispatch<React.SetStateAction<Partial<EducationSession> | null | undefined>>;
  openAddSessionForDate: (dateStr: string) => void;
  STATUS_CONFIG: StatusConfigMap;
  actionLoading: string | null;
  handleConfirmSession: (id: string, actualDuration?: number) => Promise<void>;
  setSelectedSession: React.Dispatch<React.SetStateAction<EducationSession | null>>;
}

export const CalendarAgendaView: React.FC<CalendarAgendaViewProps> = ({
  isEn, agendaGroups, setSessionModal, openAddSessionForDate, STATUS_CONFIG,
  actionLoading, handleConfirmSession, setSelectedSession,
}) => {
  const { t } = useTranslation();
  return (
          <div className="p-3 sm:p-5 space-y-5">
            {agendaGroups.length === 0 ? (
              <div className="text-center py-12 space-y-3">
                <CalendarIcon className="w-10 h-10 text-muted-foreground/40 mx-auto" />
                <h3 className="text-sm font-bold text-foreground">{t("education.calendar.noSessionsRange", isEn ? "No sessions recorded in this range" : "لا توجد حصص مسجلة في هذا النطاق")}</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {t("education.calendar.noSessionsRangeDesc", isEn ? "No sessions match the selected filters or month" : "لم يتم العثور على أي مواعيد مطابقة للفلاتر المحددة أو خلال هذا الشهر")}
                </p>
                <button
                  type="button"
                  onClick={() => setSessionModal({})}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg shadow-xs hover:bg-primary/90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t("education.calendar.bookFirstSession", isEn ? "Book First Session Now" : "حجز أول حصة الآن")}
                </button>
              </div>
            ) : (
              agendaGroups.map((group) => (
                <div key={group.dateStr} className="space-y-2.5">
                  {/* Date Divider */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-border/80">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                          group.isToday
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        {group.dayName}
                      </span>
                      <span className="text-xs font-semibold text-foreground font-mono">
                        {group.dateStr}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        ({group.sessions.length} {t("education.calendar.sessionsCountUnit", isEn ? "sessions" : "حصة")})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openAddSessionForDate(group.dateStr)}
                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline font-semibold"
                    >
                      <Plus className="w-3 h-3" />
                      {t("education.calendar.addSession", isEn ? "Add Session" : "إضافة حصة")}
                    </button>
                  </div>

                  {/* Sessions Stack */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {group.sessions.map((s) => {
                      const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                      return (
                        <div
                          key={s.id}
                          className="bg-card border border-border/80 rounded-xl p-3 shadow-xs space-y-2.5 hover:border-primary/40 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-bold text-xs text-foreground truncate flex items-center gap-1">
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
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                                <BookOpen className="w-3 h-3 text-primary shrink-0" />
                                <span>{s.subject?.name || (isEn ? "Unspecified Subject" : "مادة غير محددة")}</span>
                              </div>
                            </div>

                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${st.badge}`}>
                              {st.label}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground bg-muted/20 p-2 rounded-lg">
                            <div className="flex items-center gap-1 truncate">
                              <User className="w-3 h-3 text-muted-foreground shrink-0" />
                              <span className="truncate">{s.teacher?.name || (isEn ? "Unspecified Instructor" : "مهندس غير محدد")}</span>
                            </div>
                            <div className="flex items-center gap-1 justify-end font-mono tabular-nums">
                              <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
                              <span>{toLocalTimeStr(s.scheduledAt)} ({s.plannedDuration} {isEn ? "min" : "د"})</span>
                            </div>
                          </div>

                          {s.topic && (
                            <div className="text-[11px] text-muted-foreground truncate bg-card border border-border/60 px-2 py-1 rounded-md">
                              {t("education.calendar.topicPrefix", isEn ? "Topic:" : "موضوع:")} {s.topic}
                            </div>
                          )}

                          <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/60">
                            {s.status === "SCHEDULED" && (
                              <button
                                type="button"
                                disabled={actionLoading === s.id}
                                onClick={() => handleConfirmSession(s.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 bg-success/10 text-success dark:text-success border border-success/20 rounded-md text-[11px] font-medium hover:bg-success/20"
                              >
                                {actionLoading === s.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                {t("education.calendar.confirmBtn", isEn ? "Confirm" : "تأكيد")}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedSession(s)}
                              className="px-2 py-1 bg-muted/60 text-foreground border border-border/80 rounded-md text-[11px] font-medium hover:bg-muted"
                            >
                              {t("education.calendar.detailsAndActions", isEn ? "Details & Actions" : "تفاصيل وإجراءات")}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
  );
};
