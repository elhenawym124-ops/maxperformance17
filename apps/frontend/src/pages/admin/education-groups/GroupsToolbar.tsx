import React from "react";
import { useTranslation } from "react-i18next";
import {
  Users,
  Plus,
  Search,
  RefreshCw,
  Layers,
  GraduationCap,
  Sparkles,
  Clock,
  LayoutGrid,
  List,
  Wallet,
} from "lucide-react";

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
  embedded,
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
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/80">
        {!embedded && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                <Users className="w-3.5 h-3.5" />
                {t("education.groups.badge", isEn ? "Study Groups System" : "نظام المجموعات الدراسية (الجروبات)")}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {stats.activeGroups} {t("education.groups.activeNow", isEn ? "active groups" : "مجموعة نشطة حالياً")}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t("education.groups.title", isEn ? "Study Groups Management" : "إدارة المجموعات التعليمية")}
            </h1>
          </div>
        )}

        <div className="flex items-center gap-2.5">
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
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-card border border-border/70 p-4 rounded-xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">{t("education.groups.totalGroups", isEn ? "Total Groups" : "إجمالي المجموعات")}</span>
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-foreground">{stats.totalGroups}</div>
          <div className="text-[11px] text-muted-foreground">
            {stats.activeGroups} {t("education.groups.inProgressCount", isEn ? "in progress" : "قيد التشغيل")}
          </div>
        </div>

        <div className="bg-card border border-border/70 p-4 rounded-xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">{t("education.groups.enrolledStudents", isEn ? "Enrolled Students" : "الطلاب المسجلين")}</span>
            <GraduationCap className="w-4 h-4 text-success" />
          </div>
          <div className="text-2xl font-bold text-foreground">{stats.totalStudentsEnrolled}</div>
          <div className="text-[11px] text-success font-medium">
            {t("education.groups.activeInClasses", isEn ? "Active students in groups" : "طالب منتظم بالفصول")}
          </div>
        </div>

        <div className="bg-card border border-border/70 p-4 rounded-xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">{t("education.groups.occupancyRate", isEn ? "Occupancy Rate" : "نسبة الإشغال")}</span>
            <Sparkles className="w-4 h-4 text-warning" />
          </div>
          <div className="text-2xl font-bold text-foreground">{stats.capacityRatio}%</div>
          <div className="w-full bg-muted rounded-full h-1.5 mt-1 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                stats.capacityRatio > 85 ? "bg-warning" : "bg-success"
              }`}
              style={{ width: `${Math.min(stats.capacityRatio, 100)}%` }}
            />
          </div>
        </div>

        <div className="bg-card border border-border/70 p-4 rounded-xl shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">{t("education.groups.waitingLists", isEn ? "Waiting Lists" : "قوائم الانتظار")}</span>
            <Clock className="w-4 h-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-foreground">{stats.totalWaitingList}</div>
          <div className="text-[11px] text-muted-foreground">
            {t("education.groups.waitingForSeats", isEn ? "Awaiting open seats" : "طلاب بانتظار أماكن شاغرة")}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-card border border-border/70 p-3.5 rounded-xl shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2.5 flex-wrap">
          <div className="relative min-w-[200px] flex-1">
            <Search className={`w-4 h-4 text-muted-foreground absolute top-1/2 -translate-y-1/2 ${isEn ? "left-3" : "right-3"}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("education.groups.searchPlaceholder", isEn ? "Search by group name or code..." : "ابحث باسم المجموعة أو الكود...")}
              className={`w-full bg-background border border-input rounded-xl py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${
                isEn ? "ps-9 pe-3" : "pe-9 ps-3"
              }`}
            />
          </div>

          {enableSubjects && (
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="bg-background border border-input rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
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
            className="bg-background border border-input rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">{t("education.groups.allTeachers", isEn ? "All Instructors" : "جميع المعلمين")}</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-background border border-input rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">{t("education.groups.allStatuses", isEn ? "All Statuses" : "جميع الحالات")}</option>
            <option value="OPEN">{t("education.groups.statusOpen", isEn ? "Open for Enrollment" : "مفتوح للتسجيل")}</option>
            <option value="FULL">{t("education.groups.statusFull", isEn ? "Full" : "مكتمل العدد")}</option>
            <option value="IN_PROGRESS">{t("education.groups.statusInProgress", isEn ? "In Progress" : "قيد التشغيل")}</option>
            <option value="COMPLETED">{t("education.groups.statusCompleted", isEn ? "Completed" : "منتهي")}</option>
          </select>
        </div>

        {/* View Switcher */}
        <div className="flex items-center gap-1 border border-border/80 rounded-xl p-1 bg-muted/40 self-end md:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              viewMode === "grid" ? "bg-background shadow-xs text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label={t("education.groups.viewGrid", isEn ? "Grid View" : "عرض الكروت")} title={t("education.groups.viewGrid", isEn ? "Grid View" : "عرض الكروت")}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              viewMode === "table" ? "bg-background shadow-xs text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"
            }`}
            aria-label={t("education.groups.viewTable", isEn ? "Table View" : "عرض الجدول")} title={t("education.groups.viewTable", isEn ? "Table View" : "عرض الجدول")}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
}
