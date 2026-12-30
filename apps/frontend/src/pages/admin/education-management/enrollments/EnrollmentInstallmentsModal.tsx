import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationEnrollment } from "../types";
import { FormSheet } from "../forms/FormSheet";
import { BTN_PRIMARY_CLS, BTN_SECONDARY_CLS } from "../forms/fieldStyles";

export interface EnrollmentInstallmentsModalProps {
  enrollment: EducationEnrollment;
  payingInstallment: boolean;
  onClose: () => void;
  onPayInstallment: (enrollmentId: string, installmentNumber: number) => Promise<void>;
}

export const EnrollmentInstallmentsModal: React.FC<EnrollmentInstallmentsModalProps> = ({
  enrollment,
  payingInstallment,
  onClose,
  onPayInstallment,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const currency = isEn ? "EGP" : "ج.م";

  const [confirmingNum, setConfirmingNum] = useState<number | null>(null);
  const [collectingNum, setCollectingNum] = useState<number | null>(null);
  const collectingRef = useRef(false);

  const isBusy = payingInstallment || collectingNum !== null;

  const total = enrollment.finalAmount || enrollment.amountPaid || 0;
  const paid = enrollment.amountPaid || 0;
  const remaining = Math.max(0, total - paid);

  const studentName = [enrollment.student?.firstName, enrollment.student?.lastName]
    .filter(Boolean)
    .join(" ");
  const packageName = enrollment.package?.name || "";

  const handleConfirmCollect = async (installmentNumber: number) => {
    if (collectingRef.current || isBusy) return;
    collectingRef.current = true;
    setCollectingNum(installmentNumber);
    try {
      await onPayInstallment(enrollment.id, installmentNumber);
      setConfirmingNum(null);
    } finally {
      collectingRef.current = false;
      setCollectingNum(null);
    }
  };

  const footer = (
    <div className="flex items-center justify-end">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Close" : "إغلاق"}
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Installments" : "جدول الأقساط"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3">
        {studentName || packageName ? (
          <p className="truncate text-xs text-muted-foreground">
            {studentName}
            {studentName && packageName ? " - " : ""}
            {packageName}
          </p>
        ) : null}

        <div className="grid grid-cols-3 gap-2 border-b border-border/70 pb-3 text-xs">
          <div className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">
              {isEn ? "Total" : "الإجمالي"}
            </span>
            <span className="font-semibold text-foreground">
              <span className="font-mono tabular-nums">{total.toLocaleString()}</span> {currency}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">
              {isEn ? "Paid" : "المدفوع"}
            </span>
            <span className="font-semibold text-success">
              <span className="font-mono tabular-nums">{paid.toLocaleString()}</span> {currency}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">
              {isEn ? "Remaining" : "المتبقي"}
            </span>
            <span className="font-semibold text-warning">
              <span className="font-mono tabular-nums">{remaining.toLocaleString()}</span> {currency}
            </span>
          </div>
        </div>

        <div className="divide-y divide-border/70">
          {(enrollment.installments || []).map((inst) => {
            const isPaid = inst.status === "PAID";
            const hasPartial =
              typeof inst.dueAmount === "number" &&
              inst.dueAmount < inst.amount - 0.009;
            const collectAmount = hasPartial ? inst.dueAmount! : inst.amount;
            const isConfirming = confirmingNum === inst.installmentNumber;
            const isCollectingThis = collectingNum === inst.installmentNumber;

            return (
              <div
                key={inst.installmentNumber}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                    #{inst.installmentNumber}
                  </span>
                  <span className="shrink-0 font-semibold text-foreground">
                    <span className="font-mono tabular-nums">{collectAmount.toLocaleString()}</span>{" "}
                    {currency}
                    {hasPartial ? (
                      <span className="ms-1 text-[10px] font-normal text-muted-foreground">
                        (<span className="font-mono tabular-nums">{inst.amount.toLocaleString()}</span>)
                      </span>
                    ) : null}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums"
                    dir="ltr"
                  >
                    {inst.dueDate || (inst.carried ? "" : "-")}
                  </span>
                  {inst.carried ? (
                    <span className="truncate text-[11px] text-warning">
                      {isEn ? "Previous term" : "فترة سابقة"}
                    </span>
                  ) : null}
                </div>

                <div className="shrink-0">
                  {isPaid ? (
                    <span className="text-[11px] font-semibold text-success">
                      {inst.paidAt ? (
                        <span className="font-mono tabular-nums" dir="ltr">
                          {inst.paidAt.split("T")[0]}
                        </span>
                      ) : isEn ? (
                        "Paid"
                      ) : (
                        "مدفوع"
                      )}
                    </span>
                  ) : isConfirming ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirmCollect(inst.installmentNumber)}
                      className={`${BTN_PRIMARY_CLS} px-2.5 sm:min-h-8`}
                    >
                      {isCollectingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : null}
                      <span>
                        {isEn ? (
                          <>
                            Confirm{" "}
                            <span className="font-mono tabular-nums">
                              {collectAmount.toLocaleString()}
                            </span>{" "}
                            {currency}
                          </>
                        ) : (
                          <>
                            تأكيد تحصيل{" "}
                            <span className="font-mono tabular-nums">
                              {collectAmount.toLocaleString()}
                            </span>{" "}
                            {currency}
                          </>
                        )}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmingNum(inst.installmentNumber)}
                      className={`${BTN_SECONDARY_CLS} px-3 sm:min-h-8 disabled:opacity-50`}
                    >
                      {isEn ? "Collect" : "تحصيل"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </FormSheet>
  );
};
