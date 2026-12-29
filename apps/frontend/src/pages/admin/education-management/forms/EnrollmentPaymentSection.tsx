import React from "react";
import { EducationSegments } from "../EducationSegments";
import { FIELD_CLS, LABEL_CLS } from "./fieldStyles";

export interface InstallmentRow {
  installmentNumber: number;
  amount: number;
  dueDate: string;
  status: string;
}

export interface EnrollmentPaymentSectionProps {
  isEn: boolean;
  currency: string;
  paymentMethod: "CASH" | "INSTALLMENTS";
  onPaymentMethodChange: (value: "CASH" | "INSTALLMENTS") => void;
  amountPaid: number;
  onAmountPaidChange: (value: number) => void;
  installmentCount: number;
  onInstallmentCountChange: (value: number) => void;
  installments: InstallmentRow[];
  onDueDateChange: (index: number, dueDate: string) => void;
}

export const EnrollmentPaymentSection: React.FC<EnrollmentPaymentSectionProps> = ({
  isEn,
  currency,
  paymentMethod,
  onPaymentMethodChange,
  amountPaid,
  onAmountPaidChange,
  installmentCount,
  onInstallmentCountChange,
  installments,
  onDueDateChange,
}) => (
  <div className="space-y-2.5 border-t border-border/70 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={LABEL_CLS}>{isEn ? "Payment" : "الدفع"}</span>
      <EducationSegments<"CASH" | "INSTALLMENTS">
        value={paymentMethod}
        onChange={onPaymentMethodChange}
        label={isEn ? "Payment plan" : "طريقة الدفع"}
        options={[
          { value: "CASH", label: isEn ? "One payment" : "دفعة واحدة" },
          { value: "INSTALLMENTS", label: isEn ? "Installments" : "أقساط" },
        ]}
      />
    </div>

    <div className="space-y-1">
      <label htmlFor="enrollment-amount-paid" className={LABEL_CLS}>
        {isEn ? "Amount paid now (EGP)" : "المبلغ المدفوع الآن (ج.م)"}
      </label>
      <input
        id="enrollment-amount-paid"
        type="number"
        min={0}
        className={`${FIELD_CLS} font-mono tabular-nums`}
        value={amountPaid}
        onChange={(e) => onAmountPaidChange(Number(e.target.value))}
      />
    </div>

    {paymentMethod === "INSTALLMENTS" ? (
      <div className="space-y-2">
        <div className="space-y-1">
          <label htmlFor="enrollment-installment-count" className={LABEL_CLS}>
            {isEn ? "Installment count" : "عدد الأقساط"}
          </label>
          <select
            id="enrollment-installment-count"
            className={FIELD_CLS}
            value={installmentCount}
            onChange={(e) => onInstallmentCountChange(Number(e.target.value))}
          >
            {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>
                {isEn ? `${n} installments` : `${n} أقساط`}
              </option>
            ))}
          </select>
        </div>
        <div className="divide-y divide-border/70">
          {installments.map((inst, idx) => (
            <div key={inst.installmentNumber} className="flex items-center justify-between gap-2 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary tabular-nums">
                  {inst.installmentNumber}
                </span>
                <span className="font-semibold text-foreground">
                  <span className="font-mono tabular-nums">{inst.amount.toLocaleString()}</span> {currency}
                </span>
              </div>
              <input
                type="date"
                aria-label={
                  isEn
                    ? `Installment ${inst.installmentNumber} due date`
                    : `موعد القسط ${inst.installmentNumber}`
                }
                value={inst.dueDate}
                onChange={(e) => onDueDateChange(idx, e.target.value)}
                className="w-36 rounded-lg border border-input bg-background px-2 font-mono text-xs text-foreground tabular-nums focus:outline-none focus:ring-1 focus:ring-primary sm:w-40"
              />
            </div>
          ))}
        </div>
      </div>
    ) : null}
  </div>
);
