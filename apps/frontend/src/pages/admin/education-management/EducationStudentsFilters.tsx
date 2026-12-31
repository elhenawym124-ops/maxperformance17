import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Plus, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import type { EducationSubject, EducationPackage, EducationTeacher } from "./types";

export interface StudentFilterState {
  search: string;
  status: string; // 'all' | 'active' | 'inactive'
  grade: string;
  subjectId: string;
  packageId: string;
  teacherId?: string;
  paymentState?: string; // 'all' | 'paid' | 'partial' | 'overdue'
  dateFrom?: string;
  dateTo?: string;
  level?: string; // '1'..'15'
  groupId?: string;
  sortBy: string;
  sortDir: "asc" | "desc";
}

export interface EducationStudentsFiltersProps {
  filters: StudentFilterState;
  onFilterChange: (updates: Partial<StudentFilterState>) => void;
  onResetFilters: () => void;
  gradesList: string[];
  subjects: EducationSubject[];
  packages?: EducationPackage[];
  teachers?: EducationTeacher[];
  groups?: Array<{ id: string; name: string }>;
  enableSubjects?: boolean;
  totalStudents: number;
  filteredCount: number;
  onOpenAddModal: () => void;
  onExport: () => void;
}

const selectClass =
  "w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

export const EducationStudentsFilters: React.FC<EducationStudentsFiltersProps> = ({
  filters,
  onFilterChange,
  onResetFilters,
  gradesList,
  subjects,
  packages = [],
  teachers = [],
  groups = [],
  enableSubjects = false,
  totalStudents,
  filteredCount,
  onOpenAddModal,
  onExport,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!advancedOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAdvancedOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advancedOpen]);

  const hasActiveFilters =
    Boolean(filters.search?.trim()) ||
    (filters.status && filters.status !== "all") ||
    Boolean(filters.grade) ||
    Boolean(filters.subjectId) ||
    Boolean(filters.packageId) ||
    Boolean(filters.teacherId && filters.teacherId !== "all") ||
    Boolean(filters.paymentState && filters.paymentState !== "all") ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    Boolean(filters.level && filters.level !== "all") ||
    Boolean(filters.groupId && filters.groupId !== "all");

  const chips: Array<{ label: string; clear: Partial<StudentFilterState> }> = [];
  if (enableSubjects && filters.subjectId) {
    const sub = subjects.find((s) => s.id === filters.subjectId);
    chips.push({
      label: `${isEn ? "Subject" : "المادة"}: ${sub?.name || filters.subjectId}`,
      clear: { subjectId: "" },
    });
  }
  if (!enableSubjects && filters.packageId) {
    const pkg = packages.find((p) => p.id === filters.packageId);
    chips.push({
      label: `${isEn ? "Package" : "الباقة"}: ${pkg?.name || filters.packageId}`,
      clear: { packageId: "" },
    });
  }
  if (filters.teacherId) {
    const teacher = teachers.find((x) => x.id === filters.teacherId);
    chips.push({
      label: `${isEn ? "Teacher" : "المدرس"}: ${teacher?.name || filters.teacherId}`,
      clear: { teacherId: "" },
    });
  }
  if (filters.groupId) {
    const group = groups.find((x) => x.id === filters.groupId);
    chips.push({
      label: `${isEn ? "Group" : "المجموعة"}: ${group?.name || filters.groupId}`,
      clear: { groupId: "" },
    });
  }
  if (filters.level) {
    chips.push({
      label: isEn ? `Level ${filters.level}` : `المستوى ${filters.level}`,
      clear: { level: "" },
    });
  }
  if (filters.dateFrom) {
    chips.push({
      label: `${isEn ? "From" : "من"}: ${filters.dateFrom}`,
      clear: { dateFrom: "" },
    });
  }
  if (filters.dateTo) {
    chips.push({
      label: `${isEn ? "To" : "إلى"}: ${filters.dateTo}`,
      clear: { dateTo: "" },
    });
  }

  return (
    <>
      <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3 sm:p-4" dir={isEn ? "ltr" : "rtl"}>
        {/* Title + Primary Actions */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-foreground">
              {t("education.students.title", isEn ? "Students Management" : "إدارة الطلاب")}
            </h2>
            {hasActiveFilters && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                {isEn
                  ? `${filteredCount} of ${totalStudents} students`
                  : `${filteredCount} من ${totalStudents} طالب`}
              </span>
            )}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={onExport}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/80 bg-muted/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              title={isEn ? "Export filtered students as CSV" : "تصدير الطلاب المفلترين كـ CSV"}
            >
              <Download className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{isEn ? "Export CSV" : "تصدير CSV"}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("education.students.addStudent", isEn ? "Add Student" : "إضافة طالب")}
            </button>
          </div>
        </div>

        {/* Search + Quick Filters */}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 lg:flex-1">
            <Search className="absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              className="w-full rounded-lg border border-input bg-background ps-9 pe-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder={
                isEn
                  ? "Search by name, code, phone, guardian..."
                  : "بحث بالاسم، الكود، الهاتف، ولي الأمر..."
              }
              value={filters.search}
              onChange={(e) => onFilterChange({ search: e.target.value })}
            />
          </div>

          <div className="-mx-1 flex min-w-0 items-center gap-2 px-1 pb-0.5 lg:mx-0 lg:flex-none lg:px-0 lg:pb-0">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar lg:overflow-visible">
            <label className="min-w-[132px]">
              <span className="sr-only">{isEn ? "Status" : "الحالة"}</span>
              <select
                value={filters.status}
                onChange={(e) => onFilterChange({ status: e.target.value })}
                className={selectClass}
                aria-label={isEn ? "Status Filter" : "فلتر الحالة"}
              >
                <option value="all">{isEn ? "All Statuses" : "جميع الحالات"}</option>
                <option value="active">{isEn ? "Active Only" : "نشط فقط"}</option>
                <option value="inactive">{isEn ? "Inactive Only" : "معطل فقط"}</option>
              </select>
            </label>

            <label className="min-w-[140px]">
              <span className="sr-only">{isEn ? "Grade" : "الصف"}</span>
              <select
                value={filters.grade}
                onChange={(e) => onFilterChange({ grade: e.target.value })}
                className={selectClass}
                aria-label={isEn ? "Grade Filter" : "فلتر الصف"}
              >
                <option value="">{isEn ? "All Grades" : "جميع الصفوف"}</option>
                {gradesList.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-[150px]">
              <span className="sr-only">{isEn ? "Payment status" : "حالة السداد"}</span>
              <select
                value={filters.paymentState || "all"}
                onChange={(e) => onFilterChange({ paymentState: e.target.value })}
                className={selectClass}
                aria-label={isEn ? "Payment Status Filter" : "فلتر حالة السداد"}
              >
                <option value="all">{isEn ? "All Payment Statuses" : "كل حالات السداد"}</option>
                <option value="paid">{isEn ? "Fully Paid" : "مدفوع بالكامل"}</option>
                <option value="partial">{isEn ? "Partially Paid" : "مدفوع جزئياً"}</option>
                <option value="overdue">{isEn ? "Unpaid" : "غير مدفوع"}</option>
              </select>
            </label>

            </div>

            <button
              type="button"
              onClick={() => setAdvancedOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              aria-expanded={advancedOpen}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{isEn ? "Filters" : "فلاتر"}</span>
              {chips.length > 0 && (
                <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {chips.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Active Advanced Filter Chips */}
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2">
            {chips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => onFilterChange(chip.clear)}
                className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-[11px] text-foreground hover:bg-muted"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            ))}
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{isEn ? "Reset all" : "مسح الكل"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Advanced Filters Drawer */}
      {advancedOpen && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? "Advanced filters" : "فلاتر إضافية"}
          dir={isEn ? "ltr" : "rtl"}
        >
          <button
            type="button"
            aria-label={isEn ? "Close filters" : "إغلاق الفلاتر"}
            onClick={() => setAdvancedOpen(false)}
            className="absolute inset-0 bg-foreground/30"
          />
          <aside className="absolute inset-y-0 end-0 flex w-full max-w-sm flex-col border-s border-border/70 bg-card shadow-2xl">
            <header className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">
                {isEn ? "Filters" : "فلاتر إضافية"}
              </h3>
              <button
                type="button"
                onClick={() => setAdvancedOpen(false)}
                aria-label={isEn ? "Close" : "إغلاق"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">
                  {enableSubjects ? (isEn ? "Subject" : "المادة") : (isEn ? "Package" : "الباقة")}
                </span>
                {enableSubjects ? (
                  <select
                    value={filters.subjectId}
                    onChange={(e) => onFilterChange({ subjectId: e.target.value })}
                    className={selectClass}
                    aria-label={isEn ? "Subject Filter" : "فلتر المادة"}
                  >
                    <option value="">{isEn ? "All Subjects" : "جميع المواد"}</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={filters.packageId}
                    onChange={(e) => onFilterChange({ packageId: e.target.value })}
                    className={selectClass}
                    aria-label={isEn ? "Package Filter" : "فلتر الكورس/الباقة"}
                  >
                    <option value="">{isEn ? "All Packages" : "جميع الباقات والكورسات"}</option>
                    {packages.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name}
                      </option>
                    ))}
                  </select>
                )}
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">{isEn ? "Group" : "المجموعة"}</span>
                <select
                  value={filters.groupId || ""}
                  onChange={(e) => onFilterChange({ groupId: e.target.value })}
                  className={selectClass}
                  aria-label={isEn ? "Group Filter" : "فلتر المجموعة"}
                >
                  <option value="">{isEn ? "All Groups" : "جميع المجموعات"}</option>
                  {groups.map((grp) => (
                    <option key={grp.id} value={grp.id}>
                      {grp.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">{isEn ? "Teacher" : "المدرس"}</span>
                <select
                  value={filters.teacherId || ""}
                  onChange={(e) => onFilterChange({ teacherId: e.target.value })}
                  className={selectClass}
                  aria-label={isEn ? "Teacher Filter" : "فلتر المدرّس"}
                >
                  <option value="">{isEn ? "All Teachers" : "جميع المدرّسين"}</option>
                  {teachers.map((teach) => (
                    <option key={teach.id} value={teach.id}>
                      {teach.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-muted-foreground">{isEn ? "Level" : "المستوى"}</span>
                <select
                  value={filters.level || ""}
                  onChange={(e) => onFilterChange({ level: e.target.value })}
                  className={selectClass}
                  aria-label={isEn ? "Level Filter" : "فلتر المستوى"}
                >
                  <option value="">{isEn ? "All Levels" : "جميع المستويات"}</option>
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((lvl) => (
                    <option key={lvl} value={String(lvl)}>
                      {isEn ? `Level ${lvl}` : `المستوى ${lvl}`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-muted-foreground">{isEn ? "From" : "من"}</span>
                  <input
                    type="date"
                    value={filters.dateFrom || ""}
                    onChange={(e) => onFilterChange({ dateFrom: e.target.value })}
                    className={selectClass}
                    aria-label={isEn ? "Registration Date From" : "تاريخ التسجيل من"}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-muted-foreground">{isEn ? "To" : "إلى"}</span>
                  <input
                    type="date"
                    value={filters.dateTo || ""}
                    onChange={(e) => onFilterChange({ dateTo: e.target.value })}
                    className={selectClass}
                    aria-label={isEn ? "Registration Date To" : "تاريخ التسجيل إلى"}
                  />
                </label>
              </div>
            </div>

            <footer className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  onResetFilters();
                  setAdvancedOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isEn ? "Reset all" : "إعادة تعيين الفلاتر"}</span>
              </button>
              <button
                type="button"
                onClick={() => setAdvancedOpen(false)}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {isEn ? "Done" : "تم"}
              </button>
            </footer>
          </aside>
        </div>
      )}
    </>
  );
};
