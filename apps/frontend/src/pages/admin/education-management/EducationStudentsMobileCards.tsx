import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, Phone } from "lucide-react";
import type { EducationStudent } from "./types";
import { EducationStudentActions } from "./EducationStudentActions";

export interface EducationStudentsMobileCardsProps {
  students: EducationStudent[];
  selectedIds?: Set<string>;
  onSelectStudent?: (id: string) => void;
  onEdit: (student: EducationStudent) => void;
  onToggleStatus: (id: string, current: boolean) => Promise<void>;
  onDelete: (id: string) => void;
}

export const EducationStudentsMobileCards: React.FC<EducationStudentsMobileCardsProps> = ({
  students,
  selectedIds = new Set(),
  onSelectStudent,
  onEdit,
  onToggleStatus,
  onDelete,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const formatCurrency = (amount: number) =>
    `${amount.toLocaleString(isEn ? "en-US" : "ar-EG")} ${isEn ? "EGP" : "ج.م"}`;

  return (
    <div
      className="divide-y divide-border/70 overflow-hidden border-t border-border/70 md:hidden"
      dir={isEn ? "ltr" : "rtl"}
    >
      {students.map((s) => {
        const activeEnrollment = s.enrollments?.[0];
        const packageName = activeEnrollment?.package?.name;
        const teacherName = activeEnrollment?.teacher?.name;
        const totalAmount = activeEnrollment?.finalAmount ?? activeEnrollment?.package?.price ?? 0;
        const amountPaid = activeEnrollment?.amountPaid ?? 0;
        const remainingAmount = Math.max(0, totalAmount - amountPaid);
        const rawPayment = String(activeEnrollment?.paymentStatus || "PENDING").toUpperCase();
        const paymentStatus =
          totalAmount > 0
            ? (amountPaid >= totalAmount ? "PAID" : amountPaid > 0 ? "PARTIAL" : "PENDING")
            : (rawPayment === "COMPLETED" || rawPayment === "PAID"
                ? "PAID"
                : rawPayment === "PARTIALLY_PAID" || rawPayment === "PARTIAL"
                  ? "PARTIAL"
                  : "PENDING");
        const groupName = (s as any).groupName;
        const isSelected = selectedIds.has(s.id);

        return (
          <article
            key={s.id}
            className={`space-y-2 p-3 ${isSelected ? "bg-primary/5" : ""} ${
              !s.isActive ? "bg-muted/10" : ""
            }`}
          >
            <div className="flex items-start gap-2.5">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => onSelectStudent && onSelectStudent(s.id)}
                aria-label={`${isEn ? "Select student" : "تحديد الطالب"} ${s.firstName}`}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-border text-primary focus:ring-primary/20"
              />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <Link
                    to={`/admin/education/student/${s.id}`}
                    className="truncate text-sm font-semibold text-foreground transition-colors hover:text-primary"
                  >
                    {`${s.firstName || ""} ${s.lastName || ""}`.trim()}
                  </Link>
                  {s.code && (
                    <span className="font-mono text-[11px] font-semibold text-primary" dir="ltr">
                      #{s.code}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                  {s.grade ? <span>{s.grade}</span> : null}
                  {s.currentLevel !== undefined && s.currentLevel !== null && String(s.currentLevel).trim() !== "" && (
                    <span>{isEn ? `Level ${s.currentLevel}` : `المستوى ${s.currentLevel}`}</span>
                  )}
                  {s.phone && (
                    <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                      <Phone className="h-3 w-3" />
                      {s.phone}
                    </span>
                  )}
                </div>
              </div>

              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  s.isActive
                    ? "border-success/20 bg-success/10 text-success"
                    : "border-destructive/20 bg-destructive/10 text-destructive"
                }`}
              >
                {s.isActive
                  ? t("education.statuses.ACTIVE", isEn ? "Active" : "نشط")
                  : t("education.statuses.INACTIVE", isEn ? "Inactive" : "معطل")}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
              {packageName && (
                <span className="inline-flex min-w-0 items-center gap-1 text-foreground">
                  <BookOpen className="h-3 w-3 shrink-0 text-primary" />
                  <span className="truncate">{packageName}</span>
                </span>
              )}
              {(groupName || teacherName) && (
                <span className="truncate">{[groupName, teacherName].filter(Boolean).join(" · ")}</span>
              )}
              {!packageName && !groupName && !teacherName && (
                <span>{isEn ? "No subscription" : "بدون اشتراك"}</span>
              )}
              </div>
              <EducationStudentActions
                student={s}
                isEn={isEn}
                size="md"
                onEdit={onEdit}
                onToggleStatus={onToggleStatus}
                onDelete={onDelete}
              />
            </div>

            {activeEnrollment && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px]">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="tabular-nums text-foreground">
                    {isEn ? `Paid ${formatCurrency(amountPaid)}` : `مدفوع ${formatCurrency(amountPaid)}`}
                  </span>
                  <span
                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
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
                </span>
                {remainingAmount > 0 && (
                  <span className="tabular-nums font-medium text-warning">
                    {isEn ? `Due ${formatCurrency(remainingAmount)}` : `متبقي ${formatCurrency(remainingAmount)}`}
                  </span>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};
