import React from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  RotateCcw,
  LayoutGrid,
  CalendarDays,
  List,
} from "lucide-react";
import type { EducationSession } from "../education-management/types";
import type { ViewMode, WeekDay } from "./calendarUtils";

export interface CalendarHeaderProps {
  isEn: boolean;
  stats: { total: number; confirmed: number; scheduled: number; cancelled: number };
  viewMode: ViewMode;
  setViewMode: React.Dispatch<React.SetStateAction<ViewMode>>;
  setSessionModal: React.Dispatch<React.SetStateAction<Partial<EducationSession> | null | undefined>>;
  goToday: () => void;
  currentMonth: number;
  setCurrentMonth: React.Dispatch<React.SetStateAction<number>>;
  currentYear: number;
  setCurrentYear: React.Dispatch<React.SetStateAction<number>>;
  months: string[];
  weekDays: WeekDay[];
  prevWeek: () => void;
  prevMonth: () => void;
  nextWeek: () => void;
  nextMonth: () => void;
}

export const CalendarHeader: React.FC<CalendarHeaderProps> = ({
  isEn, stats, viewMode, setViewMode, setSessionModal, goToday,
  currentMonth, setCurrentMonth, currentYear, setCurrentYear,
  months, weekDays, prevWeek, prevMonth, nextWeek, nextMonth,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {/* Header & Main Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
              <CalendarIcon className="w-3.5 h-3.5" />
              {t("education.calendar.badge", isEn ? "Comprehensive Academic Calendar" : "التقويم الأكاديمي الشامل")}
            </span>
            <span className="text-xs text-muted-foreground font-mono tabular-nums">
              {stats.total} {t("education.calendar.sessionsCount", isEn ? "sessions" : "حصة مسجلة")}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {t("education.calendar.title", isEn ? "Academic Sessions Schedule & Calendar" : "جدول ومواعيد الحصص الأكاديمية")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t("education.calendar.subtitle", isEn ? "Manage schedules, confirm sessions, and inspect instructor & student calendars" : "إدارة المواعيد، تأكيد الجلسات، واستعراض جداول المهندسين والطلاب")}
          </p>
        </div>

        {/* Action Controls & View Switcher */}
        <div className="flex flex-wrap items-center gap-2 justify-between lg:justify-end">
          {/* View Mode Buttons */}
          <div className="inline-flex items-center bg-card border border-border/80 rounded-xl p-1 shadow-xs">
            <button
              onClick={() => setViewMode("month")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === "month"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {t("education.calendar.viewMonth", isEn ? "Month" : "شهري")}
            </button>
            <button
              onClick={() => setViewMode("week")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === "week"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              {t("education.calendar.viewWeek", isEn ? "Week" : "أسبوعي")}
            </button>
            <button
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewMode === "agenda"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              {t("education.calendar.viewAgenda", isEn ? "Agenda" : "أجندة")}
            </button>
          </div>

          {/* Quick Schedule Button */}
          <button
            onClick={() => setSessionModal({})}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary/90 transition-all shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("education.calendar.newSessionBtn", isEn ? "Schedule New Session" : "حجز حصة جديدة")}
          </button>
        </div>
      </div>

      {/* Date Navigation & Month/Year Pickers */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card border border-border/80 rounded-xl p-3 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={goToday}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border/80 bg-background hover:bg-muted text-foreground transition-colors shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5 text-primary" />
            {t("education.calendar.todayBtn", isEn ? "Today" : "اليوم")}
          </button>

          {/* Direct Month & Year Pickers */}
          <div className="flex items-center gap-1">
            <select
              value={currentMonth}
              onChange={(e) => setCurrentMonth(Number(e.target.value))}
              className="bg-background border border-border/80 text-foreground text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
            >
              {months.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>

            <select
              value={currentYear}
              onChange={(e) => setCurrentYear(Number(e.target.value))}
              className="bg-background border border-border/80 text-foreground text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary shadow-xs font-mono"
            >
              {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1, currentYear + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stepper Navigation */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          <button
            onClick={viewMode === "week" ? prevWeek : prevMonth}
            aria-label={isEn ? "Previous" : "السابق"}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-border/80 bg-background hover:bg-muted text-foreground transition-colors shadow-xs"
          >
            <ChevronRight className="w-4 h-4" />
            {isEn ? (viewMode === "week" ? "Previous Week" : "Previous Month") : (viewMode === "week" ? "الأسبوع السابق" : "الشهر السابق")}
          </button>

          <span className="text-xs font-bold text-foreground px-2 font-mono text-center">
            {viewMode === "week"
              ? `${weekDays[0].dayNumber} ${months[weekDays[0].date.getMonth()]} - ${weekDays[6].dayNumber} ${months[weekDays[6].date.getMonth()]} ${currentYear}`
              : `${months[currentMonth]} ${currentYear}`}
          </span>

          <button
            onClick={viewMode === "week" ? nextWeek : nextMonth}
            aria-label={isEn ? "Next" : "التالي"}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-border/80 bg-background hover:bg-muted text-foreground transition-colors shadow-xs"
          >
            {isEn ? (viewMode === "week" ? "Next Week" : "Next Month") : (viewMode === "week" ? "الأسبوع التالي" : "الشهر التالي")}
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
};
