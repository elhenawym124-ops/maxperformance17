import React from "react";
import { useTranslation } from "react-i18next";
import { Plus, RefreshCw, LayoutGrid, List, Wallet } from "lucide-react";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";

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

  const activeFilterCount =
    (enableSubjects && selectedSubject ? 1 : 0) +
    (selectedTeacher ? 1 : 0) +
    (selectedStatus ? 1 : 0);

  return (
    <>
      <EducationPageHeader
        tab="groups"
        count={stats.totalGroups}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowCollectionBoard((v) => !v)}
              aria-pressed={showCollectionBoard}
              title={isEn ? "Monthly collection board" : "لوحة التحصيل الشهري"}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors sm:h-9 ${
                showCollectionBoard
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border/70 bg-card text-foreground hover:bg-muted"
              }`}
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? "Collection board" : "لوحة التحصيل"}</span>
            </button>

            <button
              type="button"
              onClick={fetchData}
              aria-label={String(t("education.common.refresh", isEn ? "Refresh" : "تحديث"))}
              title={String(t("education.common.refresh", isEn ? "Refresh" : "تحديث"))}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleStartNewGroup}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("education.groups.newGroup", isEn ? "Add group" : "إضافة مجموعة")}</span>
            </button>
          </>
        }
      />

      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationStatStrip
          items={[
            {
              key: "groups",
              label: t("education.groups.totalGroups", isEn ? "Groups" : "المجموعات"),
              value: stats.totalGroups,
            },
            {
              key: "students",
              label: t("education.groups.enrolledStudents", isEn ? "Students" : "الطلاب"),
              value: stats.totalStudentsEnrolled,
            },
            {
              key: "occupancy",
              label: t("education.groups.occupancyRate", isEn ? "Occupancy" : "الإشغال"),
              value: `${stats.capacityRatio}%`,
              tone: stats.capacityRatio > 85 ? "warning" : undefined,
            },
            {
              key: "waiting",
              label: t("education.groups.waitingLists", isEn ? "Waitlist" : "الانتظار"),
              value: stats.totalWaitingList,
              tone: stats.totalWaitingList > 0 ? "warning" : undefined,
            },
          ]}
        />

        <div className="border-t border-border/70">
          <EducationFilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: t(
                "education.groups.searchPlaceholder",
                isEn ? "Search by group name or code..." : "ابحث باسم المجموعة أو الكود...",
              ),
            }}
            activeCount={activeFilterCount}
            onReset={() => {
              setSelectedSubject("");
              setSelectedTeacher("");
              setSelectedStatus("");
            }}
            trailing={
              <div
                role="group"
                aria-label={isEn ? "View mode" : "طريقة العرض"}
                className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-pressed={viewMode === "grid"}
                  aria-label={String(t("education.groups.viewGrid", isEn ? "Grid view" : "عرض الكروت"))}
                  title={String(t("education.groups.viewGrid", isEn ? "Grid view" : "عرض الكروت"))}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                    viewMode === "grid"
                      ? "bg-background text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  aria-label={String(t("education.groups.viewTable", isEn ? "Table view" : "عرض الجدول"))}
                  title={String(t("education.groups.viewTable", isEn ? "Table view" : "عرض الجدول"))}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                    viewMode === "table"
                      ? "bg-background text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            }
          >
            {enableSubjects ? (
              <select
                aria-label={String(t("education.groups.allSubjects", isEn ? "All subjects" : "جميع المواد"))}
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className={EDUCATION_FILTER_FIELD}
              >
                <option value="">{t("education.groups.allSubjects", isEn ? "All subjects" : "جميع المواد")}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              aria-label={String(t("education.groups.allTeachers", isEn ? "All teachers" : "كل المدرسين"))}
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="">{t("education.groups.allTeachers", isEn ? "All teachers" : "كل المدرسين")}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>

            <select
              aria-label={String(t("education.groups.allStatuses", isEn ? "All statuses" : "جميع الحالات"))}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="">{t("education.groups.allStatuses", isEn ? "All statuses" : "جميع الحالات")}</option>
              <option value="OPEN">{t("education.groups.statusOpen", isEn ? "Open for enrollment" : "مفتوح للتسجيل")}</option>
              <option value="FULL">{t("education.groups.statusFull", isEn ? "Full" : "مكتمل العدد")}</option>
              <option value="IN_PROGRESS">{t("education.groups.statusInProgress", isEn ? "In progress" : "قيد التشغيل")}</option>
              <option value="COMPLETED">{t("education.groups.statusCompleted", isEn ? "Completed" : "منتهي")}</option>
            </select>
          </EducationFilterBar>
        </div>
      </section>
    </>
  );
}
