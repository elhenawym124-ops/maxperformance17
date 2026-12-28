import React from "react";
import { Plus } from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalTimeStr, type DayOverviewDate, type StatusConfigMap } from "./calendarUtils";

export interface CalendarMonthViewProps {
  isEn: boolean;
  days: string[];
  firstDayOfWeek: number;
  daysInMonth: number;
  getSessionsForDay: (day: number) => EducationSession[];
  today: Date;
  currentMonth: number;
  currentYear: number;
  STATUS_CONFIG: StatusConfigMap;
  setDayOverviewDate: React.Dispatch<React.SetStateAction<DayOverviewDate | null>>;
  openAddSessionForDate: (dateStr: string) => void;
  setSelectedSession: React.Dispatch<React.SetStateAction<EducationSession | null>>;
}

export const CalendarMonthView: React.FC<CalendarMonthViewProps> = ({
  isEn, days, firstDayOfWeek, daysInMonth, getSessionsForDay, today,
  currentMonth, currentYear, STATUS_CONFIG, setDayOverviewDate, openAddSessionForDate, setSelectedSession,
}) => {
  return (
          <div className="sm:overflow-x-auto">
            <div className="sm:min-w-[720px]">
              {/* Days Header */}
              <div className="grid grid-cols-7 border-b border-border/80 bg-muted/40">
                {days.map((d) => (
                  <div
                    key={d}
                    className="truncate border-s border-border/60 px-0.5 py-2 text-center text-[10px] font-semibold text-muted-foreground first:border-s-0 sm:text-xs"
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Day Cells */}
              <div className="grid grid-cols-7">
                {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="min-h-14 border-b border-s border-border/60 bg-muted/10 sm:min-h-[115px]"
                  />
                ))}

                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const daySessions = getSessionsForDay(day);
                  const isToday =
                    today.getDate() === day &&
                    today.getMonth() === currentMonth &&
                    today.getFullYear() === currentYear;
                  const pad = (n: number) => String(n).padStart(2, "0");
                  const dateStr = `${currentYear}-${pad(currentMonth + 1)}-${pad(day)}`;
                  const dayOfWeek = new Date(currentYear, currentMonth, day).getDay();

                  return (
                    <div
                      key={day}
                      className={`group relative flex min-h-14 flex-col border-b border-s border-border/60 p-1 transition-colors sm:min-h-[115px] sm:p-1.5 ${
                        isToday ? "bg-primary/5" : "hover:bg-muted/15"
                      }`}
                    >
                      {/* Day Header */}
                      <div className="flex items-center justify-between sm:mb-1">
                        <div className="flex w-full flex-col items-center gap-0.5 sm:w-auto sm:flex-row sm:gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDayOverviewDate({
                                dateStr,
                                dayName: days[dayOfWeek],
                                dayNumber: day,
                              })
                            }
                            className={`text-xs font-mono font-bold w-6 h-6 flex items-center justify-center rounded-full tabular-nums max-sm:after:absolute max-sm:after:inset-0 hover:ring-2 hover:ring-primary/40 transition-all ${
                              isToday
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-foreground hover:bg-muted"
                            }`}
                            title={isEn ? "View all sessions for this day" : "عرض كافة حصص هذا اليوم"}
                          >
                            {day}
                          </button>

                          {daySessions.length > 0 && (
                            <span className="text-[10px] bg-primary/15 text-primary px-1.5 rounded-full font-mono tabular-nums">
                              {daySessions.length}
                            </span>
                          )}
                        </div>

                        {/* Quick Add Button on Day Cell */}
                        <button
                          type="button"
                          onClick={() => openAddSessionForDate(dateStr)}
                          className="hidden h-5 w-5 items-center justify-center rounded-md text-muted-foreground transition-all hover:bg-primary/10 hover:text-primary sm:flex"
                          title={isEn ? "Book new session on this day" : "حجز حصة جديدة في هذا اليوم"}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Day Sessions List */}
                      <div className="hidden flex-1 space-y-1 sm:block">
                        {daySessions.slice(0, 3).map((s) => {
                          const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                          const isGroup = s.sessionType === "GROUP";
                          const label = isGroup ? (s.groupName || (isEn ? "Group" : "مجموعة")) : (s.student?.firstName || (isEn ? "Student" : "طالب"));
                          return (
                            <button
                              key={s.id}
                              onClick={() => setSelectedSession(s)}
                              className={`w-full text-start text-[11px] px-1.5 py-0.5 rounded-md border truncate block transition-transform active:scale-[0.98] ${st.badge}`}
                              title={`${s.scheduledAt.slice(11, 16)} - ${label} (${s.subject?.name || ""})`}
                            >
                              <span className="me-1 font-mono font-semibold tabular-nums">
                                {toLocalTimeStr(s.scheduledAt)}
                              </span>
                              {isGroup && (
                                <span className="text-[9px] px-1 py-0.2 bg-primary/20 text-primary dark:text-primary rounded font-bold me-1">
                                  {isEn ? "GRP" : "مج"}
                                </span>
                              )}
                              <span>{label}</span>
                            </button>
                          );
                        })}

                        {/* +N More Button -> Solves the weakness! */}
                        {daySessions.length > 3 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDayOverviewDate({
                                dateStr,
                                dayName: days[dayOfWeek],
                                dayNumber: day,
                              })
                            }
                            className="text-[10px] text-primary font-bold px-1 py-0.5 hover:underline block text-start w-full"
                          >
                            +{daySessions.length - 3} {isEn ? "more" : "المزيد"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
  );
};
