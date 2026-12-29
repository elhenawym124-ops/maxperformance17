import React from "react";
import type { EducationCustomDiscount } from "../types";
import { FormSection } from "./FormSection";
import { BTN_SECONDARY_CLS, FIELD_CLS, LABEL_CLS } from "./fieldStyles";

export interface EnrollmentDiscountsSectionProps {
  isEn: boolean;
  activeDiscounts: EducationCustomDiscount[];
  discountType: string;
  onDiscountTypeChange: (value: string) => void;
  discountValue: number | "";
  onDiscountValueChange: (value: number | "") => void;
  basePrice: number;
  discountAmount: number;
  studentSiblingCount: number;
  promoCodeInput: string;
  onPromoCodeInputChange: (value: string) => void;
  onApplyPromoCode: () => void;
  promoMessage: { text: string; isError: boolean } | null;
}

export const EnrollmentDiscountsSection: React.FC<EnrollmentDiscountsSectionProps> = ({
  isEn,
  activeDiscounts,
  discountType,
  onDiscountTypeChange,
  discountValue,
  onDiscountValueChange,
  basePrice,
  discountAmount,
  studentSiblingCount,
  promoCodeInput,
  onPromoCodeInputChange,
  onApplyPromoCode,
  promoMessage,
}) => {
  const currency = isEn ? "EGP" : "ج.م";
  const summary =
    discountAmount > 0 ? `-${discountAmount.toLocaleString()} ${currency}` : undefined;

  return (
    <FormSection label={isEn ? "Discount" : "خصم"} value={summary}>
      {studentSiblingCount > 1 ? (
        <p className="text-xs text-warning">
          {isEn
            ? `Student has ${studentSiblingCount - 1} sibling(s)`
            : `للطالب ${studentSiblingCount - 1} إخوة مسجلين`}
        </p>
      ) : null}

      <div className="space-y-1">
        <label htmlFor="enrollment-discount-type" className={LABEL_CLS}>
          {isEn ? "Discount type" : "نوع الخصم"}
        </label>
        <select
          id="enrollment-discount-type"
          className={FIELD_CLS}
          value={discountType}
          onChange={(e) => onDiscountTypeChange(e.target.value)}
        >
          <option value="NONE">{isEn ? "No discount" : "بدون خصم"}</option>
          {activeDiscounts
            .filter((d) => d && d.isActive !== false)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {isEn ? d.nameEn || d.nameAr : d.nameAr} (
                {d.type === "PERCENTAGE" ? `${d.value}%` : `${d.value} ${currency}`})
                {d.code ? ` - [${d.code}]` : ""}
              </option>
            ))}
          <option value="CUSTOM">
            {isEn ? "Custom amount" : "خصم مخصص يدوي"}
          </option>
        </select>
      </div>

      {discountType === "CUSTOM" ? (
        <div className="space-y-1">
          <label htmlFor="enrollment-discount-custom" className={LABEL_CLS}>
            {isEn ? "Discount amount (EGP)" : "قيمة الخصم (ج.م)"}
          </label>
          <input
            id="enrollment-discount-custom"
            type="number"
            min={0}
            max={basePrice}
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={discountValue}
            onChange={(e) =>
              onDiscountValueChange(e.target.value ? Number(e.target.value) : "")
            }
          />
        </div>
      ) : null}

      <div className="space-y-1">
        <label htmlFor="enrollment-promo-code" className={LABEL_CLS}>
          {isEn ? "Promo code" : "كود الخصم"}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="enrollment-promo-code"
            type="text"
            dir="ltr"
            value={promoCodeInput}
            onChange={(e) => onPromoCodeInputChange(e.target.value.toUpperCase())}
            placeholder="EARLY10"
            className={`${FIELD_CLS} font-mono uppercase`}
          />
          <button
            type="button"
            onClick={onApplyPromoCode}
            className={`${BTN_SECONDARY_CLS} shrink-0`}
          >
            {isEn ? "Apply" : "تطبيق"}
          </button>
        </div>
        {promoMessage ? (
          <p
            className={`text-xs ${
              promoMessage.isError ? "text-destructive" : "text-success"
            }`}
          >
            {promoMessage.text}
          </p>
        ) : null}
      </div>
    </FormSection>
  );
};
