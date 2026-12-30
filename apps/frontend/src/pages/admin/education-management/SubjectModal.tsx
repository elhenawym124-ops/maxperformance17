import React, { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationSubject } from "./types";
import { FormSheet } from "./forms/FormSheet";
import { FormSection } from "./forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "./forms/fieldStyles";

export interface SubjectModalProps {
  subject?: Partial<EducationSubject> | null;
  onClose: () => void;
  onSave: (d: Partial<EducationSubject>) => Promise<void>;
}

type FieldErrors = {
  name?: string;
  price?: string;
};

export const SubjectModal: React.FC<SubjectModalProps> = ({
  subject,
  onClose,
  onSave,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const isEdit = Boolean(subject?.id);
  const uid = useId();

  const [name, setName] = useState(subject?.name || "");
  const [price, setPrice] = useState<string>(
    subject?.price === null || subject?.price === undefined ? "0" : String(subject.price)
  );
  const [description, setDescription] = useState(subject?.description || "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);

  const hasDescription = Boolean(isEdit && subject?.description?.trim());

  const handleSubmit = async () => {
    if (savingRef.current) return;

    const nextErrors: FieldErrors = {};
    let firstInvalid: HTMLElement | null = null;

    if (!name.trim()) {
      nextErrors.name = isEn ? "Subject name is required" : "اسم المادة مطلوب";
      firstInvalid = firstInvalid || nameRef.current;
    }

    if (price !== "") {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        nextErrors.price = isEn ? "Price must be 0 or greater" : "السعر يجب أن يكون صفراً أو أكبر";
        firstInvalid = firstInvalid || priceRef.current;
      }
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
        ...(subject || {}),
        name: name.trim(),
        description: description.trim(),
        price: price === "" ? 0 : Number(price),
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEdit
    ? isEn ? "Edit subject" : "تعديل مادة"
    : isEn ? "Add subject" : "إضافة مادة";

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
            {t("education.subjects.name", isEn ? "Subject name" : "اسم المادة")} *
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
          <label htmlFor={`${uid}-price`} className={LABEL_CLS}>
            {isEn ? "Price (EGP)" : "السعر (ج.م)"}
          </label>
          <input
            ref={priceRef}
            id={`${uid}-price`}
            type="number"
            min={0}
            step="any"
            dir="ltr"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={price}
            onChange={(e) => {
              setPrice(e.target.value);
              if (errors.price) setErrors((p) => ({ ...p, price: undefined }));
            }}
          />
          {errors.price ? <p role="alert" className={ERROR_CLS}>{errors.price}</p> : null}
        </div>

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
