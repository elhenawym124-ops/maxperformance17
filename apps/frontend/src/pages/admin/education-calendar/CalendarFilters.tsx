import React from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import type { EducationTeacher, EducationSubject } from "../education-management/types";
import type { StatusConfigMap } from "./calendarUtils";

export interface CalendarFiltersProps {
  isEn: boolean;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  teacherFilter: string;
  setTeacherFilter: React.Dispatch<React.SetStateAction<string>>;
  subjectFilter: string;
  setSubjectFilter: React.Dispatch<React.SetStateAction<string>>;
  teachers: EducationTeacher[];
  subjects: EducationSubject[];
  statusFilter: string;
  setStatusFilter: React.Dispatch<React.SetStateAction<string>>;
  STATUS_CONFIG: StatusConfigMap;
  hasActiveFilters: boolean;
  resetFilters: () => void;
}

export const CalendarFilters: React.FC<CalendarFiltersProps> = ({
  isEn, searchQuery, setSearchQuery, teacherFilter, setTeacherFilter,
  subjectFilter, setSubjectFilter, teachers, subjects, statusFilter, setStatusFilter,
  STATUS_CONFIG, hasActiveFilters, resetFilters,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {/* Filter & Search Bar */}
      <div className="bg-card border border-border/80 rounded-xl p-3 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Text Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder={t("education.calendar.searchPlaceholder", isEn ? "Search by student, instructor, subject, topic..." : "بحث بالطالب، المهندس، المادة، الموضوع...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-background border border-border/80 rounded-xl ps-9 pe-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
            />
          </div>

          {/* Teacher Filter */}
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="w-full bg-background border border-border/80 rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
          >
            <option value="">{t("education.calendar.allTeachers", isEn ? "All Instructors" : "جميع المهندسين والمعلمين")}</option>
            {teachers
              .filter((t) => t.isActive !== false)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>

          {/* Subject Filter */}
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="w-full bg-background border border-border/80 rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
          >
            <option value="">{t("education.calendar.allSubjects", isEn ? "All Subjects" : "جميع المواد والمسارات")}</option>
            {subjects
              .filter((s) => s.isActive !== false)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>

          {/* Status Filter */}
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 bg-background border border-border/80 rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
            >
              <option value="">{t("education.calendar.allStatuses", isEn ? "All Statuses" : "جميع الحالات")}</option>
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                <option key={key} value={key}>
                  {cfg.label}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                title={isEn ? "Reset Filters" : "إعادة ضبط الفلاتر"}
                className="p-2 rounded-xl bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 transition-colors shadow-xs"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
