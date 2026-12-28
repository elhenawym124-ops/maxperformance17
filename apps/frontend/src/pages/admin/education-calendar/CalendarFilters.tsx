import React from "react";
import { useTranslation } from "react-i18next";
import type { EducationTeacher, EducationSubject } from "../education-management/types";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";
import { EducationSegments } from "../education-management/EducationSegments";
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
  /** Sessions per status, "" being all of them. */
  statusCounts: Record<string, number>;
}

export const CalendarFilters: React.FC<CalendarFiltersProps> = ({
  isEn, searchQuery, setSearchQuery, teacherFilter, setTeacherFilter,
  subjectFilter, setSubjectFilter, teachers, subjects, statusFilter, setStatusFilter,
  STATUS_CONFIG, statusCounts,
}) => {
  const { t } = useTranslation();
  const activeSubjects = subjects.filter((s) => s.isActive !== false);
  return (
    <>
      <EducationFilterBar
        search={{
          value: searchQuery,
          onChange: setSearchQuery,
          placeholder: t("education.calendar.searchPlaceholder", isEn ? "Student, teacher, group or topic" : "طالب، مدرس، مجموعة أو موضوع"),
        }}
        activeCount={(teacherFilter ? 1 : 0) + (subjectFilter ? 1 : 0)}
        onReset={() => {
          setTeacherFilter("");
          setSubjectFilter("");
        }}
      >
        <select value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)} className={EDUCATION_FILTER_FIELD}>
          <option value="">{t("education.calendar.allTeachers", isEn ? "All teachers" : "كل المدرسين")}</option>
          {teachers.filter((x) => x.isActive !== false).map((x) => (
            <option key={x.id} value={x.id}>{x.name}</option>
          ))}
        </select>
        {activeSubjects.length > 0 ? (
          <select value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} className={EDUCATION_FILTER_FIELD}>
            <option value="">{t("education.calendar.allSubjects", isEn ? "All subjects" : "كل المواد")}</option>
            {activeSubjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        ) : null}
      </EducationFilterBar>
      <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3">
        <EducationSegments
          label={isEn ? "Session status" : "حالة الحصة"}
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "", label: isEn ? "All" : "الكل", count: statusCounts[""] || 0 },
            ...Object.entries(STATUS_CONFIG).map(([key, cfg]) => ({ value: key, label: cfg.label, count: statusCounts[key] || 0 })),
          ]}
        />
      </div>
    </>
  );
};
