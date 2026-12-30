import React, { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationPackage, EducationSubject } from "./types";
import { EducationSegments } from "./EducationSegments";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import { PackageLevelAgeSection } from "./forms/study/PackageLevelAgeSection";
import { PackageScheduleSection, type PackageSlot } from "./forms/study/PackageScheduleSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface PackageModalProps {
  pkg?: Partial<EducationPackage> | null;
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  onClose: () => void;
  onSave: (d: Partial<EducationPackage>) => Promise<void>;
}

type FieldErrors = {
  name?: string;
  subjectId?: string;
  hoursCount?: string;
  ageTo?: string;
};

const toOptionalString = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(value);

export const PackageModal: React.FC<PackageModalProps> = ({
  pkg,
  subjects,
  enableSubjects = false,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const isEdit = Boolean(pkg?.id);
  const uid = useId();

  const [name, setName] = useState(pkg?.name || "");
  const [packageType, setPackageType] = useState<"GROUP" | "PRIVATE">(
    pkg?.packageType === "PRIVATE" ? "PRIVATE" : "GROUP"
  );
  const [subjectId, setSubjectId] = useState(pkg?.subjectId || "");
  const [price, setPrice] = useState<string>(pkg?.price == null ? "0" : String(pkg.price));
  const [hoursCount, setHoursCount] = useState<string>(pkg?.hoursCount == null ? "10" : String(pkg.hoursCount));
  const [sessionDuration, setSessionDuration] = useState<string>(pkg?.sessionDuration == null ? "60" : String(pkg.sessionDuration));
  const [levelNumber, setLevelNumber] = useState<string>(toOptionalString(pkg?.levelNumber));
  const [durationMonths, setDurationMonths] = useState<string>(toOptionalString(pkg?.durationMonths));
  const [ageFrom, setAgeFrom] = useState<string>(toOptionalString(pkg?.ageFrom));
  const [ageTo, setAgeTo] = useState<string>(toOptionalString(pkg?.ageTo));
  const [scheduleSlots, setScheduleSlots] = useState<PackageSlot[]>(
    Array.isArray(pkg?.scheduleSlots) ? pkg!.scheduleSlots.map((s) => ({ ...s })) : []
  );
  const [description, setDescription] = useState(pkg?.description || "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLSelectElement>(null);
  const hoursRef = useRef<HTMLInputElement>(null);
  const ageToRef = useRef<HTMLInputElement>(null);

  const subjectOptions = subjects.filter((s) => s.isActive || s.id === subjectId);

  const hasLevelOrAge = Boolean(
    isEdit && (pkg?.levelNumber || pkg?.durationMonths || pkg?.ageFrom || pkg?.ageTo)
  );
  const hasSchedule = Boolean(isEdit && (pkg?.scheduleSlots?.length ?? 0) > 0);
  const hasDescription = Boolean(isEdit && pkg?.description?.trim());

  const handleAddSlot = () => {
    setScheduleSlots((prev) => [
      ...prev,
      { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30" },
    ]);
  };

  const handleUpdateSlot = (idx: number, patch: Partial<PackageSlot>) => {
    setScheduleSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleRemoveSlot = (idx: number) => {
    setScheduleSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    if (savingRef.current) return;

    const nextErrors: FieldErrors = {};
    let firstInvalid: HTMLElement | null = null;

    if (!name.trim()) {
      nextErrors.name = isEn ? "Package name is required" : "اسم الباقة مطلوب";
      firstInvalid = firstInvalid || nameRef.current;
    }

    if (enableSubjects && !subjectId) {
      nextErrors.subjectId = isEn ? "Subject is required" : "اختيار المادة مطلوب";
      firstInvalid = firstInvalid || subjectRef.current;
    }

    const hoursNum = Number(hoursCount);
    if (!hoursCount.trim() || !Number.isFinite(hoursNum) || hoursNum <= 0) {
      nextErrors.hoursCount = isEn ? "Hours must be greater than 0" : "عدد الساعات يجب أن يكون أكبر من صفر";
      firstInvalid = firstInvalid || hoursRef.current;
    }

    if (ageFrom !== "" && ageTo !== "" && Number(ageTo) < Number(ageFrom)) {
      nextErrors.ageTo = isEn ? "Age to cannot be below age from" : "السن إلى يجب ألا يقل عن السن من";
      firstInvalid = firstInvalid || ageToRef.current;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      focusAndScroll(firstInvalid);
      return;
    }

    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({
        ...(pkg || {}),
        name: name.trim(),
        packageType,
        subjectId,
        price: price === "" ? 0 : Number(price),
        hoursCount: hoursNum,
        sessionDuration: sessionDuration === "" ? 60 : Number(sessionDuration),
        levelNumber: levelNumber === "" ? null : Number(levelNumber),
        durationMonths: durationMonths === "" ? null : Number(durationMonths),
        ageFrom: ageFrom === "" ? null : Number(ageFrom),
        ageTo: ageTo === "" ? null : Number(ageTo),
        scheduleSlots,
        description: description.trim(),
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEdit
    ? isEn ? "Edit package" : "تعديل باقة"
    : isEn ? "Add package" : "إضافة باقة";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>{saving ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...") : t("education.actions.save", isEn ? "Save" : "حفظ")}</span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor={`${uid}-name`} className={LABEL_CLS}>
            {t("education.packages.name", isEn ? "Package name" : "اسم الباقة")} *
          </label>
          <input
            ref={nameRef}
            id={`${uid}-name`}
            type="text"
            className={FIELD_CLS}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
            }}
          />
          {errors.name ? <p role="alert" className={ERROR_CLS}>{errors.name}</p> : null}
        </div>

        <div className="space-y-1">
          <span className={LABEL_CLS}>{isEn ? "Type" : "النوع"}</span>
          <EducationSegments<"GROUP" | "PRIVATE">
            value={packageType}
            onChange={setPackageType}
            label={isEn ? "Package type" : "نوع الباقة"}
            options={[
              { value: "GROUP", label: isEn ? "Group" : "مجموعة" },
              { value: "PRIVATE", label: isEn ? "Private" : "حصة فردية" },
            ]}
          />
        </div>

        {enableSubjects ? (
          <div className="space-y-1">
            <label htmlFor={`${uid}-subject`} className={LABEL_CLS}>
              {t("education.packages.subject", isEn ? "Subject" : "المادة")} *
            </label>
            <select
              ref={subjectRef}
              id={`${uid}-subject`}
              className={FIELD_CLS}
              value={subjectId}
              onChange={(e) => {
                const subId = e.target.value;
                const found = subjects.find((s) => s.id === subId);
                setSubjectId(subId);
                if ((price === "" || Number(price) === 0) && found?.price) {
                  setPrice(String(found.price));
                }
                if (errors.subjectId) setErrors((p) => ({ ...p, subjectId: undefined }));
              }}
            >
              <option value="">{t("education.packages.selectSubject", isEn ? "Select subject" : "اختر المادة")}</option>
              {subjectOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {errors.subjectId ? <p role="alert" className={ERROR_CLS}>{errors.subjectId}</p> : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor={`${uid}-price`} className={LABEL_CLS}>
              {t("education.packages.priceLabel", isEn ? "Price (EGP)" : "السعر (ج.م)")}
            </label>
            <input id={`${uid}-price`} type="number" min={0} dir="ltr" className={`${FIELD_CLS} font-mono tabular-nums`} value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${uid}-hours`} className={LABEL_CLS}>
              {t("education.packages.hoursCount", isEn ? "Hours" : "عدد الساعات")} *
            </label>
            <input
              ref={hoursRef} id={`${uid}-hours`} type="number" min={1} dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`} value={hoursCount}
              onChange={(e) => { setHoursCount(e.target.value); if (errors.hoursCount) setErrors((p) => ({ ...p, hoursCount: undefined })); }}
            />
            {errors.hoursCount ? <p role="alert" className={ERROR_CLS}>{errors.hoursCount}</p> : null}
          </div>

          <div className="col-span-2 space-y-1 sm:col-span-1">
            <label htmlFor={`${uid}-duration`} className={LABEL_CLS}>
              {t("education.packages.sessionDuration", isEn ? "Minutes/session" : "الدقائق/حصة")}
            </label>
            <input id={`${uid}-duration`} type="number" min={15} step={15} dir="ltr" className={`${FIELD_CLS} font-mono tabular-nums`} value={sessionDuration} onChange={(e) => setSessionDuration(e.target.value)} />
          </div>
        </div>

        <PackageLevelAgeSection
          isEn={isEn}
          uid={uid}
          defaultOpen={hasLevelOrAge}
          levelNumber={levelNumber}
          onLevelNumberChange={setLevelNumber}
          durationMonths={durationMonths}
          onDurationMonthsChange={setDurationMonths}
          ageFrom={ageFrom}
          onAgeFromChange={(v) => {
            setAgeFrom(v);
            if (errors.ageTo) setErrors((p) => ({ ...p, ageTo: undefined }));
          }}
          ageTo={ageTo}
          onAgeToChange={(v) => {
            setAgeTo(v);
            if (errors.ageTo) setErrors((p) => ({ ...p, ageTo: undefined }));
          }}
          ageToRef={ageToRef}
          ageToError={errors.ageTo}
        />

        <PackageScheduleSection
          isEn={isEn}
          uid={uid}
          slots={scheduleSlots}
          defaultOpen={hasSchedule}
          onAdd={handleAddSlot}
          onUpdate={handleUpdateSlot}
          onRemove={handleRemoveSlot}
        />

        <FormSection
          label={t("education.subjects.description", isEn ? "Description" : "الوصف")}
          defaultOpen={hasDescription}
        >
          <div>
            <label htmlFor={`${uid}-description`} className="sr-only">
              {t("education.subjects.description", isEn ? "Description" : "الوصف")}
            </label>
            <textarea
              id={`${uid}-description`}
              rows={2}
              className={TEXTAREA_CLS}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};
