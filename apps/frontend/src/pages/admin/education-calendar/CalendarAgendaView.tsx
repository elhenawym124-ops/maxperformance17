import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Calendar as CalendarIcon,
  Plus,
  Users,
  Loader2,
  Check,
} from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalDateStr, toLocalTimeStr, type AgendaGroup, type StatusConfigMap } from "./calendarUtils";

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
  const [showPast, setShowPast] = useState(false);
  const today = toLocalDateStr(new Date());
  const past = agendaGroups.filter((g) => g.dateStr < today);
  // A month that is over, or one still ahead, is shown whole.
  const foldPast = !showPast && past.length > 0 && past.length < agendaGroups.length;
  const groups = foldPast ? agendaGroups.slice(past.length) : agendaGroups;
  return (
          <div className="p-3 sm:p-5 space-y-5">
            {foldPast ? (
              <button
                type="button"
                onClick={() => setShowPast(true)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {isEn ? `Show ${past.length} earlier days` : `عرض الأيام السابقة (${past.length})`}
              </button>
            ) : null}
            {agendaGroups.length === 0 ? (
              <div className="text-center py-12 space-y-3">
                <CalendarIcon className="w-10 h-10 text-muted-foreground/40 mx-auto" />
                <h3 className="text-sm font-bold text-foreground">{t("education.calendar.noSessionsRange", isEn ? "No sessions" : "لا توجد حصص")}</h3>
                <button
                  type="button"
                  onClick={() => setSessionModal({})}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg shadow-xs hover:bg-primary/90"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t("education.calendar.bookFirstSession", isEn ? "Add session" : "إضافة حصة")}
                </button>
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.dateStr} className="space-y-1">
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

                  <div className="divide-y divide-border/60 md:grid md:grid-cols-2 md:gap-x-6 md:divide-y-0 xl:grid-cols-3">
                    {group.sessions.map((s) => {
                      const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                      const isGroup = s.sessionType === "GROUP";
                      const name = isGroup
                        ? s.groupName || (isEn ? "Group" : "مجموعة")
                        : `${s.student?.firstName || ""} ${s.student?.lastName || ""}`.trim() || (isEn ? "Student" : "طالب");
                      return (
                        <div key={s.id} className="flex items-center gap-2 py-1 md:border-b md:border-border/60">
                          <button
                            type="button"
                            onClick={() => setSelectedSession(s)}
                            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1.5 text-start transition-colors hover:bg-muted/40"
                          >
                            <span className="w-11 shrink-0 text-center">
                              <span className="block font-mono text-sm font-bold tabular-nums text-foreground">{toLocalTimeStr(s.scheduledAt)}</span>
                              <span className="block text-[10px] tabular-nums text-muted-foreground">
                                {s.plannedDuration} {isEn ? "min" : "د"}
                              </span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                {isGroup ? <Users className="h-3.5 w-3.5 shrink-0 text-primary" aria-label={isEn ? "Group" : "مجموعة"} /> : null}
                                <span className="truncate text-[13px] font-semibold text-foreground">{name}</span>
                              </span>
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {[s.subject?.name, s.teacher?.name || (isEn ? "No teacher" : "بدون مدرس")].filter(Boolean).join(" · ")}
                              </span>
                              {s.topic ? <span className="block truncate text-[11px] text-muted-foreground">{s.topic}</span> : null}
                            </span>
                          </button>
                          {s.status === "SCHEDULED" ? (
                            <button
                              type="button"
                              disabled={actionLoading === s.id}
                              onClick={() => handleConfirmSession(s.id)}
                              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-success/30 bg-success/10 px-2.5 text-xs font-semibold text-success transition-colors hover:bg-success/20 disabled:opacity-60"
                            >
                              {actionLoading === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                              {t("education.calendar.confirmBtn", isEn ? "Confirm" : "تأكيد")}
                            </button>
                          ) : (
                            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.badge}`}>{st.label}</span>
                          )}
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
