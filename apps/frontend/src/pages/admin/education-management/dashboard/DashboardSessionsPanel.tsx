import React from "react";
import {
  Clock,
  Search,
  XCircle,
  GraduationCap,
  CheckCircle2,
  Eye,
} from "lucide-react";
import type { EducationSession } from "../types";
import { getSessionStatus } from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { formatSafeDateTime } from "./dashboardUtils";

export interface DashboardSessionsPanelProps {
  isEn: boolean;
  sessions: EducationSession[];
  filteredSessions: EducationSession[];
  sessionTab: "today" | "upcoming" | "confirmed" | "all";
  setSessionTab: (tab: "today" | "upcoming" | "confirmed" | "all") => void;
  sessionSearch: string;
  setSessionSearch: (v: string) => void;
  setActiveDrawer: (target: DrawerTarget | null) => void;
  handleConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  handleCancelSession?: (id: string) => Promise<void>;
}

export const DashboardSessionsPanel: React.FC<DashboardSessionsPanelProps> = ({
  isEn,
  sessions,
  filteredSessions,
  sessionTab,
  setSessionTab,
  sessionSearch,
  setSessionSearch,
  setActiveDrawer,
  handleConfirmSession,
  handleCancelSession,
}) => {
  return (
    <div className="lg:col-span-7 bg-card border border-border/80 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-primary shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {isEn ? "Live Sessions Timeline" : "مركز حصص اليوم والجدول المباشر"}
            </h3>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl text-xs">
          <button
            type="button"
            onClick={() => setSessionTab("today")}
            className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
              sessionTab === "today"
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isEn ? "Today" : "اليوم"}
          </button>
          <button
            type="button"
            onClick={() => setSessionTab("upcoming")}
            className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
              sessionTab === "upcoming"
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isEn ? "Upcoming" : "المجدولة"}
          </button>
          <button
            type="button"
            onClick={() => setSessionTab("confirmed")}
            className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
              sessionTab === "confirmed"
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isEn ? "Confirmed" : "المؤكدة"}
          </button>
          <button
            type="button"
            onClick={() => setSessionTab("all")}
            className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
              sessionTab === "all"
                ? "bg-background text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isEn ? "All" : "الكل"}
          </button>
        </div>
      </div>

      {/* Search sessions */}
      {(sessions.length > 0 || sessionSearch.trim().length > 0) && (
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute ${isEn ? "left-3" : "right-3"} top-2.5 text-muted-foreground`} />
          <input
            type="text"
            placeholder={
              isEn
                ? "Search by student, instructor, subject, or topic..."
                : "بحث باسم الطالب، المدرس، المادة، أو موضوع الحصة..."
            }
            value={sessionSearch}
            onChange={(e) => setSessionSearch(e.target.value)}
            className={`w-full bg-background border border-input rounded-xl ${isEn ? "ps-9 pe-8" : "pe-9 ps-8"} py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary`}
          />
          {sessionSearch && (
            <button
              type="button"
              onClick={() => setSessionSearch("")}
              className={`absolute ${isEn ? "right-2.5" : "left-2.5"} top-2 text-muted-foreground hover:text-foreground text-xs p-0.5 rounded`}
              aria-label={isEn ? "Clear search" : "مسح البحث"}
              title={isEn ? "Clear search" : "مسح البحث"}
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Sessions List */}
      <div className="space-y-2.5 max-h-[520px] overflow-y-auto pe-1.5">
        {filteredSessions.map((s) => {
          const { time } = formatSafeDateTime(s.scheduledAt, isEn);
          return (
            <div
              key={s.id}
              className="p-3 rounded-xl bg-muted/40 hover:bg-muted/60 transition-colors space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    {s.student ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDrawer({
                            type: "student",
                            id: s.studentId,
                          })
                        }
                        className="font-bold text-xs text-foreground hover:text-primary hover:underline truncate"
                      >
                        {s.student.firstName} {s.student.lastName || ""}
                      </button>
                    ) : (
                      <span className="font-semibold text-xs text-foreground">
                        -
                      </span>
                    )}

                    <span className="text-muted-foreground text-xs">•</span>

                    <span className="text-xs font-medium text-foreground truncate">
                      {s.subject?.name || (isEn ? "Subject" : "مادة دراسية")}
                    </span>
                  </div>

                  {s.topic && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      {s.topic}
                    </p>
                  )}
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                    getSessionStatus(s.status, isEn).color
                  }`}
                >
                  {getSessionStatus(s.status, isEn).label}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-border/50">
                <div className="flex items-center gap-3 text-muted-foreground text-[11px]">
                  <span className="font-mono flex items-center gap-1">
                    <Clock className="w-3 h-3 text-primary shrink-0" />
                    {time}
                  </span>

                  <span className="flex items-center gap-1">
                    <GraduationCap className="w-3 h-3 text-warning shrink-0" />
                    {s.teacher ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDrawer({
                            type: "teacher",
                            id: s.teacherId,
                          })
                        }
                        className="text-foreground hover:text-primary hover:underline font-medium"
                      >
                        {s.teacher.name}
                      </button>
                    ) : (
                      <span>{isEn ? "Unassigned Instructor" : "مدرس غير محدد"}</span>
                    )}
                  </span>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1.5">
                  {s.status === "SCHEDULED" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleConfirmSession?.(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold shadow-xs transition-colors"
                        aria-label={isEn ? "Confirm attendance" : "تأكيد الحضور"} title={isEn ? "Confirm attendance" : "تأكيد الحضور"}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {isEn ? "Confirm" : "تأكيد"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCancelSession?.(s.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-destructive/10 hover:bg-destructive/20 text-destructive dark:text-destructive border border-destructive/20 text-[11px] font-medium"
                        aria-label={isEn ? "Cancel session" : "إلغاء الحصة"} title={isEn ? "Cancel session" : "إلغاء الحصة"}
                      >
                        <XCircle className="w-3 h-3" />
                        {isEn ? "Cancel" : "إلغاء"}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setActiveDrawer({ type: "session", id: s.id })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:bg-muted text-muted-foreground hover:text-foreground text-[11px]"
                    aria-label={isEn ? "Quick view" : "معاينة سريعة"} title={isEn ? "Quick view" : "معاينة سريعة"}
                  >
                    <Eye className="w-3 h-3" />
                    {isEn ? "Details" : "التفاصيل"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredSessions.length === 0 && (
          <div className="py-5 text-center border border-dashed border-border/80 rounded-xl">
            <p className="text-xs text-muted-foreground">
              {isEn ? "No sessions match the filters" : "لا توجد حصص تطابق التصفية"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
