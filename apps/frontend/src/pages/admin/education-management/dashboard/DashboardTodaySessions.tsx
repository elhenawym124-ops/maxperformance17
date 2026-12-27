import React from "react";
import { Link } from "react-router-dom";
import { CalendarPlus } from "lucide-react";
import type { EducationSession } from "../types";
import { getSessionStatus } from "../types";
import { formatClock } from "./dashboardFormat";

export interface DashboardTodaySessionsProps {
  isEn: boolean;
  sessions: EducationSession[];
  onOpen: (sessionId: string) => void;
  onSchedule?: () => void;
}

const sessionTitle = (s: EducationSession, isEn: boolean) => {
  if (s.groupName) return s.groupName;
  const name = [s.student?.firstName, s.student?.lastName].filter(Boolean).join(" ");
  return name || (isEn ? "Private session" : "حصة خاصة");
};

export const DashboardTodaySessions: React.FC<DashboardTodaySessionsProps> = ({ isEn, sessions, onOpen, onSchedule }) => (
  <section className="min-w-0">
    <header className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h2 className="text-sm font-semibold text-foreground">{isEn ? "Today's sessions" : "حصص النهارده"}</h2>
      <Link to="/admin/education/calendar" className="text-xs font-medium text-primary hover:underline">
        {isEn ? "Calendar" : "التقويم"}
      </Link>
    </header>

    {sessions.length === 0 ? (
      <div className="flex flex-col items-start gap-2 px-4 pb-4 pt-1">
        <p className="text-sm text-muted-foreground">{isEn ? "No sessions today." : "مفيش حصص النهارده."}</p>
        {onSchedule ? (
          <button
            type="button"
            onClick={onSchedule}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs font-semibold text-foreground transition-transform hover:bg-muted active:scale-[0.97]"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {isEn ? "Schedule a session" : "جدولة حصة"}
          </button>
        ) : null}
      </div>
    ) : (
      <ul className="max-h-[420px] overflow-y-auto pb-1">
        {sessions.map((s) => {
          const { time, period } = formatClock(s.scheduledAt, isEn);
          const status = getSessionStatus(s.status, isEn);
          const meta = [s.subject?.name, s.teacher?.name, s.room].filter(Boolean).join(" · ");
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(s.id)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <span className="w-14 shrink-0 text-end">
                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">{time}</span>
                  <span className="ms-1 text-[11px] text-muted-foreground">{period}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{sessionTitle(s, isEn)}</span>
                  {meta ? <span className="block truncate text-xs text-muted-foreground">{meta}</span> : null}
                </span>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${status.color}`}>
                  {status.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);
