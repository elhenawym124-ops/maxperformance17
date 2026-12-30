import React, { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationTeacher, EducationSubject } from "./types";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import { TeacherRatesSection, type TeacherRateItem } from "./forms/study/TeacherRatesSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface TeacherModalProps {
  teacher?: Partial<EducationTeacher> | null;
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  onClose: () => void;
  onSave: (d: Partial<EducationTeacher>) => Promise<void>;
}

export const TeacherModal: React.FC<TeacherModalProps> = ({
  teacher,
  subjects,
  enableSubjects,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const isEdit = Boolean(teacher?.id);
  const uid = useId();

  const [name, setName] = useState(teacher?.name || "");
  const [phone, setPhone] = useState(teacher?.phone || "");
  const [email, setEmail] = useState(teacher?.email || "");
  const [bio, setBio] = useState(teacher?.bio || "");
  const [qualifications, setQualifications] = useState(teacher?.qualifications || "");
  const [password, setPassword] = useState("");
  const [subjectRates, setSubjectRates] = useState<TeacherRateItem[]>(
    teacher?.subjectRates?.map((sr) => ({
      subjectId: sr.subjectId,
      hourlyRate: sr.hourlyRate,
    })) || []
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const activeSubjects = subjects.filter((s) => s.isActive);
  const showRates = (enableSubjects !== false && activeSubjects.length > 0) || subjectRates.length > 0;
  const hasProfile = Boolean(isEdit && (teacher?.bio?.trim() || teacher?.qualifications?.trim()));

  const addRate = (subjectId: string) => {
    if (subjectRates.some((sr) => sr.subjectId === subjectId)) return;
    setSubjectRates((prev) => [...prev, { subjectId, hourlyRate: 0 }]);
  };

  const updRate = (subjectId: string, hourlyRate: number) => {
    setSubjectRates((prev) =>
      prev.map((sr) => (sr.subjectId === subjectId ? { ...sr, hourlyRate } : sr))
    );
  };

  const delRate = (subjectId: string) => {
    setSubjectRates((prev) => prev.filter((sr) => sr.subjectId !== subjectId));
  };

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!name.trim()) {
      setNameError(isEn ? "Teacher name is required" : "اسم المدرس مطلوب");
      focusAndScroll(nameRef.current);
      return;
    }

    setNameError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({
        ...(teacher || {}),
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        password: password || undefined,
        bio: bio.trim(),
        qualifications: qualifications.trim(),
        subjectRates,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEdit
    ? isEn ? "Edit teacher" : "تعديل مدرس"
    : isEn ? "Add teacher" : "إضافة مدرس";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.actions.save", isEn ? "Save" : "حفظ")}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor={`${uid}-name`} className={LABEL_CLS}>
            {isEn ? "Teacher name" : "اسم المدرس"} *
          </label>
          <input
            ref={nameRef}
            id={`${uid}-name`}
            type="text"
            className={FIELD_CLS}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
          />
          {nameError ? <p role="alert" className={ERROR_CLS}>{nameError}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={`${uid}-phone`} className={LABEL_CLS}>
              {t("education.teachers.phone", isEn ? "Phone" : "الهاتف")}
            </label>
            <input
              id={`${uid}-phone`}
              type="tel"
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-email`} className={LABEL_CLS}>
              {t("education.teachers.email", isEn ? "Email" : "البريد الإلكتروني")}
            </label>
            <input
              id={`${uid}-email`}
              type="email"
              dir="ltr"
              className={`${FIELD_CLS} font-mono`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        {showRates ? (
          <TeacherRatesSection
            isEn={isEn}
            uid={uid}
            subjects={subjects}
            subjectRates={subjectRates}
            defaultOpen={isEdit && subjectRates.length > 0}
            onAdd={addRate}
            onUpdate={updRate}
            onDelete={delRate}
          />
        ) : null}

        <FormSection label={isEn ? "Teacher portal login" : "دخول بوابة المدرس"}>
          <div className="space-y-1">
            <label htmlFor={`${uid}-password`} className={LABEL_CLS}>
              {isEn ? "Password" : "كلمة المرور"}
            </label>
            <input
              id={`${uid}-password`}
              type="password"
              dir="ltr"
              autoComplete="new-password"
              className={`${FIELD_CLS} font-mono`}
              placeholder={
                isEdit
                  ? isEn
                    ? "Leave empty to keep current password"
                    : "اتركها فارغة للإبقاء على كلمة المرور الحالية"
                  : undefined
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </FormSection>

        <FormSection label={isEn ? "Profile" : "نبذة"} defaultOpen={hasProfile}>
          <div className="space-y-1">
            <label htmlFor={`${uid}-bio`} className={LABEL_CLS}>
              {isEn ? "Bio" : "النبذة"}
            </label>
            <textarea
              id={`${uid}-bio`}
              rows={2}
              className={TEXTAREA_CLS}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-qualifications`} className={LABEL_CLS}>
              {isEn ? "Qualifications" : "المؤهلات"}
            </label>
            <textarea
              id={`${uid}-qualifications`}
              rows={2}
              className={TEXTAREA_CLS}
              value={qualifications}
              onChange={(e) => setQualifications(e.target.value)}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};
