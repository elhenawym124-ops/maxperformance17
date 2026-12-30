import React, { useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { EducationSegments } from "../../education-management/EducationSegments";
import { FormSheet } from "../../education-management/forms/FormSheet";
import { FormSection } from "../../education-management/forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../../education-management/forms/fieldStyles";

export interface CouponFormPayload {
  code: string;
  type: "PERCENT" | "AMOUNT";
  value: number;
  maxUses: number | null;
  perStudentLimit: number | null;
  validUntil: string | null;
  validFrom?: string;
}

export interface CouponModalProps {
  isEn: boolean;
  onClose: () => void;
  onSave: (payload: CouponFormPayload) => Promise<boolean | void>;
}

export const CouponModal: React.FC<CouponModalProps> = ({ isEn, onClose, onSave }) => {
  const uid = useId();
  const [code, setCode] = useState("");
  const [type, setType] = useState<"PERCENT" | "AMOUNT">("PERCENT");
  const [value, setValue] = useState("10");
  const [maxUses, setMaxUses] = useState("");
  const [perStudentLimit, setPerStudentLimit] = useState("1");
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ code?: string; value?: string }>({});

  const savingRef = useRef(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async () => {
    if (savingRef.current) return;

    if (!code.trim()) {
      setErrors({ code: isEn ? "Code is required" : "كود الخصم مطلوب" });
      focusAndScroll(codeRef.current);
      return;
    }

    const numVal = Number(value);
    if (value.trim() === "" || !Number.isFinite(numVal) || numVal <= 0) {
      setErrors({ value: isEn ? "Enter a valid value" : "أدخل قيمة صحيحة" });
      focusAndScroll(valueRef.current);
      return;
    }

    if (type === "PERCENT" && numVal > 100) {
      setErrors({ value: isEn ? "Percentage cannot exceed 100%" : "نسبة الخصم لا تتجاوز 100%" });
      focusAndScroll(valueRef.current);
      return;
    }

    setErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const payload: CouponFormPayload = {
        code: code.trim(),
        type,
        value: numVal,
        maxUses: maxUses.trim() === "" ? null : Number(maxUses),
        perStudentLimit: perStudentLimit.trim() === "" ? null : Number(perStudentLimit),
        validUntil: validUntil || null,
        ...(validFrom ? { validFrom } : {}),
      };
      await onSave(payload);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const limitsSummary = maxUses.trim()
    ? maxUses.trim()
    : undefined;
  const datesSummary = validUntil || validFrom || undefined;

  const codeId = `${uid}-code`;
  const valueId = `${uid}-value`;
  const maxUsesId = `${uid}-max-uses`;
  const perStudentId = `${uid}-per-student`;
  const validFromId = `${uid}-valid-from`;
  const validUntilId = `${uid}-valid-until`;

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? isEn ? "Saving..." : "جارٍ الحفظ..."
            : isEn ? "Add code" : "إضافة كود"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={isEn ? "Add discount code" : "إضافة كود خصم"} onClose={onClose} footer={footer} isEn={isEn}>
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label htmlFor={codeId} className={LABEL_CLS}>
            {isEn ? "Code" : "الكود"} *
          </label>
          <input
            ref={codeRef}
            id={codeId}
            type="text"
            dir="ltr"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (errors.code) setErrors((prev) => ({ ...prev, code: undefined }));
            }}
            placeholder="EID25"
            className={`${FIELD_CLS} font-mono uppercase`}
          />
          {errors.code ? <p role="alert" className={ERROR_CLS}>{errors.code}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={valueId} className={LABEL_CLS}>
              {isEn ? "Value" : "القيمة"} *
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
            <EducationSegments<"PERCENT" | "AMOUNT">
              value={type}
              onChange={(next) => {
                setType(next);
                if (errors.value) setErrors((prev) => ({ ...prev, value: undefined }));
              }}
              label={isEn ? "Type" : "النوع"}
              options={[
                { value: "PERCENT", label: isEn ? "Percent" : "نسبة %" },
                { value: "AMOUNT", label: isEn ? "Fixed" : "مبلغ ثابت" },
              ]}
            />
          </div>
        </div>

        <FormSection label={isEn ? "Limits" : "الحدود"} value={limitsSummary}>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={maxUsesId} className={LABEL_CLS}>
                {isEn ? "Max uses" : "أقصى استخدام"}
              </label>
              <input
                id={maxUsesId}
                type="number"
                min={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="∞"
                className={`${FIELD_CLS} font-mono tabular-nums`}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={perStudentId} className={LABEL_CLS}>
                {isEn ? "Per student" : "لكل طالب"}
              </label>
              <input
                id={perStudentId}
                type="number"
                min={1}
                value={perStudentLimit}
                onChange={(e) => setPerStudentLimit(e.target.value)}
                className={`${FIELD_CLS} font-mono tabular-nums`}
              />
            </div>
          </div>
        </FormSection>

        <FormSection label={isEn ? "Dates" : "التواريخ"} value={datesSummary}>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={validFromId} className={LABEL_CLS}>
                {isEn ? "Valid from" : "صالح من"}
              </label>
              <input
                id={validFromId}
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className={`${FIELD_CLS} font-mono tabular-nums`}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={validUntilId} className={LABEL_CLS}>
                {isEn ? "Valid until" : "صالح حتى"}
              </label>
              <input
                id={validUntilId}
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className={`${FIELD_CLS} font-mono tabular-nums`}
              />
            </div>
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
};
