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
          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              {/* Days Header */}
              <div className="grid grid-cols-7 border-b border-border/80 bg-muted/40">
                {days.map((d) => (
                  <div
                    key={d}
                    className="py-2.5 text-center text-xs font-semibold text-muted-foreground border-l border-border/60 last:border-l-0"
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
                    className="min-h-[115px] border-b border-l border-border/60 last:border-l-0 p-1.5 bg-muted/10"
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
                      className={`min-h-[115px] border-b border-l border-border/60 last:border-l-0 p-1.5 flex flex-col justify-between transition-colors group relative ${
                        isToday ? "bg-primary/5" : "hover:bg-muted/15"
                      }`}
                    >
                      {/* Day Header */}
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDayOverviewDate({
                                dateStr,
                                dayName: days[dayOfWeek],
                                dayNumber: day,
                              })
                            }
                            className={`text-xs font-mono font-bold w-6 h-6 flex items-center justify-center rounded-full tabular-nums hover:ring-2 hover:ring-primary/40 transition-all ${
                              isToday
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : "text-foreground hover:bg-muted"
                            }`}
                            title={isEn ? "View all sessions for this day" : "عرض كافة حصص هذا اليوم"}
                          >
                            {day}
                          </button>

                          {daySessions.length > 0 && (
                            <span className="text-[10px] bg-muted/80 text-foreground px-1.5 py-0.2 rounded-full font-mono tabular-nums">
                              {daySessions.length}
                            </span>
                          )}
                        </div>

                        {/* Quick Add Button on Day Cell */}
                        <button
                          type="button"
                          onClick={() => openAddSessionForDate(dateStr)}
                          className="w-5 h-5 rounded-md hover:bg-primary/10 hover:text-primary text-muted-foreground flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 sm:opacity-70"
                          title={isEn ? "Book new session on this day" : "حجز حصة جديدة في هذا اليوم"}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Day Sessions List */}
                      <div className="space-y-1 flex-1">
                        {daySessions.slice(0, 3).map((s) => {
                          const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                          const isGroup = s.sessionType === "GROUP";
                          const label = isGroup ? (s.groupName || (isEn ? "Group" : "مجموعة")) : (s.student?.firstName || (isEn ? "Student" : "طالب"));
                          return (
                            <button
                              key={s.id}
                              onClick={() => setSelectedSession(s)}
                              className={`w-full text-right text-[11px] px-1.5 py-0.5 rounded-md border truncate block transition-transform active:scale-[0.98] ${st.badge}`}
                              title={`${s.scheduledAt.slice(11, 16)} - ${label} (${s.subject?.name || ""})`}
                            >
                              <span className="font-mono tabular-nums font-semibold ms-1">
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
                            className="text-[10px] text-primary font-bold px-1 py-0.5 hover:underline block text-right w-full"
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
