import React, { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { money } from "./shared";
import { PAYMENT_METHOD_LABELS } from "./types";
import { FormSheet } from "../education-management/forms/FormSheet";
import { FormSection } from "../education-management/forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { DueTargetField, type RecordTarget } from "./forms/DueTargetField";
import { useRecordPaymentForm } from "./forms/useRecordPaymentForm";

interface Props {
  preset?: RecordTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

const RecordPaymentModal: React.FC<Props> = ({ preset, onClose, onSaved }) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const currency = isEn ? "EGP" : "ج.م";
  const uid = useId();

  const targetSearchRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const f = useRecordPaymentForm({ preset, isEn, onClose, onSaved });

  const handleSubmit = async () => {
    const invalid = await f.submit();
    if (invalid === "target") focusAndScroll(targetSearchRef.current);
    else if (invalid === "amount") focusAndScroll(amountRef.current);
  };

  const amountId = `${uid}-amount`;
  const methodId = `${uid}-method`;
  const dateId = `${uid}-date`;
  const refId = `${uid}-reference`;
  const notesId = `${uid}-notes`;
  const couponId = `${uid}-coupon`;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {f.afterPayment !== null ? (
        <div className="min-w-0 text-xs">
          <span className="text-muted-foreground">
            {isEn ? "Left after payment:" : "المتبقي بعد الدفع:"}
          </span>{" "}
          <span className="font-semibold text-foreground">
            <span className="font-mono tabular-nums">{money(f.afterPayment)}</span> {currency}
          </span>
        </div>
      ) : (
        <div />
      )}
      <div className="ms-auto flex items-center gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {isEn ? "Cancel" : "إلغاء"}
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={f.saving || f.succeeded}
          className={BTN_PRIMARY_CLS}
        >
          {f.saving && !f.succeeded ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>
            {f.saving && !f.succeeded
              ? isEn ? "Saving..." : "جارٍ الحفظ..."
              : isEn ? "Confirm payment" : "تأكيد التحصيل"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Record payment" : "تسجيل دفعة"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        {f.error ? (
          <div role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {f.error}
          </div>
        ) : null}
        {f.success ? (
          <div role="status" className="rounded-lg bg-success/10 px-3 py-2 text-xs text-success">
            {f.success}
          </div>
        ) : null}

        <DueTargetField
          isEn={isEn}
          currency={currency}
          preset={preset}
          targets={f.targets}
          loading={f.loading}
          selectedTarget={f.selectedTarget}
          onSelect={f.handleSelectTarget}
          onClear={f.handleClearTarget}
          error={f.fieldErrors.target}
          searchInputRef={targetSearchRef}
        />

        <div className="grid grid-cols-2 gap-2.5">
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
              value={f.amount}
              onChange={(e) => f.handleAmountChange(e.target.value)}
            />
            {f.fieldErrors.amount ? (
              <p role="alert" className={ERROR_CLS}>{f.fieldErrors.amount}</p>
            ) : null}
          </div>
          <div className="space-y-1">
            <label htmlFor={methodId} className={LABEL_CLS}>
              {isEn ? "Method" : "طريقة الدفع"}
            </label>
            <select
              id={methodId}
              className={FIELD_CLS}
              value={f.method}
              onChange={(e) => f.setMethod(e.target.value)}
            >
              {Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {isEn ? label.en : label.ar}
                </option>
              ))}
            </select>
          </div>
        </div>

        <FormSection
          label={isEn ? "Details" : "تفاصيل"}
          value={f.paidAt && f.paidAt !== f.today ? f.paidAt : undefined}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={dateId} className={LABEL_CLS}>
                {isEn ? "Date" : "التاريخ"}
              </label>
              <input
                id={dateId}
                type="date"
                className={`${FIELD_CLS} font-mono tabular-nums`}
                value={f.paidAt}
                onChange={(e) => f.setPaidAt(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={refId} className={LABEL_CLS}>
                {isEn ? "Reference" : "المرجع"}
              </label>
              <input
                id={refId}
                type="text"
                className={FIELD_CLS}
                value={f.reference}
                onChange={(e) => f.setReference(e.target.value)}
                placeholder={isEn ? "Optional" : "اختياري"}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor={notesId} className={LABEL_CLS}>
              {isEn ? "Notes" : "ملاحظات"}
            </label>
            <textarea
              id={notesId}
              rows={2}
              className={TEXTAREA_CLS}
              value={f.notes}
              onChange={(e) => f.setNotes(e.target.value)}
              placeholder={isEn ? "Optional" : "اختياري"}
            />
          </div>
        </FormSection>

        <FormSection
          label={isEn ? "Discount code" : "كود الخصم"}
          value={f.couponPreview?.code}
        >
          <div className="space-y-1.5">
            <label htmlFor={couponId} className={LABEL_CLS}>
              {isEn ? "Code" : "الكود"}
            </label>
            <div className="flex items-center gap-2">
              <input
                id={couponId}
                type="text"
                dir="ltr"
                className={`${FIELD_CLS} flex-1 font-mono uppercase`}
                value={f.couponCode}
                onChange={(e) => {
                  f.setCouponCode(e.target.value);
                  f.clearCouponState();
                }}
                placeholder="EID25"
              />
              <button
                type="button"
                onClick={f.applyCoupon}
                disabled={f.couponBusy || !f.couponCode.trim() || !f.selectedTarget}
                className={`${BTN_SECONDARY_CLS} shrink-0 disabled:opacity-50`}
              >
                {f.couponBusy
                  ? isEn ? "Checking..." : "جارٍ التحقق..."
                  : isEn ? "Apply" : "تطبيق"}
              </button>
            </div>
            {f.couponPreview ? (
              <p className="text-xs text-success">
                <span className="font-mono">{f.couponPreview.code}</span>:{" "}
                {isEn ? "discount" : "خصم"}{" "}
                <span className="font-mono tabular-nums">{money(f.couponPreview.discountAmount)}</span>{" "}
                {currency} →{" "}
                <span className="font-mono tabular-nums">{money(f.couponPreview.finalAmount)}</span>{" "}
                {currency}
              </p>
            ) : null}
            {f.couponError ? <p role="alert" className={ERROR_CLS}>{f.couponError}</p> : null}
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};

export default RecordPaymentModal;
