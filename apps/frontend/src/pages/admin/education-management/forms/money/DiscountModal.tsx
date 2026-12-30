import React, { useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Switch } from "../../../../../components/ui/switch";
import type { EducationCustomDiscount } from "../../types";
import { EducationSegments } from "../../EducationSegments";
import { FormSheet } from "../FormSheet";
import { FormSection } from "../FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../fieldStyles";

export interface DiscountModalProps {
  discount?: EducationCustomDiscount | null;
  isEn: boolean;
  onClose: () => void;
  onSave: (payload: Omit<EducationCustomDiscount, "id">) => Promise<void>;
}

export const DiscountModal: React.FC<DiscountModalProps> = ({
  discount,
  isEn,
  onClose,
  onSave,
}) => {
  const uid = useId();
  const isEdit = Boolean(discount?.id);

  const [nameAr, setNameAr] = useState(discount?.nameAr || "");
  const [nameEn, setNameEn] = useState(discount?.nameEn || "");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">(discount?.type || "PERCENTAGE");
  const [value, setValue] = useState(discount ? String(discount.value ?? 0) : "10");
  const [code, setCode] = useState(discount?.code || "");
  const [isSiblingDiscount, setIsSiblingDiscount] = useState(
    Boolean(discount?.minSiblings && discount.minSiblings > 1)
  );
  const [minSiblings, setMinSiblings] = useState(
    discount?.minSiblings && discount.minSiblings > 1 ? String(discount.minSiblings) : "2"
  );
  const [description, setDescription] = useState(discount?.description || "");
  const [isActive, setIsActive] = useState(discount ? discount.isActive !== false : true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ nameAr?: string; value?: string }>({});

  const savingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);

  const handleSave = async () => {
    if (savingRef.current) return;

    if (!nameAr.trim()) {
      setErrors({ nameAr: isEn ? "Discount name is required" : "اسم الخصم مطلوب" });
      focusAndScroll(nameRef.current);
      return;
    }

    const numVal = Number(value);
    if (value.trim() === "" || !Number.isFinite(numVal) || numVal < 0) {
      setErrors({ value: isEn ? "Enter a valid value" : "أدخل قيمة صحيحة" });
      focusAndScroll(valueRef.current);
      return;
    }

    if (type === "PERCENTAGE" && numVal > 100) {
      setErrors({
        value: isEn ? "Percentage cannot exceed 100%" : "نسبة الخصم لا تتجاوز 100%",
      });
      focusAndScroll(valueRef.current);
      return;
    }

    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const siblingCount = Math.max(2, Number(minSiblings) || 2);
      const payload: Omit<EducationCustomDiscount, "id"> = isEdit
        ? {
            nameAr: nameAr.trim(),
            nameEn: nameEn.trim(),
            type,
            value: numVal,
            code: code.trim().toUpperCase(),
            minSiblings: isSiblingDiscount ? siblingCount : (null as unknown as undefined),
            description: description.trim(),
            isActive,
          }
        : {
            nameAr: nameAr.trim(),
            nameEn: nameEn.trim() || undefined,
            type,
            value: numVal,
            code: code.trim().toUpperCase() || undefined,
            minSiblings: isSiblingDiscount ? siblingCount : undefined,
            description: description.trim() || undefined,
            isActive,
          };
      await onSave(payload);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const hasLimitsValues = Boolean(
    isEdit && (discount?.code || (discount?.minSiblings && discount.minSiblings > 1))
  );
  const hasExtraValues = Boolean(
    isEdit && (discount?.nameEn || discount?.description || discount?.isActive === false)
  );
  const limitsSummary = code.trim().toUpperCase() || undefined;

  const nameId = `${uid}-name-ar`;
  const valueId = `${uid}-value`;
  const codeId = `${uid}-code`;
  const siblingCheckId = `${uid}-sibling-check`;
  const minSiblingsId = `${uid}-min-siblings`;
  const nameEnId = `${uid}-name-en`;
  const descId = `${uid}-desc`;

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={handleSave} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? isEn ? "Saving..." : "جارٍ الحفظ..."
            : isEn ? "Save" : "حفظ"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={
        isEdit
          ? isEn ? "Edit discount" : "تعديل خصم"
          : isEn ? "Add discount" : "إضافة خصم"
      }
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor={nameId} className={LABEL_CLS}>
            {isEn ? "Discount name" : "اسم الخصم"} *
          </label>
          <input
            ref={nameRef}
            id={nameId}
            type="text"
            maxLength={60}
            value={nameAr}
            onChange={(e) => {
              setNameAr(e.target.value);
              if (errors.nameAr) setErrors((prev) => ({ ...prev, nameAr: undefined }));
            }}
            className={FIELD_CLS}
          />
          {errors.nameAr ? <p role="alert" className={ERROR_CLS}>{errors.nameAr}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={valueId} className={LABEL_CLS}>
              {type === "PERCENTAGE"
                ? isEn ? "Percentage (%)" : "النسبة (%)"
                : isEn ? "Amount (EGP)" : "المبلغ (ج.م)"}{" "}
              *
            </label>
            <input
              ref={valueRef}
              id={valueId}
              type="number"
              min={0}
              step="any"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (errors.value) setErrors((prev) => ({ ...prev, value: undefined }));
              }}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
            {errors.value ? <p role="alert" className={ERROR_CLS}>{errors.value}</p> : null}
          </div>
          <div className="space-y-1">
            <span className={LABEL_CLS}>{isEn ? "Type" : "النوع"}</span>
            <EducationSegments<"PERCENTAGE" | "FIXED">
              value={type}
              onChange={(next) => {
                setType(next);
                if (errors.value) setErrors((prev) => ({ ...prev, value: undefined }));
              }}
              label={isEn ? "Type" : "النوع"}
              options={[
                { value: "PERCENTAGE", label: isEn ? "Percent" : "نسبة %" },
                { value: "FIXED", label: isEn ? "Fixed" : "مبلغ ثابت" },
              ]}
            />
          </div>
        </div>

        <FormSection
          label={isEn ? "Limits & code" : "الحدود والكود"}
          defaultOpen={hasLimitsValues}
          value={limitsSummary}
        >
          <div className="space-y-1">
            <label htmlFor={codeId} className={LABEL_CLS}>
              {isEn ? "Code" : "كود الخصم"}
            </label>
            <input
              id={codeId}
              type="text"
              dir="ltr"
              maxLength={30}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="EARLY10"
              className={`${FIELD_CLS} font-mono uppercase`}
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor={siblingCheckId}
              className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-foreground select-none"
            >
              <input
                id={siblingCheckId}
                type="checkbox"
                checked={isSiblingDiscount}
                onChange={(e) => setIsSiblingDiscount(e.target.checked)}
                className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span>{isEn ? "Applies to siblings (2+)" : "تطبيق للأخوة (2 فأكثر)"}</span>
            </label>

            {isSiblingDiscount ? (
              <div className="space-y-1">
                <label htmlFor={minSiblingsId} className={LABEL_CLS}>
                  {isEn ? "Minimum siblings" : "الحد الأدنى للأخوة"}
                </label>
                <input
                  id={minSiblingsId}
                  type="number"
                  min={2}
                  value={minSiblings}
                  onChange={(e) => setMinSiblings(e.target.value)}
                  className={`${FIELD_CLS} font-mono tabular-nums`}
                />
              </div>
            ) : null}
          </div>
        </FormSection>

        <FormSection
          label={isEn ? "Additional details" : "تفاصيل إضافية"}
          defaultOpen={hasExtraValues}
        >
          <div className="space-y-1">
            <label htmlFor={nameEnId} className={LABEL_CLS}>
              {isEn ? "English name" : "الاسم بالإنجليزية"}
            </label>
            <input
              id={nameEnId}
              type="text"
              dir="ltr"
              maxLength={60}
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className={FIELD_CLS}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={descId} className={LABEL_CLS}>
              {isEn ? "Notes" : "ملاحظات"}
            </label>
            <input
              id={descId}
              type="text"
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={FIELD_CLS}
            />
          </div>

          <div className="flex min-h-10 items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">
              {isEn ? "Active" : "مفعّل"}
            </span>
            <Switch
              checked={isActive}
              onCheckedChange={(val) => setIsActive(Boolean(val))}
              aria-label={isEn ? "Active status" : "حالة التفعيل"}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};
