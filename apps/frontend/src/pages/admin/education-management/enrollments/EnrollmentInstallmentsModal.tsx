import React from "react";
import { useTranslation } from "react-i18next";
import { CreditCard, X, Calendar, CheckCircle2, Check } from "lucide-react";
import type { EducationEnrollment } from "../types";

export interface EnrollmentInstallmentsModalProps {
  enrollment: EducationEnrollment;
  payingInstallment: boolean;
  onClose: () => void;
  onPayInstallment: (enrollmentId: string, installmentNumber: number) => Promise<void>;
}

export const EnrollmentInstallmentsModal: React.FC<EnrollmentInstallmentsModalProps> = ({
  enrollment: selectedEnrollmentForInstallments,
  payingInstallment,
  onClose,
  onPayInstallment,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  return (
    <div
      className="fixed inset-0 bg-background/80 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      dir={isEn ? "ltr" : "rtl"}
    >
      <div
        className="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-border/80">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                {isEn ? "Installment Schedule & Payments" : "جدول الأقساط وتحصيل الدفعات"}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                {selectedEnrollmentForInstallments.student?.firstName} {selectedEnrollmentForInstallments.student?.lastName} - {selectedEnrollmentForInstallments.package?.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border/60 text-xs">
          <div>
            <span className="text-[10px] text-muted-foreground block">{isEn ? "Total Amount:" : "المبلغ الإجمالي:"}</span>
            <span className="font-bold text-foreground font-mono">
              {selectedEnrollmentForInstallments.finalAmount || selectedEnrollmentForInstallments.amountPaid} ج.م
            </span>
          </div>
          <div>
            <span className="text-[10px] text-muted-foreground block">{isEn ? "Total Paid:" : "إجمالي المدفوع:"}</span>
            <span className="font-bold text-success dark:text-success font-mono">
              {selectedEnrollmentForInstallments.amountPaid || 0} ج.م
            </span>
          </div>
          <div>
            <span className="text-[10px] text-muted-foreground block">{isEn ? "Remaining:" : "المتبقي:"}</span>
            <span className="font-bold text-warning dark:text-warning font-mono">
              {Math.max(0, (selectedEnrollmentForInstallments.finalAmount || selectedEnrollmentForInstallments.amountPaid || 0) - (selectedEnrollmentForInstallments.amountPaid || 0))} ج.م
            </span>
          </div>
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {(selectedEnrollmentForInstallments.installments || []).map((inst) => {
            const isPaid = inst.status === "PAID";
            return (
              <div
                key={inst.installmentNumber}
                className="p-3 rounded-xl border border-border/80 bg-background flex items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-[10px]">
                      {inst.installmentNumber}
                    </span>
                    <span className="font-bold text-foreground">
                      {isEn ? `Installment #${inst.installmentNumber}` : `القسط رقم ${inst.installmentNumber}`}
                    </span>
                    <span className="font-bold font-mono text-primary">
                      {inst.amount.toLocaleString()} ج.م
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>{isEn ? "Due Date:" : "تاريخ الاستحقاق:"} {inst.dueDate || "-"}</span>
                    {isPaid && inst.paidAt && (
                      <span className="text-[10px] text-success me-1.5">
                        ({isEn ? "Paid on " : "سُدد في "} {inst.paidAt.split("T")[0]})
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  {isPaid ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-success/10 text-success dark:text-success border border-success/20">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isEn ? "Paid" : "مدفوع"}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={payingInstallment}
                      onClick={() => onPayInstallment(selectedEnrollmentForInstallments.id, inst.installmentNumber)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isEn ? "Collect Now" : "تحصيل القسط"}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-2 border-t border-border/80">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground"
          >
            {isEn ? "Close" : "إغلاق"}
          </button>
        </div>
      </div>
    </div>
  );
};
