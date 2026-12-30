import React, { useId, useRef } from "react";
import { Loader2 } from "lucide-react";
import type { DemoDayAttendee } from "./types";
import { FormSheet } from "../education-management/forms/FormSheet";
import { EnrollmentPaymentSection } from "../education-management/forms/EnrollmentPaymentSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import {
  useConvertLeadForm,
  type ConvertLeadGroupOption,
  type ConvertLeadPayload,
} from "./forms/useConvertLeadForm";
import { ConvertLeadExtraSections } from "./forms/ConvertLeadExtraSections";

interface ConvertLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConvert: (data: ConvertLeadPayload) => Promise<void>;
  attendee: DemoDayAttendee | null;
  packages: { id: string; name: string; price: number; hoursCount: number }[];
  teachers: { id: string; name: string }[];
  groups?: ConvertLeadGroupOption[];
  branches?: Array<{ id: string; name: string; city?: string }>;
  isEn?: boolean;
}

export function ConvertLeadModal({
  isOpen,
  onClose,
  onConvert,
  attendee,
  packages = [],
  teachers = [],
  groups = [],
  branches = [],
  isEn = false,
}: ConvertLeadModalProps) {
  const uid = useId();
  const branchSelectId = `${uid}-branch`;
  const ageId = `${uid}-age`;
  const levelId = `${uid}-level`;
  const levelListId = `${uid}-levels`;
  const packageIdAttr = `${uid}-package`;
  const groupIdAttr = `${uid}-group`;
  const groupAmountId = `${uid}-group-amount`;

  const ageRef = useRef<HTMLInputElement>(null);
  const amountPaidRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);

  const currency = isEn ? "EGP" : "ج.م";

  const cf = useConvertLeadForm({
    isOpen,
    attendee,
    packages,
    groups,
    branches,
    isEn,
    onConvert,
    onClose,
  });

  if (!isOpen || !attendee) return null;

  const handleSave = async () => {
    const invalid = await cf.submit();
    if (invalid === "age") focusAndScroll(ageRef.current);
    else if (invalid === "amountPaid") focusAndScroll(amountPaidRef.current);
    else if (invalid === "discountValue") focusAndScroll(discountRef.current);
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {cf.packageId ? (
        <div className="min-w-0 text-xs">
          <div className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground">{isEn ? "To pay:" : "المطلوب:"}</span>
            <span className="font-semibold text-foreground">
              <span className="font-mono tabular-nums">{cf.financial.finalAmount.toLocaleString()}</span> {currency}
            </span>
          </div>
          {cf.remaining > 0 ? (
            <div className="flex items-baseline gap-1.5 text-warning">
              <span>{isEn ? "Remaining:" : "المتبقي:"}</span>
              <span className="font-semibold">
                <span className="font-mono tabular-nums">{cf.remaining.toLocaleString()}</span> {currency}
              </span>
            </div>
          ) : null}
        </div>
      ) : cf.groupId && cf.amountPaid > 0 ? (
        <div className="flex items-baseline gap-1.5 text-xs">
          <span className="text-muted-foreground">{isEn ? "Paid:" : "المدفوع:"}</span>
          <span className="font-semibold text-foreground">
            <span className="font-mono tabular-nums">{Number(cf.amountPaid).toLocaleString()}</span> {currency}
          </span>
        </div>
      ) : (
        <div />
      )}
      <div className="ms-auto flex items-center gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {isEn ? "Cancel" : "إلغاء"}
        </button>
        <button type="button" onClick={handleSave} disabled={cf.saving} className={BTN_PRIMARY_CLS}>
          {cf.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {cf.saving
              ? isEn ? "Converting..." : "جارٍ التحويل..."
              : isEn ? "Convert to student" : "تحويل لطالب"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Convert to student" : "تحويل لطالب"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div key={attendee.id} className="space-y-3.5">
        <div className="border-b border-border/70 pb-2.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{attendee.studentName}</span>
          <span aria-hidden="true"> · </span>
          <span dir="ltr" className="font-mono tabular-nums text-foreground">
            {attendee.phone}
          </span>
          {attendee.guardianName ? (
            <>
              <span aria-hidden="true"> · </span>
              <span>{attendee.guardianName}</span>
            </>
          ) : null}
        </div>

        {cf.errors.form ? <p role="alert" className={ERROR_CLS}>{cf.errors.form}</p> : null}

        <div className={`grid gap-2.5 ${branches.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
          {branches.length > 0 ? (
            <div className="space-y-1">
              <label htmlFor={branchSelectId} className={LABEL_CLS}>
                {isEn ? "Branch" : "الفرع"}
              </label>
              <select
                id={branchSelectId}
                value={cf.branchId}
                onChange={(e) => cf.setBranchId(e.target.value)}
                className={FIELD_CLS}
              >
                <option value="">{isEn ? "-- Select --" : "-- اختر --"}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.city ? ` (${b.city})` : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="space-y-1">
            <label htmlFor={ageId} className={LABEL_CLS}>
              {isEn ? "Age" : "السن"}
            </label>
            <input
              ref={ageRef}
              id={ageId}
              type="number"
              min={3}
              max={99}
              value={cf.age}
              onChange={(e) => {
                cf.setAge(e.target.value ? Number(e.target.value) : "");
                if (cf.errors.age) cf.setErrors((p) => ({ ...p, age: undefined }));
              }}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
            {cf.errors.age ? <p role="alert" className={ERROR_CLS}>{cf.errors.age}</p> : null}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor={levelId} className={LABEL_CLS}>
            {isEn ? "Level" : "المستوى"}
          </label>
          <input
            id={levelId}
            type="text"
            list={levelListId}
            value={cf.level}
            onChange={(e) => cf.setLevel(e.target.value)}
            className={FIELD_CLS}
          />
          <datalist id={levelListId}>
            {cf.ageLevels.levels.map((lvl) => (
              <option key={lvl.id} value={lvl.name} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1">
          <label htmlFor={packageIdAttr} className={LABEL_CLS}>
            {isEn ? "Package" : "الباقة"}
          </label>
          <select
            id={packageIdAttr}
            value={cf.packageId}
            onChange={(e) => cf.handlePackageChange(e.target.value)}
            className={FIELD_CLS}
          >
            <option value="">{isEn ? "No package" : "بدون باقة"}</option>
            {packages.map((pkg) => (
              <option key={pkg.id} value={pkg.id}>
                {pkg.name} ({pkg.hoursCount} {isEn ? "h" : "س"} - {pkg.price} {currency})
              </option>
            ))}
          </select>
        </div>

        {cf.filteredGroups.length > 0 ? (
          <div className="space-y-1">
            <label htmlFor={groupIdAttr} className={LABEL_CLS}>
              {isEn ? "Group" : "المجموعة"}
            </label>
            <select
              id={groupIdAttr}
              value={cf.groupId}
              onChange={(e) => {
                cf.setGroupId(e.target.value);
                if (cf.errors.amountPaid) cf.setErrors((p) => ({ ...p, amountPaid: undefined }));
              }}
              className={FIELD_CLS}
            >
              <option value="">{isEn ? "-- No group --" : "-- بدون مجموعة --"}</option>
              {cf.filteredGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {typeof g.maxStudents === "number" ? ` (${g.studentCount || 0}/${g.maxStudents})` : ""}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {cf.packageId ? (
          <EnrollmentPaymentSection
            isEn={isEn}
            currency={currency}
            paymentMethod={cf.paymentMethod}
            onPaymentMethodChange={cf.setPaymentMethod}
            amountPaid={cf.amountPaid}
            onAmountPaidChange={cf.setAmountPaid}
            installmentCount={cf.installmentCount}
            onInstallmentCountChange={cf.setInstallmentCount}
            installments={cf.installments}
            onDueDateChange={cf.handleDueDateChange}
          />
        ) : cf.groupId ? (
          <div className="space-y-1 border-t border-border/70 pt-3">
            <label htmlFor={groupAmountId} className={LABEL_CLS}>
              {isEn ? `Amount paid now (${currency})` : `المبلغ المدفوع الآن (${currency})`}
            </label>
            <input
              ref={amountPaidRef}
              id={groupAmountId}
              type="number"
              min={0}
              value={cf.amountPaid}
              onChange={(e) => {
                cf.setAmountPaid(e.target.value === "" ? 0 : Number(e.target.value));
                if (cf.errors.amountPaid) cf.setErrors((p) => ({ ...p, amountPaid: undefined }));
              }}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
            {cf.errors.amountPaid ? <p role="alert" className={ERROR_CLS}>{cf.errors.amountPaid}</p> : null}
          </div>
        ) : null}

        <ConvertLeadExtraSections
          isEn={isEn}
          currency={currency}
          showDiscount={Boolean(cf.packageId)}
          discountType={cf.discountType}
          onDiscountTypeChange={cf.setDiscountType}
          discountValue={cf.discountValue}
          onDiscountValueChange={(next) => {
            cf.setDiscountValue(next);
            if (cf.errors.discountValue) cf.setErrors((p) => ({ ...p, discountValue: undefined }));
          }}
          discountAmount={cf.financial.discountAmount}
          discountError={cf.errors.discountValue}
          discountRef={discountRef}
          teachers={teachers}
          teacherId={cf.teacherId}
          onTeacherIdChange={cf.setTeacherId}
          autoCredentials={cf.autoCredentials}
          onAutoCredentialsChange={cf.setAutoCredentials}
          username={cf.username}
          onUsernameChange={cf.setUsername}
          password={cf.password}
          onPasswordChange={cf.setPassword}
          copied={cf.copied}
          onGenerateCredentials={cf.handleGenerateCredentials}
          onCopyCredentials={cf.handleCopyCredentials}
        />
      </div>
    </FormSheet>
  );
}
