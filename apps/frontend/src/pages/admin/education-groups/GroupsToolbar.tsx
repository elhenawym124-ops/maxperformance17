import React from "react";
import { useTranslation } from "react-i18next";
import {
  Plus,
  Search,
  RefreshCw,
  LayoutGrid,
  List,
  Wallet,
} from "lucide-react";
import { EducationPageHeader } from "../education-management/EducationPageHeader";

export interface GroupsToolbarProps {
  embedded: boolean;
  isEn: boolean;
  stats: {
    totalGroups: number;
    activeGroups: number;
    totalStudentsEnrolled: number;
    totalWaitingList: number;
    capacityRatio: number;
  };
  showCollectionBoard: boolean;
  setShowCollectionBoard: React.Dispatch<React.SetStateAction<boolean>>;
  fetchData: () => Promise<void>;
  loading: boolean;
  handleStartNewGroup: () => void;
  enableSubjects: boolean;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  subjects: { id: string; name: string }[];
  selectedSubject: string;
  setSelectedSubject: React.Dispatch<React.SetStateAction<string>>;
  teachers: { id: string; name: string }[];
  selectedTeacher: string;
  setSelectedTeacher: React.Dispatch<React.SetStateAction<string>>;
  selectedStatus: string;
  setSelectedStatus: React.Dispatch<React.SetStateAction<string>>;
  viewMode: "grid" | "table";
  setViewMode: React.Dispatch<React.SetStateAction<"grid" | "table">>;
}

export function GroupsToolbar({
  isEn,
  stats,
  showCollectionBoard,
  setShowCollectionBoard,
  fetchData,
  loading,
  handleStartNewGroup,
  enableSubjects,
  search,
  setSearch,
  subjects,
  selectedSubject,
  setSelectedSubject,
  teachers,
  selectedTeacher,
  setSelectedTeacher,
  selectedStatus,
  setSelectedStatus,
  viewMode,
  setViewMode,
}: GroupsToolbarProps) {
  const { t } = useTranslation();

  return (
    <>
      <EducationPageHeader
        title={t("education.groups.title", isEn ? "Study Groups Management" : "إدارة المجموعات التعليمية")}
        actions={
          <>
            <button
              type="button"
              onClick={() => { setShowCollectionBoard((v) => !v); }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                showCollectionBoard
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
              title={isEn ? "Monthly collection board" : "لوحة التحصيل الشهري"}
            >
              <Wallet className="w-4 h-4" />
              {isEn ? "Collection board" : "لوحة التحصيل"}
            </button>

            <button
              type="button"
              onClick={fetchData}
              aria-label={t("education.common.refresh", isEn ? "Refresh Data" : "تحديث البيانات")} title={t("education.common.refresh", isEn ? "Refresh Data" : "تحديث البيانات")}
              className="p-2.5 rounded-xl border border-border/70 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={handleStartNewGroup}
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs sm:text-sm font-semibold rounded-xl hover:bg-primary/90 shadow-md shadow-primary/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              {t("education.groups.newGroup", isEn ? "Create New Group" : "إنشاء مجموعة جديدة")}
            </button>
          </>
        }
      />

      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
        {/* Figures: one strip with hairlines instead of separate cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 [&>*]:border-border/70 [&>*+*]:border-s max-sm:[&>*:nth-child(3)]:border-s-0 max-sm:[&>*:nth-child(n+3)]:border-t">
          {[
            {
              key: "groups",
              label: t("education.groups.totalGroups", isEn ? "Total Groups" : "إجمالي المجموعات"),
              value: String(stats.totalGroups),
              note: `${stats.activeGroups} ${t("education.groups.inProgressCount", isEn ? "in progress" : "قيد التشغيل")}`,
            },
            {
              key: "students",
              label: t("education.groups.enrolledStudents", isEn ? "Enrolled Students" : "الطلاب المسجلين"),
              value: String(stats.totalStudentsEnrolled),
            },
            {
              key: "occupancy",
              label: t("education.groups.occupancyRate", isEn ? "Occupancy Rate" : "نسبة الإشغال"),
              value: `${stats.capacityRatio}%`,
              warn: stats.capacityRatio > 85,
            },
            {
              key: "waiting",
              label: t("education.groups.waitingLists", isEn ? "Waiting Lists" : "قوائم الانتظار"),
              value: String(stats.totalWaitingList),
              warn: stats.totalWaitingList > 0,
            },
          ].map((cell) => (
            <div key={cell.key} className="min-w-0 px-4 py-3">
              <span className="block truncate text-xs font-medium text-muted-foreground">{cell.label}</span>
              <span
                className={`mt-1 block font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                  cell.warn ? "text-amber-600 dark:text-amber-500" : "text-foreground"
                }`}
              >
                {cell.value}
              </span>
              {cell.note ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{cell.note}</span> : null}
            </div>
          ))}
        </div>

        {/* Search, filters and view switch on the same surface */}
        <div className="flex flex-col gap-2 border-t border-border/70 p-3 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("education.groups.searchPlaceholder", isEn ? "Search by group name or code..." : "ابحث باسم المجموعة أو الكود...")}
              className="w-full rounded-lg border border-input bg-background py-1.5 pe-3 ps-9 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {enableSubjects && (
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="shrink-0 rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">{t("education.groups.allSubjects", isEn ? "All Subjects" : "جميع المواد")}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className="shrink-0 rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">{t("education.groups.allTeachers", isEn ? "All Instructors" : "جميع المعلمين")}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>

            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="shrink-0 rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">{t("education.groups.allStatuses", isEn ? "All Statuses" : "جميع الحالات")}</option>
              <option value="OPEN">{t("education.groups.statusOpen", isEn ? "Open for Enrollment" : "مفتوح للتسجيل")}</option>
              <option value="FULL">{t("education.groups.statusFull", isEn ? "Full" : "مكتمل العدد")}</option>
              <option value="IN_PROGRESS">{t("education.groups.statusInProgress", isEn ? "In Progress" : "قيد التشغيل")}</option>
              <option value="COMPLETED">{t("education.groups.statusCompleted", isEn ? "Completed" : "منتهي")}</option>
            </select>

            <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === "grid" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label={t("education.groups.viewGrid", isEn ? "Grid View" : "عرض الكروت")}
                title={t("education.groups.viewGrid", isEn ? "Grid View" : "عرض الكروت")}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-pressed={viewMode === "table"}
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === "table" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label={t("education.groups.viewTable", isEn ? "Table View" : "عرض الجدول")}
                title={t("education.groups.viewTable", isEn ? "Table View" : "عرض الجدول")}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
