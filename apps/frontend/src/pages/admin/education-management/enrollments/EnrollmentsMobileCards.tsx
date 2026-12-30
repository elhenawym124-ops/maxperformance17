import React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CreditCard, Pencil, Trash2, RefreshCw } from "lucide-react";
import type { EducationEnrollment } from "../types";

export interface EnrollmentsMobileCardsProps {
  visibleEnrollments: EducationEnrollment[];
  emptyMessage: string;
  enableSubjects: boolean;
  onOpenRenew: (enrollment: EducationEnrollment) => void;
  onEdit: (enrollment: EducationEnrollment) => void;
  onOpenInstallments: (enrollment: EducationEnrollment) => void;
  onSaveEnrollment: (d: Partial<EducationEnrollment>) => Promise<void>;
  onDeleteEnrollment: (id: string) => Promise<void>;
}

export const EnrollmentsMobileCards: React.FC<EnrollmentsMobileCardsProps> = ({
  visibleEnrollments,
  emptyMessage,
  enableSubjects,
  onOpenRenew,
  onEdit,
  onOpenInstallments,
  onSaveEnrollment,
  onDeleteEnrollment,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  return (
    <div className="divide-y divide-border/70 border-t border-border/70 md:hidden">
      {visibleEnrollments.map((e) => {
        const remaining = e.remainingHours ?? 0;
        const total = e.totalHours ?? 0;
        const pct = total > 0 ? Math.round((remaining / total) * 100) : 0;
        return (
          <div
            key={e.id}
            className={`px-3 py-3.5 space-y-3 ${
              e.isActive === false ? "opacity-60 bg-muted/20" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-foreground truncate flex items-center gap-1.5">
                  <span>
                    {e.student
                      ? `${e.student.firstName} ${e.student.lastName || ""}`
                      : "…"}
                  </span>
                  {e.student?.code && (
                    <span className="font-mono text-[10px] text-primary bg-primary/10 px-1 py-0.5 rounded border border-primary/20 shrink-0" dir="ltr">
                      #{e.student.code}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground truncate">
                  {e.package?.name} {enableSubjects && e.package?.subject?.name ? `• ${e.package.subject.name}` : ""}
                </div>
                {e.groups && e.groups.length > 0 && (
                  <div className="text-[11px] text-muted-foreground/80 truncate">
                    {isEn ? "Group: " : "المجموعة: "}
                    {e.groups.map((g) => g.name).join(isEn ? ", " : "، ")}
                  </div>
                )}
                {e.notes && (
                  <div className="text-[11px] text-muted-foreground/80 truncate" title={e.notes}>
                    {isEn ? "Note: " : "ملاحظة: "}
                    {e.notes}
                  </div>
                )}
              </div>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${
                  e.isActive !== false
                    ? "bg-success/10 text-success dark:text-success border-success/20"
                    : "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20"
                }`}
              >
                {e.isActive !== false
                  ? t("education.statuses.ACTIVE", isEn ? "Active" : "نشط")
                  : t("education.statuses.INACTIVE", isEn ? "Inactive" : "معطل")}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-border/40">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <span>{t("education.enrollments.teacher", isEn ? "Teacher:" : "المدرس:")}</span>
                {e.teacher?.name ? (
                  <span className="font-medium text-foreground">{e.teacher.name}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-warning font-medium">
                    <AlertTriangle className="w-3 h-3" />
                    {t("education.enrollments.notAssigned", isEn ? "Not Assigned" : "لم يحدد بعد")}
                  </span>
                )}
              </div>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  ["COMPLETED", "PAID"].includes(e.paymentStatus)
                    ? "bg-success/10 text-success dark:text-success border-success/20"
                    : e.paymentStatus === "PENDING"
                    ? "bg-warning/10 text-warning dark:text-warning border-warning/20"
                    : "bg-muted/60 text-muted-foreground border-border"
                }`}
              >
                {["COMPLETED", "PAID"].includes(e.paymentStatus)
                  ? t("education.statuses.PAID", isEn ? "Paid" : "مدفوع")
                  : e.paymentStatus === "PARTIALLY_PAID"
                  ? (isEn ? "Partly paid" : "مدفوع جزئيًا")
                  : t("education.statuses.PENDING", isEn ? "Pending" : "معلق")}
                {" "}({e.amountPaid || 0} {isEn ? "EGP" : "ج.م"})
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs ">
                <span className="text-muted-foreground">{t("education.enrollments.remainingHours", isEn ? "Remaining Hours:" : "الساعات المتبقية:")}</span>
                <span
                  className={`font-semibold ${
                    remaining < total * 0.2
                      ? "text-destructive dark:text-destructive"
                      : remaining < total * 0.5
                      ? "text-warning dark:text-warning"
                      : "text-success dark:text-success"
                  }`}
                >
                  {t("education.enrollments.remainingProgress", {
                    remaining,
                    total,
                    percent: pct,
                    defaultValue: isEn ? `${remaining} of ${total} hours (${pct}%)` : `${remaining} من ${total} ساعة (${pct}%)`,
                  })}
                </span>
              </div>
              <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    pct <= 20
                      ? "bg-destructive"
                      : pct <= 50
                      ? "bg-warning"
                      : "bg-success"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-border/60">
              {e.paymentMethod === "INSTALLMENTS" || (e.installments && e.installments.length > 0) ? (
                <button
                  type="button"
                  onClick={() => onOpenInstallments(e)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-primary hover:bg-primary/10 rounded-md transition-colors border border-primary/30"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {isEn ? "Installments" : "الأقساط"}
                </button>
              ) : null}
              {e.isActive !== false && (
                <button
                  type="button"
                  onClick={() => onOpenRenew(e)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-primary hover:bg-primary/10 rounded-md transition-colors border border-primary/30"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isEn ? "Renew" : "تجديد"}
                </button>
              )}
              <button
                type="button"
                onClick={() => onEdit(e)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors border border-border/60"
              >
                <Pencil className="w-3.5 h-3.5" />
                {t("education.actions.edit", isEn ? "Edit" : "تعديل")}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveEnrollment({
                    id: e.id,
                    isActive: e.isActive === false,
                  })
                }
                className={`px-2.5 py-1 text-xs rounded-lg transition-colors ${
                  e.isActive !== false
                    ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
                    : "bg-success/10 text-success hover:bg-success/20"
                }`}
              >
                {e.isActive !== false
                  ? t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")
                  : t("education.actions.activate", isEn ? "Activate" : "تفعيل")}
              </button>
              <button
                type="button"
                onClick={() => onDeleteEnrollment(e.id)}
                className="p-1.5 text-destructive dark:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                aria-label={t("education.actions.delete", isEn ? "Delete" : "حذف")} title={t("education.actions.delete", isEn ? "Delete" : "حذف")}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      {visibleEnrollments.length === 0 && (
        <div className="p-8 text-center text-xs text-muted-foreground">
          {emptyMessage}
        </div>
      )}
    </div>
  );
};
