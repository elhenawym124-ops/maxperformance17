import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Download, Plus } from "lucide-react";
import type {
  EducationSession,
  EducationTeacher,
  EducationSubject,
  EducationEnrollment,
  EducationStudent,
} from "./types";
import { SESSION_STATUS, getSessionStatus } from "./types";
import { SessionModal } from "./SessionModal";
import { DateInput } from "../../../components/ui/DateInput";
import { EducationPageHeader } from "./EducationPageHeader";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "./EducationFilterBar";
import { EducationSegments } from "./EducationSegments";
import { EducationSessionsList } from "./EducationSessionsList";

export interface EducationSessionsTabProps {
  sessions: EducationSession[];
  teachers: EducationTeacher[];
  subjects: EducationSubject[];
  enrollments: EducationEnrollment[];
  students: EducationStudent[];
  sessionFilters: {
    status: string;
    teacherId: string;
    from: string;
    to: string;
  };
  setSessionFilters: React.Dispatch<
    React.SetStateAction<{
      status: string;
      teacherId: string;
      from: string;
      to: string;
    }>
  >;
  sessionModal: Partial<EducationSession> | null | undefined;
  setSessionModal: (s: Partial<EducationSession> | null | undefined) => void;
  handleSaveSession: (d: Partial<EducationSession>) => Promise<void>;
  handleConfirmSession: (
    id: string,
    actualDuration?: number
  ) => Promise<void>;
  handleCancelSession: (id: string) => Promise<void>;
  handleMarkNoShow: (id: string) => Promise<void>;
  handleDeleteSession: (id: string) => Promise<void>;
  handleCancelGroupSession: (session: { id: string; groupId?: string }) => Promise<void>;
  onScheduleMakeup?: (id: string) => void;
}

type SessionTypeFilter = "ALL" | "PRIVATE" | "GROUP";

export const EducationSessionsTab: React.FC<EducationSessionsTabProps> = ({
  sessions,
  teachers,
  subjects,
  enrollments,
  students,
  sessionFilters,
  setSessionFilters,
  sessionModal,
  setSessionModal,
  handleSaveSession,
  handleConfirmSession,
  handleCancelSession,
  handleMarkNoShow,
  handleDeleteSession,
  handleCancelGroupSession,
  onScheduleMakeup,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const navigate = useNavigate();

  const [sessionTypeFilter, setSessionTypeFilter] = React.useState<SessionTypeFilter>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [visibleCount, setVisibleCount] = React.useState(100);

  const isGroupSession = (s: EducationSession) => s.sessionType === "GROUP";

  const baseFiltered = React.useMemo(() => {
    return sessions.filter((s) => {
      if (sessionFilters.status && s.status !== sessionFilters.status) return false;
      if (sessionFilters.teacherId && s.teacherId !== sessionFilters.teacherId) return false;
      if (sessionFilters.from) {
        const fromTs = new Date(`${sessionFilters.from}T00:00:00`).getTime();
        if (new Date(s.scheduledAt).getTime() < fromTs) return false;
      }
      if (sessionFilters.to) {
        const toTs = new Date(`${sessionFilters.to}T23:59:59.999`).getTime();
        if (new Date(s.scheduledAt).getTime() > toTs) return false;
      }
      return true;
    });
  }, [sessions, sessionFilters]);

  const typeCounts = React.useMemo(() => {
    let privateCount = 0;
    let groupCount = 0;
    for (const s of baseFiltered) {
      if ((s.sessionType || "GROUP") === "PRIVATE") privateCount += 1;
      else groupCount += 1;
    }
    return { ALL: baseFiltered.length, PRIVATE: privateCount, GROUP: groupCount };
  }, [baseFiltered]);

  const filtered = React.useMemo(() => {
    if (sessionTypeFilter === "ALL") return baseFiltered;
    return baseFiltered.filter((s) => (s.sessionType || "GROUP") === sessionTypeFilter);
  }, [baseFiltered, sessionTypeFilter]);

  const searched = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return filtered;
    return filtered.filter((s) => {
      const haystack = [
        s.student ? `${s.student.firstName} ${s.student.lastName || ""}` : "",
        s.student?.code || "",
        s.groupName || "",
        s.groupCode || "",
        s.room || "",
        s.teacher?.name || "",
        s.subject?.name || "",
        s.topic || "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [filtered, searchQuery]);

  const visible = searched.slice(0, visibleCount);
  const activeFilterCount =
    (sessionFilters.status ? 1 : 0) +
    (sessionFilters.teacherId ? 1 : 0) +
    (sessionFilters.from ? 1 : 0) +
    (sessionFilters.to ? 1 : 0);

  const handleExportCsv = () => {
    const rowsToExport = searched;
    if (rowsToExport.length === 0) return;

    const headers = isEn
      ? ["Type", "Student / Group", "Code", "Teacher", "Subject", "Topic", "Room", "Date & Time", "Duration (min)", "Status", "Present", "Absent"]
      : ["النوع", "الطالب / المجموعة", "الكود", "المدرس", "المادة", "الموضوع", "القاعة", "التاريخ والوقت", "المدة (دقيقة)", "الحالة", "حاضر", "غائب"];

    const escapeCell = (value: unknown) => {
      const text = value === null || value === undefined ? "" : String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };

    const lines = [headers.map(escapeCell).join(",")];
    for (const s of rowsToExport) {
      const isGroup = isGroupSession(s);
      const who = isGroup
        ? s.groupName || ""
        : s.student
          ? `${s.student.firstName} ${s.student.lastName || ""}`.trim()
          : "";
      const when = new Date(s.scheduledAt);
      const pad2 = (n: number) => String(n).padStart(2, "0");
      const whenText = Number.isNaN(when.getTime())
        ? ""
        : `${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())} ${pad2(
            when.getHours(),
          )}:${pad2(when.getMinutes())}`;
      lines.push(
        [
          isGroup ? (isEn ? "Group" : "مجموعة") : isEn ? "Private" : "فردي",
          who,
          isGroup ? s.groupCode || "" : s.student?.code || "",
          s.teacher?.name || "",
          s.subject?.name || "",
          s.topic || "",
          s.room || "",
          whenText,
          s.actualDuration || s.plannedDuration || "",
          getSessionStatus(s.status, isEn).label,
          isGroup ? s.presentCount ?? "" : "",
          isGroup ? s.absentCount ?? "" : "",
        ]
          .map(escapeCell)
          .join(","),
      );
    }

    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `education-sessions-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        tab="sessions"
        count={searched.length}
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={searched.length === 0}
              aria-label={isEn ? "Export filtered sessions to CSV" : "تصدير الحصص المفلترة CSV"}
              title={isEn ? "Export filtered sessions to CSV" : "تصدير الحصص المفلترة CSV"}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? "CSV" : "تصدير CSV"}</span>
            </button>
            <button
              type="button"
              onClick={() => setSessionModal({})}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("education.sessions.scheduleSession", isEn ? "Add session" : "إضافة حصة")}</span>
            </button>
          </>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationFilterBar
          search={{
            value: searchQuery,
            onChange: (value) => {
              setSearchQuery(value);
              setVisibleCount(100);
            },
            placeholder: isEn ? "Search student, group or teacher" : "بحث بالطالب أو المجموعة أو المدرس",
          }}
          activeCount={activeFilterCount}
          onReset={() => setSessionFilters({ status: "", teacherId: "", from: "", to: "" })}
        >
          <select
            aria-label={String(t("education.sessions.allStatuses", isEn ? "All statuses" : "كل الحالات"))}
            className={EDUCATION_FILTER_FIELD}
            value={sessionFilters.status}
            onChange={(e) => setSessionFilters({ ...sessionFilters, status: e.target.value })}
          >
            <option value="">{t("education.sessions.allStatuses", isEn ? "All statuses" : "كل الحالات")}</option>
            {Object.entries(SESSION_STATUS).map(([k]) => (
              <option key={k} value={k}>
                {getSessionStatus(k, isEn).label}
              </option>
            ))}
          </select>

          <select
            aria-label={String(t("education.sessions.allTeachers", isEn ? "All teachers" : "كل المدرسين"))}
            className={EDUCATION_FILTER_FIELD}
            value={sessionFilters.teacherId}
            onChange={(e) => setSessionFilters({ ...sessionFilters, teacherId: e.target.value })}
          >
            <option value="">{t("education.sessions.allTeachers", isEn ? "All teachers" : "كل المدرسين")}</option>
            {teachers
              .filter((teacher) => teacher.isActive)
              .map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
          </select>

          <label className="flex min-w-0 flex-col gap-1 lg:block">
            <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">
              {isEn ? "From" : "من"}
            </span>
            <DateInput
              className="w-full rounded-lg text-xs lg:w-36"
              value={sessionFilters.from}
              onChange={(e) => setSessionFilters({ ...sessionFilters, from: e.target.value })}
            />
          </label>

          <label className="flex min-w-0 flex-col gap-1 lg:block">
            <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">
              {isEn ? "To" : "إلى"}
            </span>
            <DateInput
              className="w-full rounded-lg text-xs lg:w-36"
              value={sessionFilters.to}
              onChange={(e) => setSessionFilters({ ...sessionFilters, to: e.target.value })}
            />
          </label>
        </EducationFilterBar>

        <div className="border-t border-border/70 px-2.5 py-2 sm:px-3">
          <EducationSegments<SessionTypeFilter>
            label={isEn ? "Session type" : "نوع الحصة"}
            value={sessionTypeFilter}
            onChange={setSessionTypeFilter}
            options={[
              { value: "ALL", label: isEn ? "All" : "الكل", count: typeCounts.ALL },
              { value: "PRIVATE", label: isEn ? "Private" : "فردية", count: typeCounts.PRIVATE },
              { value: "GROUP", label: isEn ? "Groups" : "مجموعات", count: typeCounts.GROUP },
            ]}
          />
        </div>

        <div className="border-t border-border/70">
          {visible.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-3">
              <p className="text-xs text-muted-foreground">
                {t("education.sessions.empty", isEn ? "No sessions" : "لا توجد حصص")}
              </p>
              {sessions.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setSessionModal({})}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:h-9"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t("education.sessions.scheduleSession", isEn ? "Add session" : "إضافة حصة")}</span>
                </button>
              ) : null}
            </div>
          ) : (
            <EducationSessionsList
              sessions={visible}
              isEn={isEn}
              t={t}
              onNavigateGroups={() => navigate("/admin/education/groups")}
              onConfirmSession={handleConfirmSession}
              onMarkNoShow={handleMarkNoShow}
              onCancelSession={handleCancelSession}
              onCancelGroupSession={handleCancelGroupSession}
              onScheduleMakeup={onScheduleMakeup}
              onEditSession={(s) => setSessionModal(s)}
              onDeleteSession={handleDeleteSession}
            />
          )}
        </div>

        {searched.length > visible.length ? (
          <div className="flex justify-center border-t border-border/70 p-2.5">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 100)}
              className="inline-flex h-9 items-center rounded-lg border border-primary/20 bg-primary/10 px-4 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
            >
              {isEn ? "Show more" : "عرض المزيد"}{" "}
              <span className="ms-1 font-mono tabular-nums">
                ({visible.length}/{searched.length})
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {sessionModal !== undefined ? (
        <SessionModal
          session={sessionModal}
          teachers={teachers}
          subjects={subjects}
          enrollments={enrollments}
          students={students}
          onClose={() => setSessionModal(undefined)}
          onSave={handleSaveSession}
        />
      ) : null}
    </div>
  );
};
