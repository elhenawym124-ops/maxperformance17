import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { EducationSession } from "../education-management/types";
import type { ViewMode, WeekDay } from "./calendarUtils";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationSegments } from "../education-management/EducationSegments";

export interface CalendarHeaderProps {
  setSessionModal: React.Dispatch<React.SetStateAction<Partial<EducationSession> | null | undefined>>;
}

export const CalendarHeader: React.FC<CalendarHeaderProps> = ({ setSessionModal }) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  return (
    <EducationPageHeader
      tab="calendar"
      actions={
        <button
          type="button"
          onClick={() => setSessionModal({})}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-all hover:bg-primary/90 active:scale-[0.97]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("education.calendar.newSessionBtn", isEn ? "Add session" : "إضافة حصة")}
        </button>
      }
    />
  );
};

export interface CalendarNavProps {
  isEn: boolean;
  viewMode: ViewMode;
  setViewMode: React.Dispatch<React.SetStateAction<ViewMode>>;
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

const STEP_BUTTON =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
const DATE_SELECT =
  "min-w-0 cursor-pointer rounded-lg border-0 bg-transparent px-1.5 py-1.5 text-sm font-bold text-foreground hover:bg-muted focus:outline-none focus:ring-1 focus:ring-primary";

/** Period and view on one row: the month is changed by tapping its name. */
export const CalendarNav: React.FC<CalendarNavProps> = ({
  isEn, viewMode, setViewMode, goToday, currentMonth, setCurrentMonth, currentYear, setCurrentYear,
  months, weekDays, prevWeek, prevMonth, nextWeek, nextMonth,
}) => {
  const { t } = useTranslation();
  const week = viewMode === "week";
  const prevLabel = week ? (isEn ? "Previous week" : "الأسبوع السابق") : (isEn ? "Previous month" : "الشهر السابق");
  const nextLabel = week ? (isEn ? "Next week" : "الأسبوع التالي") : (isEn ? "Next month" : "الشهر التالي");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 p-2 sm:px-3">
      <div className="flex min-w-0 items-center">
        <button type="button" onClick={week ? prevWeek : prevMonth} aria-label={prevLabel} title={prevLabel} className={STEP_BUTTON}>
          <ChevronRight className="h-4 w-4 ltr:rotate-180" />
        </button>
        {week ? (
          <span className="whitespace-nowrap px-1.5 text-sm font-bold tabular-nums text-foreground">
            {weekDays[0].dayNumber} {months[weekDays[0].date.getMonth()]} - {weekDays[6].dayNumber} {months[weekDays[6].date.getMonth()]}
          </span>
        ) : (
          <>
            <select
              value={currentMonth}
              onChange={(e) => setCurrentMonth(Number(e.target.value))}
              aria-label={isEn ? "Month" : "الشهر"}
              className={DATE_SELECT}
            >
              {months.map((m, idx) => (
                <option key={m} value={idx}>{m}</option>
              ))}
            </select>
            <select
              value={currentYear}
              onChange={(e) => setCurrentYear(Number(e.target.value))}
              aria-label={isEn ? "Year" : "السنة"}
              className={`${DATE_SELECT} font-mono tabular-nums`}
            >
              {[-2, -1, 0, 1, 2].map((d) => (
                <option key={d} value={currentYear + d}>{currentYear + d}</option>
              ))}
            </select>
          </>
        )}
        <button type="button" onClick={week ? nextWeek : nextMonth} aria-label={nextLabel} title={nextLabel} className={STEP_BUTTON}>
          <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
        </button>
      </div>

      <div className="flex flex-1 items-center justify-between gap-2 sm:flex-none">
        <button
          type="button"
          onClick={goToday}
          className="shrink-0 rounded-lg border border-border/70 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
        >
          {t("education.calendar.todayBtn", isEn ? "Today" : "اليوم")}
        </button>
        <EducationSegments<ViewMode>
          label={isEn ? "Calendar view" : "طريقة العرض"}
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "agenda", label: t("education.calendar.viewAgenda", isEn ? "List" : "قائمة") },
            { value: "week", label: t("education.calendar.viewWeek", isEn ? "Week" : "أسبوع") },
            { value: "month", label: t("education.calendar.viewMonth", isEn ? "Month" : "شهر") },
          ]}
        />
      </div>
    </div>
  );
};
