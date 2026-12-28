import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Download, Plus, RotateCcw, Users } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import type {
  EducationStudent,
  Customer,
  EducationSubject,
  EducationPackage,
  EducationTeacher,
} from "./types";
import { StudentModal } from "./StudentModal";
import { EducationStudentsFilters } from "./EducationStudentsFilters";
import { EducationStudentsTable } from "./EducationStudentsTable";
import { EducationStudentsMobileCards } from "./EducationStudentsMobileCards";
import { EducationStudentsPagination } from "./EducationStudentsPagination";
import { EducationStudentsBulkBar } from "./EducationStudentsBulkBar";
import { useStudentsListQuery } from "./useStudentsListQuery";
import { useStudentsBulkActions } from "./useStudentsBulkActions";
import { exportStudentsCsv } from "./studentsCsv";
import { EducationPageHeader } from "./EducationPageHeader";

export interface EducationStudentsTabProps {
  students: EducationStudent[];
  studentsTotal?: number;
  studentsTotalAll?: number;
  studentsTotalPages?: number;
  studentsLoading?: boolean;
  onStudentsQuery?: (query: any) => Promise<any>;
  subjects: EducationSubject[];
  packages?: EducationPackage[];
  teachers?: EducationTeacher[];
  enableSubjects?: boolean;
  customers: Customer[];
  customerResults: Customer[];
  studentSearch: string;
  setStudentSearch: (q: string) => void;
  studentModal: Partial<EducationStudent> | null | undefined;
  setStudentModal: (s: Partial<EducationStudent> | null | undefined) => void;
  searchCustomers: (q: string) => Promise<void>;
  handleSaveStudent: (d: Partial<EducationStudent>) => Promise<EducationStudent | null | void>;
  handleToggleStudent: (id: string, current: boolean) => Promise<void>;
  handleDeleteStudent: (id: string) => Promise<void>;
}

const StudentsSkeleton: React.FC = () => (
  <div className="space-y-3 border-t border-border/70 p-4">
    {[0, 1, 2, 3, 4].map((row) => (
      <div key={row} className="flex animate-pulse items-center gap-3">
        <div className="h-4 w-4 rounded bg-muted" />
        <div className="h-8 w-8 rounded-lg bg-muted" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3 w-1/3 rounded bg-muted" />
          <div className="h-2.5 w-1/4 rounded bg-muted" />
        </div>
        <div className="hidden h-2.5 w-20 rounded bg-muted sm:block" />
        <div className="h-5 w-14 rounded-full bg-muted" />
      </div>
    ))}
  </div>
);

export const EducationStudentsTab: React.FC<EducationStudentsTabProps> = ({
  students,
  studentsTotal,
  studentsTotalAll,
  studentsTotalPages = 1,
  studentsLoading = false,
  onStudentsQuery,
  subjects,
  packages = [],
  teachers = [],
  enableSubjects = false,
  customers,
  customerResults,
  studentSearch,
  setStudentSearch,
  studentModal,
  setStudentModal,
  searchCustomers,
  handleSaveStudent,
  handleToggleStudent,
  handleDeleteStudent,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const {
    filterState,
    currentPage,
    pageSize,
    updateParams,
    handleFilterChange,
    handleResetFilters,
    handleSortHeader,
    buildCurrentQuery,
    hasActiveFilters,
    gradesList,
  } = useStudentsListQuery({
    students,
    studentSearch,
    setStudentSearch,
    onStudentsQuery,
  });

  const {
    selectedIds,
    selectedGroupId,
    setSelectedGroupId,
    groups,
    bulkLoading,
    actionError,
    setActionError,
    toggleSelectAll,
    toggleSelect,
    clearSelection,
    bulkStatus,
    bulkAddToGroup,
  } = useStudentsBulkActions({
    students,
    isEn,
    buildCurrentQuery,
    onStudentsQuery,
  });

  // Roster total stays the unfiltered tenant count even when opened from a filtered URL.
  const baselineTotalRef = useRef<number>(studentsTotal ?? students.length);
  useEffect(() => {
    if (!hasActiveFilters && studentsTotal !== undefined && studentsTotal > 0) {
      baselineTotalRef.current = studentsTotal;
    }
  }, [hasActiveFilters, studentsTotal]);

  const serverCount = studentsTotal !== undefined ? studentsTotal : students.length;
  const rosterTotal =
    studentsTotalAll !== undefined && studentsTotalAll > 0
      ? studentsTotalAll
      : baselineTotalRef.current || 0;
  const totalCount = !hasActiveFilters ? serverCount : rosterTotal || serverCount;

  const handleExportCsv = useCallback(async () => {
    setActionError(null);
    try {
      const { empty } = await exportStudentsCsv(filterState, isEn);
      if (empty) {
        const msg = isEn
          ? "No students matching filters to export"
          : "لا يوجد طلاب مطابقين للفلاتر لتصديرهم";
        setActionError(msg);
        toast.error(msg);
      }
    } catch (err: any) {
      const msg = err?.message || (isEn ? "Failed to export students data" : "فشل تصدير بيانات الطلاب");
      setActionError(msg);
      toast.error(msg);
    }
  }, [filterState, isEn, setActionError]);

  const pendingStudent = pendingDeleteId ? students.find((s) => s.id === pendingDeleteId) : null;
  const handleConfirmDelete = async () => {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (id) await handleDeleteStudent(id);
  };

  const showEmpty = students.length === 0 && !studentsLoading;
  const showSkeleton = studentsLoading && students.length === 0;

  return (
    <div className="space-y-3.5">
      <EducationPageHeader
        title={t("education.students.title", isEn ? "Students" : "إدارة الطلاب")}
        count={totalCount}
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97]"
              title={isEn ? "Export filtered students as CSV" : "تصدير الطلاب المفلترين كـ CSV"}
            >
              <Download className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              {isEn ? "Export CSV" : "تصدير CSV"}
            </button>
            <button
              type="button"
              onClick={() => setStudentModal({})}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-transform hover:bg-primary/90 active:scale-[0.97]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("education.students.addStudent", isEn ? "Add Student" : "إضافة طالب")}
            </button>
          </>
        }
      />

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
          dir={isEn ? "ltr" : "rtl"}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="cursor-pointer text-xs hover:underline"
          >
            {isEn ? "Dismiss" : "إغلاق"}
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <EducationStudentsFilters
        filters={filterState}
        onFilterChange={handleFilterChange}
        onResetFilters={handleResetFilters}
        gradesList={gradesList}
        subjects={subjects}
        packages={packages}
        teachers={teachers}
        groups={groups}
        enableSubjects={enableSubjects}
        totalStudents={totalCount}
        filteredCount={serverCount}
      />

      {showSkeleton ? (
        <StudentsSkeleton />
      ) : showEmpty ? (
        <div
          className="flex flex-col items-center justify-center gap-3 border-t border-border/70 p-8 text-center"
          dir={isEn ? "ltr" : "rtl"}
        >
          <Users className="h-8 w-8 text-muted-foreground/60" />
          <p className="text-sm font-semibold text-foreground">
            {isEn ? "No results" : "لا توجد نتائج"}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isEn ? "Clear Filters" : "مسح الفلاتر"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStudentModal({})}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {isEn ? "Add Student" : "إضافة طالب"}
            </button>
          )}
        </div>
      ) : (
        <>
          {studentsLoading && (
            <div className="h-0.5 animate-pulse rounded-full bg-primary/50" aria-label={isEn ? "Loading" : "جاري التحميل"} />
          )}

          <EducationStudentsTable
            students={students}
            sortBy={filterState.sortBy}
            sortDir={filterState.sortDir}
            selectedIds={selectedIds}
            onSort={handleSortHeader}
            onSelectAll={toggleSelectAll}
            onSelectStudent={toggleSelect}
            onEdit={(student) => setStudentModal(student)}
            onToggleStatus={handleToggleStudent}
            onDelete={(id) => setPendingDeleteId(id)}
          />

          <EducationStudentsMobileCards
            students={students}
            selectedIds={selectedIds}
            onSelectStudent={toggleSelect}
            onEdit={(student) => setStudentModal(student)}
            onToggleStatus={handleToggleStudent}
            onDelete={(id) => setPendingDeleteId(id)}
          />

          <EducationStudentsPagination
            currentPage={currentPage}
            totalPages={studentsTotalPages}
            pageSize={pageSize}
            totalItems={totalCount}
            filteredCount={serverCount}
            onPageChange={(page) => updateParams({ page })}
            onPageSizeChange={(newSize) => updateParams({ pageSize: newSize, page: 1 })}
          />
        </>
      )}
      </section>

      <EducationStudentsBulkBar
        selectedCount={selectedIds.size}
        groups={groups}
        selectedGroupId={selectedGroupId}
        onGroupChange={setSelectedGroupId}
        loading={bulkLoading}
        onActivate={() => bulkStatus(true)}
        onDeactivate={() => bulkStatus(false)}
        onAddToGroup={bulkAddToGroup}
        onClear={clearSelection}
        isEn={isEn}
      />

      {studentModal !== undefined && (
        <StudentModal
          key={studentModal?.id || "new"}
          student={studentModal}
          subjects={subjects}
          enableSubjects={enableSubjects}
          customers={customers}
          customerResults={customerResults}
          packages={packages}
          onCustomerSearch={searchCustomers}
          onClose={() => setStudentModal(undefined)}
          onSave={handleSaveStudent}
        />
      )}

      <ConfirmDialog
        open={pendingDeleteId !== null}
        title={isEn ? "Delete student" : "حذف الطالب"}
        content={
          pendingStudent
            ? isEn
              ? `Delete ${`${pendingStudent.firstName || ""} ${pendingStudent.lastName || ""}`.trim()} permanently?`
              : `حذف ${`${pendingStudent.firstName || ""} ${pendingStudent.lastName || ""}`.trim()} نهائياً؟`
            : (isEn ? "Delete this student permanently?" : "حذف الطالب نهائياً؟")
        }
        confirmLabel={isEn ? "Delete" : "حذف"}
        cancelLabel={isEn ? "Cancel" : "إلغاء"}
        confirmColor="error"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
};
