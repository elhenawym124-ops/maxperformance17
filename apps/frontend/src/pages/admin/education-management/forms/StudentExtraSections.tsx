import React from "react";
import { useTranslation } from "react-i18next";
import { Copy } from "lucide-react";
import { FormSection } from "./FormSection";
import { BTN_SECONDARY_CLS, FIELD_CLS, LABEL_CLS, TEXTAREA_CLS } from "./fieldStyles";

export interface StudentExtraSectionsProps {
  isEn: boolean;
  hasAdditionalValues: boolean;
  showGuardianPhone2: boolean;
  phone2: string;
  onPhone2Change: (v: string) => void;
  guardianPhone2: string;
  onGuardianPhone2Change: (v: string) => void;
  address: string;
  onAddressChange: (v: string) => void;
  code: string;
  onCodeChange: (v: string) => void;
  notes: string;
  onNotesChange: (v: string) => void;
  guardianEmail: string;
  onGuardianEmailChange: (v: string) => void;
  guardianPassword: string;
  onGuardianPasswordChange: (v: string) => void;
  hasGeneratedCredentials: boolean;
  onGenerateCredentials: () => void;
  onCopyCredentials: () => void;
}

export const StudentExtraSections: React.FC<StudentExtraSectionsProps> = ({
  isEn,
  hasAdditionalValues,
  showGuardianPhone2,
  phone2,
  onPhone2Change,
  guardianPhone2,
  onGuardianPhone2Change,
  address,
  onAddressChange,
  code,
  onCodeChange,
  notes,
  onNotesChange,
  guardianEmail,
  onGuardianEmailChange,
  guardianPassword,
  onGuardianPasswordChange,
  hasGeneratedCredentials,
  onGenerateCredentials,
  onCopyCredentials,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <FormSection label={isEn ? "Additional details" : "بيانات إضافية"} defaultOpen={hasAdditionalValues}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="student-phone2" className={LABEL_CLS}>
              {t("education.students.phone2", isEn ? "Student second phone" : "هاتف ثانٍ للطالب")}
            </label>
            <input id="student-phone2" type="tel" dir="ltr" className={`${FIELD_CLS} font-mono tabular-nums`} value={phone2} onChange={(e) => onPhone2Change(e.target.value)} />
          </div>
          {showGuardianPhone2 ? (
            <div className="space-y-1">
              <label htmlFor="student-guardian-phone2" className={LABEL_CLS}>
                {isEn ? "Guardian second phone" : "هاتف ثانٍ لولي الأمر"}
              </label>
              <input id="student-guardian-phone2" type="tel" dir="ltr" className={`${FIELD_CLS} font-mono tabular-nums`} value={guardianPhone2} onChange={(e) => onGuardianPhone2Change(e.target.value)} />
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="student-address" className={LABEL_CLS}>
              {t("education.students.address", isEn ? "Address" : "العنوان")}
            </label>
            <input id="student-address" type="text" className={FIELD_CLS} value={address} onChange={(e) => onAddressChange(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor="student-code" className={LABEL_CLS}>
              {t("education.students.code", isEn ? "Student code" : "كود الطالب")}
            </label>
            <input
              id="student-code"
              type="text"
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              placeholder={isEn ? "Auto-generated if empty" : "يُولّد تلقائياً إذا تُرك فارغاً"}
              value={code}
              onChange={(e) => onCodeChange(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="student-notes" className={LABEL_CLS}>
            {t("education.students.notes", isEn ? "Notes" : "ملاحظات")}
          </label>
          <textarea id="student-notes" rows={2} className={TEXTAREA_CLS} value={notes} onChange={(e) => onNotesChange(e.target.value)} />
        </div>
      </FormSection>

      <FormSection label={isEn ? "Guardian account" : "حساب ولي الأمر"} value={guardianPassword ? (isEn ? "Ready" : "جاهز") : undefined}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="student-guardian-email" className={LABEL_CLS}>
              {t("education.students.parentEmail", isEn ? "Email" : "البريد الإلكتروني")}
            </label>
            <input id="student-guardian-email" type="text" dir="ltr" className={`${FIELD_CLS} font-mono`} value={guardianEmail} onChange={(e) => onGuardianEmailChange(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor="student-guardian-password" className={LABEL_CLS}>
              {t("education.students.parentPassword", isEn ? "Password" : "كلمة المرور")}
            </label>
            <input id="student-guardian-password" type="text" dir="ltr" className={`${FIELD_CLS} font-mono`} value={guardianPassword} onChange={(e) => onGuardianPasswordChange(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onGenerateCredentials} className={BTN_SECONDARY_CLS}>
            {isEn ? "Generate" : "توليد"}
          </button>
          {guardianPassword || hasGeneratedCredentials ? (
            <button type="button" onClick={onCopyCredentials} className={`${BTN_SECONDARY_CLS} gap-1.5`}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Copy" : "نسخ"}</span>
            </button>
          ) : null}
        </div>
      </FormSection>
    </>
  );
};
