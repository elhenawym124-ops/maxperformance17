import React, { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationEnrollment } from "../types";
import { EducationSegments } from "../EducationSegments";
import { FormSheet } from "../forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../forms/fieldStyles";

export interface RenewEnrollmentModalProps {
  renewTarget: EducationEnrollment;
  renewMonths: number;
  setRenewMonths: (months: number) => void;
  renewAmount: number;
  setRenewAmount: (amount: number) => void;
  renewMethod: "CASH" | "CARD" | "TRANSFER";
  setRenewMethod: (method: "CASH" | "CARD" | "TRANSFER") => void;
  renewSaving: boolean;
  renewPreviewDate: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

const monthsLabel = (months: number, isEn: boolean): string => {
  if (isEn) return months === 1 ? "1 month" : `${months} months`;
  if (months === 1) return "شهر";
  if (months === 2) return "شهرين";
  return months <= 10 ? `${months} شهور` : `${months} شهر`;
};

export const RenewEnrollmentModal: React.FC<RenewEnrollmentModalProps> = ({
  renewTarget,
  renewMonths,
  setRenewMonths,
  renewAmount,
  setRenewAmount,
  renewMethod,
  setRenewMethod,
  renewSaving,
  renewPreviewDate,
  onClose,
  onConfirm,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const uid = useId();

  const [amountText, setAmountText] = useState(String(renewAmount));
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const savingRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAmountText(String(renewAmount));
  }, [renewAmount]);

  const isSaving = renewSaving || submitting;

  const studentName = renewTarget.student
    ? `${renewTarget.student.firstName} ${renewTarget.student.lastName || ""}`.trim()
    : "—";
  const packageName = renewTarget.package?.name || "—";

  // A renewal starts a new term: what is left of this one leaves the dues.
  const stillOwed = Math.max(
    0,
    Number(renewTarget.finalAmount || 0) - Number(renewTarget.amountPaid || 0)
  );

  const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  if (renewMonths > 12 && !monthOptions.includes(renewMonths)) {
    monthOptions.push(renewMonths);
  }

  const handleConfirm = async () => {
    if (savingRef.current || isSaving) return;
    const parsed = Number(amountText);
    if (amountText.trim() === "" || !Number.isFinite(parsed) || parsed < 0) {
      setAmountError(isEn ? "Enter a valid amount" : "أدخل مبلغاً صحيحاً");
      focusAndScroll(amountRef.current);
      return;
    }
    setAmountError(undefined);
    savingRef.current = true;
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  const monthsId = `${uid}-months`;
  const amountId = `${uid}-amount`;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 text-xs">
        <span className="text-muted-foreground">
          {isEn ? "Covers until:" : "يغطي حتى:"}
        </span>{" "}
        <span className="font-mono font-semibold text-foreground tabular-nums" dir="ltr">
          {renewPreviewDate}
        </span>
      </div>
      <div className="ms-auto flex items-center gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {isEn ? "Cancel" : "إلغاء"}
        </button>
        <button type="button" onClick={handleConfirm} disabled={isSaving} className={BTN_PRIMARY_CLS}>
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {isSaving
              ? isEn ? "Saving..." : "جارٍ التجديد..."
              : isEn ? "Confirm renewal" : "تأكيد التجديد"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Renew subscription" : "تجديد الاشتراك"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">{isEn ? "Student" : "الطالب"}</dt>
            <dd className="truncate font-semibold text-foreground">{studentName}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">{isEn ? "Package" : "الباقة"}</dt>
            <dd className="truncate font-semibold text-foreground">{packageName}</dd>
          </div>
        </dl>

        {stillOwed > 0 ? (
          <p role="status" className="text-xs text-warning">
            {isEn
              ? `${stillOwed.toLocaleString()} EGP of the current term is unpaid. Renewing removes it from the dues: collect it first.`
              : `باقي ${stillOwed.toLocaleString()} ج.م من الفترة الحالية. التجديد هيشيلهم من المستحقات، حصّلهم الأول.`}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={monthsId} className={LABEL_CLS}>
              {isEn ? "Months" : "المدة (شهور)"} *
            </label>
            <select
              id={monthsId}
              className={FIELD_CLS}
              value={renewMonths}
              onChange={(e) => setRenewMonths(Number(e.target.value))}
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {monthsLabel(m, isEn)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor={amountId} className={LABEL_CLS}>
              {isEn ? "Amount (EGP)" : "المبلغ (ج.م)"} *
            </label>
            <input
              ref={amountRef}
              id={amountId}
              type="number"
              min={0}
              step="0.01"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={amountText}
              onChange={(e) => {
                const next = e.target.value;
                setAmountText(next);
                if (amountError) setAmountError(undefined);
                if (next.trim() !== "" && Number.isFinite(Number(next))) {
                  setRenewAmount(Number(next));
                }
              }}
            />
            {amountError ? <p role="alert" className={ERROR_CLS}>{amountError}</p> : null}
          </div>
        </div>

        <div className="space-y-1">
          <span className={LABEL_CLS}>{isEn ? "Payment method" : "طريقة الدفع"}</span>
          <EducationSegments<"CASH" | "CARD" | "TRANSFER">
            value={renewMethod}
            onChange={setRenewMethod}
            label={isEn ? "Payment method" : "طريقة الدفع"}
            options={[
              { value: "CASH", label: isEn ? "Cash" : "كاش" },
              { value: "CARD", label: isEn ? "Card" : "بطاقة" },
              { value: "TRANSFER", label: isEn ? "Transfer" : "تحويل" },
            ]}
          />
        </div>
      </div>
    </FormSheet>
  );
};
