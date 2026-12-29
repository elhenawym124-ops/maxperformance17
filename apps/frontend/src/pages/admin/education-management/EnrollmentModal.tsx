import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type {
  EducationEnrollment,
  EducationStudent,
  EducationPackage,
  EducationTeacher,
  EducationSubject,
  EducationCustomDiscount,
} from "./types";
import { DateInput } from "../../../components/ui/DateInput";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import { EnrollmentStudentField } from "./forms/EnrollmentStudentField";
import { EnrollmentPaymentSection } from "./forms/EnrollmentPaymentSection";
import { EnrollmentDiscountsSection } from "./forms/EnrollmentDiscountsSection";
import { useEnrollmentForm, type EnrollmentGroupOption } from "./forms/useEnrollmentForm";
import { BTN_PRIMARY_CLS, BTN_SECONDARY_CLS, ERROR_CLS, FIELD_CLS, LABEL_CLS, TEXTAREA_CLS, focusAndScroll } from "./forms/fieldStyles";

export interface EnrollmentModalProps {
  enrollment?: Partial<EducationEnrollment> | null;
  students: EducationStudent[];
  packages: EducationPackage[];
  teachers: EducationTeacher[];
  groups?: EnrollmentGroupOption[];
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  customDiscounts?: EducationCustomDiscount[];
  onClose: () => void;
  onSave: (d: Partial<EducationEnrollment>) => Promise<void>;
  onAddNewStudent?: (d: Partial<EducationStudent>) => Promise<EducationStudent | null>;
}

export const EnrollmentModal: React.FC<EnrollmentModalProps> = ({
  enrollment,
  students,
  packages,
  teachers,
  groups = [],
  enableSubjects = false,
  customDiscounts,
  onClose,
  onSave,
  onAddNewStudent,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const currency = isEn ? "EGP" : "ج.م";

  const [errors, setErrors] = useState<{ studentId?: string; packageId?: string }>({});
  const studentSearchRef = useRef<HTMLInputElement>(null);
  const packageRef = useRef<HTMLSelectElement>(null);

  const ef = useEnrollmentForm({
    enrollment, students, packages, teachers, groups, customDiscounts, isEn, onSave, onAddNewStudent,
  });

  const handleSave = async () => {
    const missing = await ef.submit();
    if (missing === "studentId") {
      setErrors({ studentId: isEn ? "Student is required" : "اختيار الطالب مطلوب" });
      focusAndScroll(studentSearchRef.current);
    } else if (missing === "packageId") {
      setErrors({ packageId: isEn ? "Package is required" : "اختيار الباقة مطلوب" });
      focusAndScroll(packageRef.current);
    } else {
      setErrors({});
    }
  };

  const title = ef.isEdit
    ? t("education.enrollments.modalTitleEdit", isEn ? "Edit Subscription" : "تعديل الاشتراك")
    : t("education.enrollments.modalTitleNew", isEn ? "Add New Subscription" : "إضافة اشتراك");

  const showGroup = ef.isGroupPackage && ef.availableGroups.length > 0;
  const showTeacher = !ef.groupId;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!ef.isEdit ? (
        <div className="min-w-0 text-xs">
          <div className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground">{isEn ? "To pay:" : "المطلوب:"}</span>
            <span className="font-semibold text-foreground">
              <span className="font-mono tabular-nums">{ef.financial.finalAmount.toLocaleString()}</span> {currency}
            </span>
          </div>
          {ef.remaining > 0 ? (
            <div className="flex items-baseline gap-1.5 text-warning">
              <span>{isEn ? "Remaining:" : "المتبقي:"}</span>
              <span className="font-semibold">
                <span className="font-mono tabular-nums">{ef.remaining.toLocaleString()}</span> {currency}
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <div />
      )}
      <div className="ms-auto flex items-center gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
        </button>
        <button type="button" onClick={handleSave} disabled={ef.saving} className={BTN_PRIMARY_CLS}>
          {ef.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {ef.saving
              ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
              : t("education.actions.save", isEn ? "Save" : "حفظ")}
          </span>
        </button>
      </div>
    </div>
  );

  if (ef.isEdit) {
    const editStudentName = enrollment?.student
      ? `${enrollment.student.firstName} ${enrollment.student.lastName || ""}`.trim()
      : ef.selectedStudent
      ? `${ef.selectedStudent.firstName} ${ef.selectedStudent.lastName || ""}`.trim()
      : "—";
    const editPackageName = enrollment?.package?.name || ef.selectedPackage?.name || "—";
    const editPaid = Number(enrollment?.amountPaid ?? ef.form.amountPaid ?? 0);
    const editTotal = Number(enrollment?.finalAmount ?? enrollment?.package?.price ?? ef.financial.finalAmount ?? 0);

    return (
      <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
        <div className="space-y-3.5">
          <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Student" : "الطالب"}</dt>
              <dd className="font-semibold text-foreground">{editStudentName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Package" : "الباقة"}</dt>
              <dd className="font-semibold text-foreground">{editPackageName}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Paid / Total" : "المدفوع / الإجمالي"}</dt>
              <dd className="font-semibold text-foreground">
                <span className="font-mono tabular-nums" dir="ltr">{editPaid.toLocaleString()} / {editTotal.toLocaleString()}</span> {currency}
              </dd>
            </div>
          </dl>

          <div className="space-y-1">
            <label htmlFor="enrollment-edit-teacher" className={LABEL_CLS}>
              {t("education.enrollments.teacher", isEn ? "Teacher" : "المدرس")}
            </label>
            <select
              id="enrollment-edit-teacher"
              className={FIELD_CLS}
              value={ef.form.teacherId || ""}
              onChange={(e) => ef.setForm({ ...ef.form, teacherId: e.target.value || "" })}
            >
              <option value="">{t("education.enrollments.notAssigned", isEn ? "-- Not assigned --" : "-- لم يحدد بعد --")}</option>
              {ef.filteredTeachers.filter((tc) => tc.isActive).map((tc) => (
                <option key={tc.id} value={tc.id}>{tc.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="enrollment-edit-expires" className={LABEL_CLS}>
              {t("education.enrollments.expiresAt", isEn ? "End date" : "تاريخ الانتهاء")}
            </label>
            <DateInput
              id="enrollment-edit-expires"
              className="w-full"
              value={ef.form.expiresAt?.split("T")[0] || ""}
              onChange={(e) => ef.setForm({ ...ef.form, expiresAt: e.target.value || "" })}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="enrollment-edit-notes" className={LABEL_CLS}>
              {isEn ? "Notes (admin only)" : "ملاحظات (للإدارة فقط)"}
            </label>
            <textarea
              id="enrollment-edit-notes"
              rows={2}
              className={TEXTAREA_CLS}
              value={(ef.form as any).notes || ""}
              onChange={(e) => ef.setForm({ ...ef.form, notes: e.target.value } as any)}
            />
          </div>
        </div>
      </FormSheet>
    );
  }

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <EnrollmentStudentField
          isEn={isEn}
          activeStudents={ef.activeStudents}
          selectedStudent={ef.selectedStudent}
          onSelectStudent={(id) => {
            ef.setForm((prev) => ({ ...prev, studentId: id }));
            if (errors.studentId) setErrors((p) => ({ ...p, studentId: undefined }));
          }}
          onClearStudent={() => ef.setForm((prev) => ({ ...prev, studentId: "" }))}
          onQuickCreate={async (input) => {
            const res = await ef.quickCreateStudent(input);
            if (res.ok && errors.studentId) setErrors((p) => ({ ...p, studentId: undefined }));
            return res;
          }}
          error={errors.studentId}
          searchInputRef={studentSearchRef}
        />

        <div className="space-y-1">
          <label htmlFor="enrollment-package" className={LABEL_CLS}>
            {t("education.enrollments.package", isEn ? "Package" : "الباقة")} *
          </label>
          <select
            ref={packageRef}
            id="enrollment-package"
            className={FIELD_CLS}
            value={ef.form.packageId}
            onChange={(e) => {
              const nextPackageId = e.target.value;
              const picked = packages.find((p) => p.id === nextPackageId);
              ef.setForm({ ...ef.form, packageId: nextPackageId, teacherId: "" });
              ef.setGroupId("");
              const months = Number(picked?.durationMonths || 0);
              if (months >= 2) ef.setInstallmentCount(Math.min(12, months));
              if (errors.packageId) setErrors((p) => ({ ...p, packageId: undefined }));
            }}
          >
            <option value="">{t("education.enrollments.selectPackage", isEn ? "Select Package" : "اختر الباقة")}</option>
            {packages.filter((p) => p.isActive).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{enableSubjects && p.subject?.name ? ` - ${p.subject.name}` : ""} ({p.hoursCount}{isEn ? "h" : "س"} - {p.price} {currency})
              </option>
            ))}
          </select>
          {errors.packageId ? <p role="alert" className={ERROR_CLS}>{errors.packageId}</p> : null}
        </div>

        {showGroup || showTeacher ? (
          <div className={`grid grid-cols-1 gap-2.5 ${showGroup && showTeacher ? "sm:grid-cols-2" : ""}`}>
            {showGroup ? (
              <div className="space-y-1">
                <label htmlFor="enrollment-group" className={LABEL_CLS}>{isEn ? "Group" : "المجموعة"}</label>
                <select
                  id="enrollment-group"
                  className={FIELD_CLS}
                  value={ef.groupId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const picked = ef.availableGroups.find((g) => g.id === nextId);
                    ef.setGroupId(nextId);
                    ef.setForm((prev) => ({ ...prev, teacherId: picked?.teacherId || "" }));
                  }}
                >
                  <option value="">{isEn ? "-- No group --" : "-- بدون مجموعة --"}</option>
                  {ef.availableGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}{g.teacherName ? ` - ${g.teacherName}` : ""}
                      {typeof g.activeMembers === "number" && typeof g.capacity === "number" ? ` (${g.activeMembers}/${g.capacity})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {showTeacher ? (
              <div className="space-y-1">
                <label htmlFor="enrollment-teacher" className={LABEL_CLS}>
                  {t("education.enrollments.teacher", isEn ? "Teacher" : "المدرس")}
                </label>
                <select
                  id="enrollment-teacher"
                  className={FIELD_CLS}
                  value={ef.form.teacherId || ""}
                  onChange={(e) => ef.setForm({ ...ef.form, teacherId: e.target.value || "" })}
                >
                  <option value="">{t("education.enrollments.notAssigned", isEn ? "-- Not assigned --" : "-- لم يحدد بعد --")}</option>
                  {ef.filteredTeachers.filter((tc) => tc.isActive).map((tc) => (
                    <option key={tc.id} value={tc.id}>{tc.name}</option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}

        <EnrollmentPaymentSection
          isEn={isEn}
          currency={currency}
          paymentMethod={ef.paymentMethod}
          onPaymentMethodChange={ef.setPaymentMethod}
          amountPaid={ef.form.amountPaid}
          onAmountPaidChange={(val) => ef.setForm({ ...ef.form, amountPaid: val })}
          installmentCount={ef.installmentCount}
          onInstallmentCountChange={ef.setInstallmentCount}
          installments={ef.installments}
          onDueDateChange={ef.handleDueDateChange}
        />

        <EnrollmentDiscountsSection
          isEn={isEn}
          activeDiscounts={ef.activeDiscounts}
          discountType={ef.discountType}
          onDiscountTypeChange={ef.handleDiscountTypeChange}
          discountValue={ef.discountValue}
          onDiscountValueChange={ef.setDiscountValue}
          basePrice={ef.basePrice}
          discountAmount={ef.financial.discountAmount}
          studentSiblingCount={ef.studentSiblingCount}
          promoCodeInput={ef.promoCodeInput}
          onPromoCodeInputChange={ef.setPromoCodeInput}
          onApplyPromoCode={ef.handleApplyPromoCode}
          promoMessage={ef.promoMessage}
        />

        <FormSection label={isEn ? "Additional details" : "تفاصيل إضافية"}>
          <div className="space-y-1">
            <label htmlFor="enrollment-expires" className={LABEL_CLS}>
              {t("education.enrollments.expiresAt", isEn ? "End date" : "تاريخ الانتهاء")}
            </label>
            <DateInput
              id="enrollment-expires"
              className="w-full"
              value={ef.form.expiresAt?.split("T")[0] || ""}
              onChange={(e) => ef.setForm({ ...ef.form, expiresAt: e.target.value || "" })}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="enrollment-notes" className={LABEL_CLS}>
              {isEn ? "Notes (admin only)" : "ملاحظات (للإدارة فقط)"}
            </label>
            <textarea
              id="enrollment-notes"
              rows={2}
              className={TEXTAREA_CLS}
              value={(ef.form as any).notes || ""}
              onChange={(e) => ef.setForm({ ...ef.form, notes: e.target.value } as any)}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};
