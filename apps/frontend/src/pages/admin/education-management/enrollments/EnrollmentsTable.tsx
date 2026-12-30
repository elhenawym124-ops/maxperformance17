import React from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2, AlertTriangle, CreditCard, Percent, RefreshCw } from "lucide-react";
import type { EducationEnrollment } from "../types";
import { CELL_CLS } from "../types";
import { getDiscountLabel } from "./enrollmentHelpers";

export interface EnrollmentsTableProps {
  visibleEnrollments: EducationEnrollment[];
  emptyMessage: string;
  enableSubjects: boolean;
  onOpenRenew: (enrollment: EducationEnrollment) => void;
  onEdit: (enrollment: EducationEnrollment) => void;
  onOpenInstallments: (enrollment: EducationEnrollment) => void;
  onSaveEnrollment: (d: Partial<EducationEnrollment>) => Promise<void>;
  onDeleteEnrollment: (id: string) => Promise<void>;
}

export const EnrollmentsTable: React.FC<EnrollmentsTableProps> = ({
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
    <div className="hidden md:block border-t border-border/70">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px]">
          <thead>
            <tr className="border-b border-border/80 bg-muted/40 text-muted-foreground text-xs">
              {[
                t("education.enrollments.student", isEn ? "Student" : "الطالب"),
                t("education.enrollments.package", isEn ? "Package" : "الباقة"),
                ...(enableSubjects ? [t("education.enrollments.subject", isEn ? "Subject" : "المادة")] : []),
                t("education.enrollments.teacher", isEn ? "Teacher" : "المدرس"),
                t("education.enrollments.remainingHours", isEn ? "Remaining Hours" : "الساعات المتبقية"),
                t("education.enrollments.paidAmount", isEn ? "Paid Amount" : "المدفوع"),
                t("education.enrollments.paymentStatus", isEn ? "Status" : "الحالة"),
                t("education.enrollments.activation", isEn ? "Activation" : "التفعيل"),
                "",
              ].map((h, i) => (
                <th key={i} className={`${isEn ? "text-left" : "text-right"} py-3 px-4 font-semibold`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {visibleEnrollments.map((e) => {
              const remaining = e.remainingHours ?? 0;
              const total = e.totalHours ?? 0;
              const pct =
                total > 0 ? Math.round((remaining / total) * 100) : 0;
              return (
                <tr key={e.id} className={`hover:bg-muted/30 transition-colors ${e.isActive === false ? "opacity-60 bg-muted/20" : ""}`}>
                  <td className={CELL_CLS + " font-medium text-foreground"}>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>
                        {e.student
                          ? `${e.student.firstName} ${e.student.lastName || ""}`
                          : "…"}
                      </span>
                      {e.student?.code && (
                        <span className="font-mono text-[10px] text-primary bg-primary/10 px-1 py-0.5 rounded border border-primary/20" dir="ltr">
                          #{e.student.code}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={CELL_CLS + " text-muted-foreground"}>
                    <div>{e.package?.name || "…"}</div>
                    {e.groups && e.groups.length > 0 && (
                      <div className="text-[10px] text-muted-foreground/80">
                        {e.groups.map((g) => g.name).join(isEn ? ", " : "، ")}
                      </div>
                    )}
                    {e.notes && (
                      <div className="text-[10px] text-muted-foreground/80 truncate max-w-[220px]" title={e.notes}>
                        {isEn ? "Note: " : "ملاحظة: "}
                        {e.notes}
                      </div>
                    )}
                  </td>
                  {enableSubjects && (
                    <td className={CELL_CLS + " text-muted-foreground"}>
                      {e.package?.subject?.name || "…"}
                    </td>
                  )}
                  <td className={CELL_CLS}>
                    {e.teacher?.name || (
                      <span className="text-warning text-[11px] font-medium">
                        {t("education.enrollments.notAssigned", isEn ? "Not Assigned" : "لم يحدد بعد")}
                      </span>
                    )}
                  </td>
                  <td className={CELL_CLS}>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          remaining < total * 0.2
                            ? "text-destructive dark:text-destructive"
                            : remaining < total * 0.5
                            ? "text-warning dark:text-warning"
                            : "text-success dark:text-success"
                        }`}
                      >
                        {remaining}/{total}
                      </span>
                      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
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
                  </td>
                  <td
                    className={
                      CELL_CLS + " font-mono tabular-nums text-foreground"
                    }
                  >
                    <div className="font-bold">
                      {e.amountPaid || 0} {isEn ? "EGP" : "ج.م"}
                      {e.finalAmount && e.finalAmount !== e.amountPaid ? (
                        <span className="text-[10px] text-muted-foreground block font-normal">
                          {isEn ? "of " : "من "} {e.finalAmount} {isEn ? "EGP" : "ج.م"}
                        </span>
                      ) : null}
                    </div>
                    {e.paymentMethod === "INSTALLMENTS" || (e.installments && e.installments.length > 0) ? (
                      <button
                        type="button"
                        onClick={() => onOpenInstallments(e)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 mt-1 cursor-pointer transition-colors"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>
                          {isEn
                            ? `Installments (${e.installments?.length || e.installmentCount || 2})`
                            : `أقساط (${e.installments?.length || e.installmentCount || 2})`}
                        </span>
                      </button>
                    ) : null}
                    {e.discountType && e.discountType !== "NONE" && (
                      <div className="text-[10px] text-success dark:text-success font-semibold flex items-center gap-0.5 mt-0.5">
                        <Percent className="w-2.5 h-2.5" />
                        <span>{getDiscountLabel(e.discountType, isEn)}</span>
                      </div>
                    )}
                  </td>
                  <td className={CELL_CLS}>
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
                    </span>
                  </td>
                  <td className={CELL_CLS}>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                        e.isActive !== false
                          ? "bg-success/10 text-success dark:text-success border-success/20"
                          : "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20"
                      }`}
                    >
                      {e.isActive !== false
                        ? t("education.statuses.ACTIVE", isEn ? "Active" : "نشط")
                        : t("education.statuses.INACTIVE", isEn ? "Inactive" : "معطل")}
                    </span>
                  </td>
                  <td className={CELL_CLS}>
                    <div className="flex items-center justify-end gap-1">
                      {e.isActive !== false && (
                        <button
                          type="button"
                          onClick={() => onOpenRenew(e)}
                          className="p-1.5 text-primary hover:bg-primary/10 rounded-md transition-colors"
                          aria-label={isEn ? "Renew subscription" : "تجديد الاشتراك"}
                          title={isEn ? "Renew subscription" : "تجديد الاشتراك"}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(e)}
                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
                        aria-label={t("education.actions.edit", isEn ? "Edit" : "تعديل")} title={t("education.actions.edit", isEn ? "Edit" : "تعديل")}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!e.teacher?.id && (
                        <span title={isEn ? "Teacher assignment needed" : "مطلوب تعيين مدرس"}>
                          <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                        </span>
                      )}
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {visibleEnrollments.length === 0 && (
        <p className="text-center py-12 text-xs text-muted-foreground">
          {emptyMessage}
        </p>
      )}
    </div>
  );
};
