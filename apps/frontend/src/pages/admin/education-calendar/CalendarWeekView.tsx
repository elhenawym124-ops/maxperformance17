import React from "react";
import { Plus, User } from "lucide-react";
import type { EducationSession } from "../education-management/types";
import { toLocalTimeStr, type StatusConfigMap, type WeekDay } from "./calendarUtils";

export interface CalendarWeekViewProps {
  isEn: boolean;
  weekDays: WeekDay[];
  STATUS_CONFIG: StatusConfigMap;
  openAddSessionForDate: (dateStr: string) => void;
  setSelectedSession: React.Dispatch<React.SetStateAction<EducationSession | null>>;
}

export const CalendarWeekView: React.FC<CalendarWeekViewProps> = ({
  isEn, weekDays, STATUS_CONFIG, openAddSessionForDate, setSelectedSession,
}) => {
  return (
          <div className="p-3 lg:overflow-x-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 lg:min-w-[700px]">
              {weekDays.map((col) => (
                <div
                  key={col.dateStr}
                  className={`bg-background border rounded-xl p-2.5 flex flex-col space-y-2.5 transition-colors ${
                    col.isToday ? "border-primary/50 shadow-sm" : "border-border/80"
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between pb-2 border-b border-border/60">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-foreground">{col.dayName}</div>
                      <div className="text-[11px] text-muted-foreground font-mono tabular-nums">
                        {col.dateStr}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {col.sessions.length > 0 && (
                        <span className="text-[10px] bg-primary/10 text-primary font-bold px-1.5 py-0.5 rounded-full font-mono tabular-nums">
                          {col.sessions.length}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openAddSessionForDate(col.dateStr)}
                        className="w-6 h-6 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors"
                        title={isEn ? "Add session" : "إضافة حصة"}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Sessions in Day */}
                  <div className="space-y-2 flex-1 sm:min-h-[160px]">
                    {col.sessions.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-3 text-muted-foreground border border-dashed border-border/60 rounded-lg">
                        <span className="text-[11px]">{isEn ? "No sessions" : "لا توجد حصص"}</span>
                        <button
                          type="button"
                          onClick={() => openAddSessionForDate(col.dateStr)}
                          className="mt-1 text-[10px] text-primary hover:underline font-medium"
                        >
                          {isEn ? "+ Book session" : "+ إضافة حصة"}
                        </button>
                      </div>
                    ) : (
                      col.sessions.map((s) => {
                        const st = STATUS_CONFIG[s.status] || STATUS_CONFIG.SCHEDULED;
                        return (
                          <div
                            key={s.id}
                            onClick={() => setSelectedSession(s)}
                            className={`p-2 rounded-lg border text-xs cursor-pointer space-y-1 transition-transform hover:-translate-y-0.5 shadow-2xs ${st.badge}`}
                          >
                            <div className="flex items-center justify-between font-mono font-bold text-[11px]">
                              <span>{toLocalTimeStr(s.scheduledAt)}</span>
                              <span className="text-[10px]">{s.plannedDuration} {isEn ? "min" : "د"}</span>
                            </div>
                            <div className="font-semibold text-foreground truncate flex items-center gap-1">
                              {s.sessionType === "GROUP" && (
                                <span className="text-[9px] px-1 py-0.2 bg-primary/20 text-primary dark:text-primary rounded font-bold">
                                  {isEn ? "GRP" : "مجموعة"}
                                </span>
                              )}
                              <span>
                                {s.sessionType === "GROUP"
                                  ? (s.groupName || (isEn ? "Group Class" : "مجموعة"))
                                  : `${s.student?.firstName || ""} ${s.student?.lastName || ""}`.trim() || (isEn ? "Student" : "طالب")}
                              </span>
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {s.subject?.name || (isEn ? "Unspecified Subject" : "مادة غير محددة")}
                            </div>
                            <div className="text-[10px] text-muted-foreground truncate flex items-center gap-1">
                              <User className="w-3 h-3 text-primary shrink-0" />
                              <span>{s.teacher?.name || (isEn ? "Unspecified Instructor" : "مدرس غير محدد")}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
  );
};
