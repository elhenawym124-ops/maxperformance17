import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, BookOpen } from "lucide-react";
import type { EducationStudent } from "./types";
import { EducationStudentActions } from "./EducationStudentActions";

export interface EducationStudentsTableProps {
  students: EducationStudent[];
  sortBy: string;
  sortDir: "asc" | "desc";
  selectedIds?: Set<string>;
  onSort: (column: string) => void;
  onSelectAll?: () => void;
  onSelectStudent?: (id: string) => void;
  onEdit: (student: EducationStudent) => void;
  onToggleStatus: (id: string, current: boolean) => Promise<void>;
  onDelete: (id: string) => void;
}

export const EducationStudentsTable: React.FC<EducationStudentsTableProps> = ({
  students,
  sortBy,
  sortDir,
  selectedIds = new Set(),
  onSort,
  onSelectAll,
  onSelectStudent,
  onEdit,
  onToggleStatus,
  onDelete,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const renderSortIcon = (column: string) => {
    if (sortBy !== column) return null;
    return sortDir === "asc" ? (
      <ArrowUp className="inline ms-1 h-3 w-3 shrink-0 text-primary" />
    ) : (
      <ArrowDown className="inline ms-1 h-3 w-3 shrink-0 text-primary" />
    );
  };

  const sortHeaderClass =
    "inline-flex items-center text-start font-semibold text-muted-foreground transition-colors hover:text-foreground";

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString(isEn ? "en-US" : "ar-EG", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  const formatCurrency = (amount?: number) => {
    if (amount === undefined || amount === null) return "—";
    return `${amount.toLocaleString(isEn ? "en-US" : "ar-EG")} ${isEn ? "EGP" : "ج.م"}`;
  };

  const isAllSelected = students.length > 0 && students.every((s) => selectedIds.has(s.id));
  const isSomeSelected = students.some((s) => selectedIds.has(s.id)) && !isAllSelected;

  return (
    <div
      className="hidden overflow-hidden rounded-xl border border-border/70 bg-card md:block"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="max-h-[calc(100vh-260px)] overflow-x-auto overflow-y-auto">
        <table className="w-full min-w-[860px] border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted/70 text-muted-foreground">
              <th className="w-9 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = isSomeSelected;
                  }}
                  onChange={() => onSelectAll && onSelectAll()}
                  aria-label={isEn ? "Select all students" : "تحديد كل الطلاب"}
                  className="h-4 w-4 cursor-pointer rounded border-border text-primary focus:ring-primary/20"
                />
              </th>

              <th
                className="px-3 py-2.5 text-start"
                aria-sort={sortBy === "name" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => onSort("name")} className={sortHeaderClass}>
                  <span>{isEn ? "Student" : "الطالب"}</span>
                  {renderSortIcon("name")}
                </button>
              </th>

              <th
                className="px-3 py-2.5 text-start"
                aria-sort={sortBy === "grade" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => onSort("grade")} className={sortHeaderClass}>
                  <span>{isEn ? "Grade / Level" : "الصف / المستوى"}</span>
                  {renderSortIcon("grade")}
                </button>
              </th>

              <th className="px-3 py-2.5 text-start">
                <span>{isEn ? "Package / Group" : "الباقة / المجموعة"}</span>
              </th>

              <th
                className="px-3 py-2.5 text-start"
                aria-sort={sortBy === "remaining" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => onSort("remaining")} className={sortHeaderClass}>
                  <span>{isEn ? "Paid / Due" : "المدفوع / المتبقي"}</span>
                  {renderSortIcon("remaining")}
                </button>
              </th>

              <th
                className="px-3 py-2.5 text-start"
                aria-sort={sortBy === "createdAt" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => onSort("createdAt")} className={sortHeaderClass}>
                  <span>{isEn ? "Reg. Date" : "تاريخ التسجيل"}</span>
                  {renderSortIcon("createdAt")}
                </button>
              </th>

              <th
                className="px-3 py-2.5 text-start"
                aria-sort={sortBy === "status" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => onSort("status")} className={sortHeaderClass}>
                  <span>{isEn ? "Status" : "الحالة"}</span>
                  {renderSortIcon("status")}
                </button>
              </th>

              <th className="sticky end-0 z-20 border-s border-border/70 bg-card px-3 py-2.5 text-end">
                <span>{isEn ? "Actions" : "الإجراءات"}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {students.map((s) => {
              const activeEnrollment = s.enrollments?.[0];
              const packageName = activeEnrollment?.package?.name;
              const teacherName = activeEnrollment?.teacher?.name;
              const totalAmount = activeEnrollment?.finalAmount ?? activeEnrollment?.package?.price ?? 0;
              const amountPaid = activeEnrollment?.amountPaid ?? 0;
              const remainingAmount = Math.max(0, totalAmount - amountPaid);
              const rawPayment = String(activeEnrollment?.paymentStatus || "PENDING").toUpperCase();
              const paymentStatus = (() => {
                if (totalAmount > 0) {
                  if (amountPaid >= totalAmount) return "PAID";
                  return amountPaid > 0 ? "PARTIAL" : "PENDING";
                }
                if (rawPayment === "COMPLETED" || rawPayment === "PAID") return "PAID";
                if (rawPayment === "PARTIALLY_PAID" || rawPayment === "PARTIAL") return "PARTIAL";
                return "PENDING";
              })();
              const isSelected = selectedIds.has(s.id);
              const groupName = (s as any).groupName;
              const registrationDate = (s as any).createdAt || activeEnrollment?.enrollmentDate;

              return (
                <tr
                  key={s.id}
                  className={`group transition-colors ${isSelected ? "bg-primary/5" : ""} ${
                    !s.isActive ? "bg-muted/10" : ""
                  }`}
                >
                  <td className="px-3 py-2.5 text-center align-middle">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onSelectStudent && onSelectStudent(s.id)}
                      aria-label={`${isEn ? "Select student" : "تحديد الطالب"} ${s.firstName}`}
                      className="h-4 w-4 cursor-pointer rounded border-border text-primary focus:ring-primary/20"
                    />
                  </td>

                  <td className="px-3 py-2.5 align-middle">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-xs font-bold text-primary">
                        {s.firstName?.[0] || "ط"}
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/admin/education/student/${s.id}`}
                          className="block truncate text-[13px] font-semibold text-foreground transition-colors hover:text-primary"
                        >
                          {`${s.firstName || ""} ${s.lastName || ""}`.trim()}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                          {s.code && (
                            <span className="font-mono font-semibold text-primary" dir="ltr">
                              #{s.code}
                            </span>
                          )}
                          {s.phone && (
                            <span className="font-mono" dir="ltr">
                              {s.phone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-2.5 align-middle">
                    <div className="text-xs font-medium text-foreground">
                      {s.grade || <span className="text-muted-foreground">—</span>}
                    </div>
                    {s.currentLevel !== undefined && s.currentLevel !== null && String(s.currentLevel).trim() !== "" && (
                      <span className="mt-0.5 inline-flex rounded border border-border/60 bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {isEn ? `Lvl ${s.currentLevel}` : `المستوى ${s.currentLevel}`}
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-middle">
                    <div className="max-w-[200px]">
                      {packageName ? (
                        <span className="flex items-center gap-1 text-xs font-medium text-foreground">
                          <BookOpen className="h-3 w-3 shrink-0 text-primary" />
                          <span className="truncate">{packageName}</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {[groupName, teacherName].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-2.5 align-middle">
                    {activeEnrollment ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="whitespace-nowrap text-[11px] tabular-nums text-foreground">
                          {isEn ? `Paid ${formatCurrency(amountPaid)}` : `مدفوع ${formatCurrency(amountPaid)}`}
                        </span>
                        {remainingAmount > 0 && (
                          <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-warning">
                            {isEn ? `Due ${formatCurrency(remainingAmount)}` : `متبقي ${formatCurrency(remainingAmount)}`}
                          </span>
                        )}
                        <span
                          className={`mt-0.5 inline-flex w-fit items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                            paymentStatus === "PAID"
                              ? "border-success/20 bg-success/10 text-success"
                              : paymentStatus === "PARTIAL"
                              ? "border-warning/20 bg-warning/10 text-warning"
                              : "border-destructive/20 bg-destructive/10 text-destructive"
                          }`}
                        >
                          {paymentStatus === "PAID"
                            ? (isEn ? "Paid" : "مدفوع")
                            : paymentStatus === "PARTIAL"
                            ? (isEn ? "Partial" : "جزئي")
                            : (isEn ? "Unpaid" : "غير مسدد")}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 align-middle text-[11px] tabular-nums text-muted-foreground">
                    {formatDate(registrationDate)}
                  </td>

                  <td className="px-3 py-2.5 align-middle">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        s.isActive
                          ? "border-success/20 bg-success/10 text-success"
                          : "border-destructive/20 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {s.isActive
                        ? t("education.statuses.ACTIVE", isEn ? "Active" : "نشط")
                        : t("education.statuses.INACTIVE", isEn ? "Inactive" : "معطل")}
                    </span>
                  </td>

                  <td
                    className={`sticky end-0 z-10 border-s border-border/70 px-3 py-2.5 align-middle ${
                      isSelected ? "bg-primary/5" : "bg-card group-hover:bg-muted/30"
                    }`}
                  >
                    <EducationStudentActions
                      student={s}
                      isEn={isEn}
                      onEdit={onEdit}
                      onToggleStatus={onToggleStatus}
                      onDelete={onDelete}
                    />
                  </td>
                </tr>
              );
            })}

            {students.length === 0 && (
              <tr>
                <td colSpan={8} className="py-12 text-center text-xs text-muted-foreground">
                  {t("education.students.empty", isEn ? "No students found" : "لا توجد نتائج")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
