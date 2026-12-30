import React, { useId } from "react";
import { Check, Copy } from "lucide-react";
import { FormSection } from "../../education-management/forms/FormSection";
import {
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
} from "../../education-management/forms/fieldStyles";

export interface ConvertLeadExtraSectionsProps {
  isEn: boolean;
  currency: string;
  showDiscount: boolean;
  discountType: "NONE" | "SIBLINGS" | "SEASONAL" | "CUSTOM";
  onDiscountTypeChange: (next: "NONE" | "SIBLINGS" | "SEASONAL" | "CUSTOM") => void;
  discountValue: number | "";
  onDiscountValueChange: (next: number | "") => void;
  discountAmount: number;
  discountError?: string;
  discountRef: React.RefObject<HTMLInputElement>;
  teachers: { id: string; name: string }[];
  teacherId: string;
  onTeacherIdChange: (next: string) => void;
  autoCredentials: boolean;
  onAutoCredentialsChange: (next: boolean) => void;
  username: string;
  onUsernameChange: (next: string) => void;
  password: string;
  onPasswordChange: (next: string) => void;
  copied: boolean;
  onGenerateCredentials: () => void;
  onCopyCredentials: () => void;
}

export const ConvertLeadExtraSections: React.FC<ConvertLeadExtraSectionsProps> = ({
  isEn,
  currency,
  showDiscount,
  discountType,
  onDiscountTypeChange,
  discountValue,
  onDiscountValueChange,
  discountAmount,
  discountError,
  discountRef,
  teachers,
  teacherId,
  onTeacherIdChange,
  autoCredentials,
  onAutoCredentialsChange,
  username,
  onUsernameChange,
  password,
  onPasswordChange,
  copied,
  onGenerateCredentials,
  onCopyCredentials,
}) => {
  const uid = useId();
  const discountTypeId = `${uid}-disc-type`;
  const discountValId = `${uid}-disc-val`;
  const teacherIdAttr = `${uid}-teacher`;
  const usernameId = `${uid}-user`;
  const passwordId = `${uid}-pass`;
  const autoCredId = `${uid}-auto-cred`;

  const selectedTeacherName = teachers.find((t) => t.id === teacherId)?.name || undefined;
  const discountSummary =
    discountAmount > 0 ? `-${discountAmount.toLocaleString()} ${currency}` : undefined;

  return (
    <>
      <FormSection
        label={isEn ? "Discount" : "خصم"}
        value={showDiscount ? discountSummary : undefined}
        defaultOpen={Boolean(discountError)}
      >
        <div className="space-y-1">
          <label htmlFor={discountTypeId} className={LABEL_CLS}>
            {isEn ? "Discount type" : "نوع الخصم"}
          </label>
          <select
            id={discountTypeId}
            className={FIELD_CLS}
            value={discountType}
            disabled={!showDiscount}
            onChange={(e) => {
              const next = e.target.value as "NONE" | "SIBLINGS" | "SEASONAL" | "CUSTOM";
              onDiscountTypeChange(next);
              if (next === "NONE") onDiscountValueChange("");
            }}
          >
            <option value="NONE">{isEn ? "No discount" : "بدون خصم"}</option>
            <option value="SIBLINGS">{isEn ? "Sibling discount (15%)" : "خصم أخوات (15%)"}</option>
            <option value="SEASONAL">{isEn ? "Seasonal promo (20%)" : "عرض موسمي (20%)"}</option>
            <option value="CUSTOM">{isEn ? "Custom amount" : "خصم مخصص"}</option>
          </select>
        </div>

        {showDiscount && discountType !== "NONE" ? (
          <div className="space-y-1">
            <label htmlFor={discountValId} className={LABEL_CLS}>
              {isEn ? `Discount amount (${currency})` : `قيمة الخصم (${currency})`}
            </label>
            <input
              ref={discountRef}
              id={discountValId}
              type="number"
              min={0}
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={discountValue}
              onChange={(e) => onDiscountValueChange(e.target.value ? Number(e.target.value) : "")}
            />
            {discountError ? <p role="alert" className={ERROR_CLS}>{discountError}</p> : null}
          </div>
        ) : null}
      </FormSection>

      <FormSection label={isEn ? "Teacher" : "المدرس"} value={selectedTeacherName}>
        <div className="space-y-1">
          <label htmlFor={teacherIdAttr} className={LABEL_CLS}>
            {isEn ? "Teacher" : "المدرس"}
          </label>
          <select
            id={teacherIdAttr}
            className={FIELD_CLS}
            value={teacherId}
            onChange={(e) => onTeacherIdChange(e.target.value)}
          >
            <option value="">{isEn ? "-- Not assigned --" : "-- تحديد لاحقاً --"}</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      </FormSection>

      <FormSection
        label={isEn ? "Guardian account" : "حساب ولي الأمر"}
        value={autoCredentials && password ? (isEn ? "Ready" : "جاهز") : undefined}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={usernameId} className={LABEL_CLS}>
              {isEn ? "Username" : "اسم المستخدم"}
            </label>
            <input
              id={usernameId}
              type="text"
              dir="ltr"
              className={`${FIELD_CLS} font-mono`}
              value={username}
              onChange={(e) => onUsernameChange(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={passwordId} className={LABEL_CLS}>
              {isEn ? "Password" : "كلمة المرور"}
            </label>
            <input
              id={passwordId}
              type="text"
              dir="ltr"
              className={`${FIELD_CLS} font-mono`}
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
            />
          </div>
        </div>

        <label htmlFor={autoCredId} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-8">
          <input
            id={autoCredId}
            type="checkbox"
            checked={autoCredentials}
            onChange={(e) => onAutoCredentialsChange(e.target.checked)}
            className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
          />
          <span>{isEn ? "Create portal account" : "إنشاء حساب للمنصة"}</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onGenerateCredentials} className={BTN_SECONDARY_CLS}>
            {isEn ? "Generate" : "توليد"}
          </button>
          <button type="button" onClick={onCopyCredentials} className={`${BTN_SECONDARY_CLS} gap-1.5`}>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? (isEn ? "Copied" : "تم النسخ") : isEn ? "Copy" : "نسخ"}</span>
          </button>
        </div>
      </FormSection>
    </>
  );
};
