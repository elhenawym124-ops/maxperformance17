import React, { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Plus } from "lucide-react";
import type { EducationStudent, Customer, EducationSubject } from "./types";
import { EducationSegments } from "./EducationSegments";
import { FormSheet } from "./forms/FormSheet";
import { StudentGuardianField } from "./forms/StudentGuardianField";
import { StudentExtraSections } from "./forms/StudentExtraSections";
import { useStudentForm, type StudentFieldErrors } from "./forms/useStudentForm";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface StudentModalProps {
  student?: Partial<EducationStudent> | null;
  subjects?: EducationSubject[];
  enableSubjects?: boolean;
  customers: Customer[];
  customerResults: Customer[];
  branches?: { id: string; name: string }[];
  packages?: Array<{
    id: string;
    name: string;
    levelNumber?: number | null;
    ageFrom?: number | null;
    ageTo?: number | null;
  }>;
  onCustomerSearch: (q: string) => void;
  onClose: () => void;
  onSave: (d: Partial<EducationStudent>) => Promise<EducationStudent | null | void>;
}

export const StudentModal: React.FC<StudentModalProps> = ({
  student,
  subjects = [],
  enableSubjects = false,
  customers,
  customerResults,
  branches = [],
  packages = [],
  onCustomerSearch,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const levelListId = useId();

  const firstNameRef = useRef<HTMLInputElement>(null);
  const studentPhoneRef = useRef<HTMLInputElement>(null);
  const guardianSearchRef = useRef<HTMLInputElement>(null);
  const guardianNameRef = useRef<HTMLInputElement>(null);
  const guardianPhoneRef = useRef<HTMLInputElement>(null);

  const sf = useStudentForm({
    student,
    customers,
    branches,
    packages,
    isEn,
    onCustomerSearch,
    onSave,
  });

  const handleSubmit = async () => {
    const invalid: keyof StudentFieldErrors | null = await sf.submit();
    const refs: Record<keyof StudentFieldErrors, React.RefObject<HTMLInputElement>> = {
      firstName: firstNameRef,
      studentPhone: studentPhoneRef,
      guardianSearch: guardianSearchRef,
      guardianName: guardianNameRef,
      guardianPhone: guardianPhoneRef,
    };
    if (invalid) focusAndScroll(refs[invalid].current);
  };

  const title = student?.id
    ? t("education.students.modalTitleEdit", isEn ? "Edit Student Details" : "تعديل بيانات الطالب")
    : t("education.students.modalTitleNew", isEn ? "Add New Student" : "إضافة طالب جديد");

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={sf.saving} className={BTN_PRIMARY_CLS}>
        {sf.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {sf.saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.actions.save", isEn ? "Save" : "حفظ")}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="student-first-name" className={LABEL_CLS}>
              {t("education.students.firstName", isEn ? "First Name" : "الاسم الأول")} *
            </label>
            <input
              ref={firstNameRef}
              id="student-first-name"
              type="text"
              className={FIELD_CLS}
              value={sf.form.firstName}
              onChange={(e) => {
                sf.setForm({ ...sf.form, firstName: e.target.value });
                if (sf.errors.firstName) sf.setErrors((p) => ({ ...p, firstName: undefined }));
              }}
            />
            {sf.errors.firstName ? <p role="alert" className={ERROR_CLS}>{sf.errors.firstName}</p> : null}
          </div>
          <div className="space-y-1">
            <label htmlFor="student-last-name" className={LABEL_CLS}>
              {t("education.students.lastName", isEn ? "Last Name" : "الاسم الأخير")}
            </label>
            <input
              id="student-last-name"
              type="text"
              className={FIELD_CLS}
              value={sf.form.lastName || ""}
              onChange={(e) => sf.setForm({ ...sf.form, lastName: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="student-age" className={LABEL_CLS}>{isEn ? "Age" : "السن"}</label>
            <input
              id="student-age"
              type="number"
              min={3}
              max={99}
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={sf.form.age ?? ""}
              onChange={(e) => sf.setForm({ ...sf.form, age: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <span className={LABEL_CLS}>{t("education.students.gender", isEn ? "Gender" : "الجنس")}</span>
            <EducationSegments<"MALE" | "FEMALE">
              value={sf.form.gender === "FEMALE" ? "FEMALE" : "MALE"}
              onChange={(val) => sf.setForm({ ...sf.form, gender: val })}
              label={t("education.students.gender", isEn ? "Gender" : "الجنس")}
              options={[
                { value: "MALE", label: t("education.students.male", isEn ? "Male" : "ذكر") },
                { value: "FEMALE", label: t("education.students.female", isEn ? "Female" : "أنثى") },
              ]}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="student-phone" className={LABEL_CLS}>
            {t("education.students.phone", isEn ? "Student phone" : "هاتف الطالب")}
          </label>
          <input
            ref={studentPhoneRef}
            id="student-phone"
            type="tel"
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            placeholder="01012345678"
            value={sf.form.phone || ""}
            onChange={(e) => {
              sf.setForm({ ...sf.form, phone: e.target.value });
              if (sf.errors.studentPhone) sf.setErrors((p) => ({ ...p, studentPhone: undefined }));
            }}
          />
          {sf.errors.studentPhone ? <p role="alert" className={ERROR_CLS}>{sf.errors.studentPhone}</p> : null}
        </div>

        <StudentGuardianField
          isEn={isEn}
          mode={sf.guardianMode}
          onModeChange={sf.handleModeChange}
          selectedCustomer={sf.selectedCustomer}
          guardianPhone2={sf.guardianPhone2}
          onClearCustomer={sf.clearCustomer}
          customerSearch={sf.customerSearch}
          onCustomerSearchChange={sf.setCustomerSearch}
          customerResults={customerResults}
          onSelectCustomer={sf.handleSelectCustomer}
          onSwitchToNewWithName={sf.handleSwitchToNewWithName}
          manualGuardian={sf.manualGuardian}
          onManualGuardianChange={(next) => {
            sf.setManualGuardian(next);
            sf.setErrors((p) => ({
              ...p,
              guardianName: next.name.trim() ? undefined : p.guardianName,
              guardianPhone: next.phone.trim() ? undefined : p.guardianPhone,
            }));
          }}
          studentPhone={sf.form.phone || ""}
          errors={sf.errors}
          searchInputRef={guardianSearchRef}
          guardianNameRef={guardianNameRef}
          guardianPhoneRef={guardianPhoneRef}
        />

        <div className={`grid grid-cols-1 gap-2.5 ${sf.availableBranches.length > 0 ? "sm:grid-cols-2" : ""}`}>
          {sf.availableBranches.length > 0 ? (
            <div className="space-y-1">
              <label htmlFor="student-branch" className={LABEL_CLS}>{isEn ? "Branch" : "الفرع"}</label>
              <select
                id="student-branch"
                className={FIELD_CLS}
                value={sf.form.branchId || ""}
                onChange={(e) => sf.setForm({ ...sf.form, branchId: e.target.value })}
              >
                <option value="">{isEn ? "Select branch" : "اختر الفرع"}</option>
                {sf.availableBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="space-y-1">
            <label htmlFor="student-grade" className={LABEL_CLS}>
              {t("education.students.grade", isEn ? "Level / Grade" : "المستوى الدراسي")}
            </label>
            <input
              id="student-grade"
              type="text"
              list={levelListId}
              className={FIELD_CLS}
              value={sf.form.grade || ""}
              onChange={(e) => sf.setForm({ ...sf.form, grade: e.target.value })}
            />
            <datalist id={levelListId}>
              {sf.ageLevelsData.levels.map((lvl) => (
                <option key={lvl.id} value={lvl.name} />
              ))}
            </datalist>
          </div>
        </div>

        {enableSubjects && subjects.length > 0 ? (
          <div className="space-y-1.5">
            <span className={LABEL_CLS}>{t("education.students.subjectsTitle", isEn ? "Subjects" : "المواد")}</span>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((sub) => {
                const active = sf.selectedSubjectIds.includes(sub.id) || sf.selectedSubjectIds.includes(sub.name);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => sf.toggleSubject(sub.id, sub.name)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors active:scale-[0.97] sm:min-h-8 ${
                      active ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/80"
                    }`}
                  >
                    {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
                    <span>{sub.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <StudentExtraSections
          isEn={isEn}
          hasAdditionalValues={sf.hasAdditionalValues}
          showGuardianPhone2={Boolean(sf.selectedCustomer || sf.isManualGuardian)}
          phone2={sf.form.phone2 || ""}
          onPhone2Change={(v) => sf.setForm({ ...sf.form, phone2: v })}
          guardianPhone2={sf.isManualGuardian ? sf.manualGuardian.phone2 : sf.guardianPhone2}
          onGuardianPhone2Change={(v) =>
            sf.isManualGuardian
              ? sf.setManualGuardian({ ...sf.manualGuardian, phone2: v })
              : sf.setGuardianPhone2(v)
          }
          address={sf.form.address || ""}
          onAddressChange={(v) => sf.setForm({ ...sf.form, address: v })}
          code={sf.form.code || ""}
          onCodeChange={(v) => sf.setForm({ ...sf.form, code: v })}
          notes={sf.form.notes || ""}
          onNotesChange={(v) => sf.setForm({ ...sf.form, notes: v })}
          guardianEmail={sf.guardianEmail}
          onGuardianEmailChange={sf.setGuardianEmail}
          guardianPassword={sf.guardianPassword}
          onGuardianPasswordChange={sf.setGuardianPassword}
          hasGeneratedCredentials={Boolean(sf.generatedCredentials)}
          onGenerateCredentials={sf.handleGenerateCredentials}
          onCopyCredentials={sf.handleCopyCredentials}
        />
      </div>
    </FormSheet>
  );
};
