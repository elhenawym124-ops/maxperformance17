import React, { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { QuickStudentInput } from "./useEnrollmentForm";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
  isValidEgyptPhone,
} from "./fieldStyles";

export interface QuickStudentFormProps {
  isEn: boolean;
  onCancel: () => void;
  onCreated: () => void;
  onQuickCreate: (input: QuickStudentInput) => Promise<{ ok: boolean; error?: string }>;
}

const EMPTY: QuickStudentInput = {
  firstName: "",
  lastName: "",
  guardianName: "",
  guardianPhone: "",
};

export const QuickStudentForm: React.FC<QuickStudentFormProps> = ({
  isEn,
  onCancel,
  onCreated,
  onQuickCreate,
}) => {
  const [form, setForm] = useState<QuickStudentInput>(EMPTY);
  const [errors, setErrors] = useState<Partial<QuickStudentInput & { submit: string }>>({});
  const [saving, setSaving] = useState(false);

  const firstNameRef = useRef<HTMLInputElement>(null);
  const guardianNameRef = useRef<HTMLInputElement>(null);
  const guardianPhoneRef = useRef<HTMLInputElement>(null);

  const handleSave = async () => {
    if (saving) return;
    if (!form.firstName.trim()) {
      setErrors({ firstName: isEn ? "First name is required" : "الاسم الأول مطلوب" });
      focusAndScroll(firstNameRef.current);
      return;
    }
    if (!form.guardianName.trim()) {
      setErrors({ guardianName: isEn ? "Guardian name is required" : "اسم ولي الأمر مطلوب" });
      focusAndScroll(guardianNameRef.current);
      return;
    }
    if (!form.guardianPhone.trim()) {
      setErrors({ guardianPhone: isEn ? "Guardian phone is required" : "هاتف ولي الأمر مطلوب" });
      focusAndScroll(guardianPhoneRef.current);
      return;
    }
    if (!isValidEgyptPhone(form.guardianPhone)) {
      setErrors({
        guardianPhone: isEn
          ? "Enter an 11-digit Egyptian number (010/011/012/015)"
          : "أدخل رقم مصري من 11 رقماً يبدأ بـ 010/011/012/015",
      });
      focusAndScroll(guardianPhoneRef.current);
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const res = await onQuickCreate(form);
      if (res.ok) {
        setForm(EMPTY);
        onCreated();
      } else if (res.error) {
        setErrors({ submit: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-lg bg-muted/35 p-3">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
        <span className="text-xs font-semibold text-foreground">
          {isEn ? "New student" : "طالب جديد"}
        </span>
        <button type="button" onClick={onCancel} className="inline-flex min-h-9 items-center text-xs text-muted-foreground hover:text-foreground">
          {isEn ? "Cancel" : "إلغاء"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="quick-student-first-name" className={LABEL_CLS}>
            {isEn ? "First name *" : "الاسم الأول *"}
          </label>
          <input
            ref={firstNameRef}
            id="quick-student-first-name"
            type="text"
            className={FIELD_CLS}
            value={form.firstName}
            onChange={(e) => {
              setForm({ ...form, firstName: e.target.value });
              if (errors.firstName) setErrors((p) => ({ ...p, firstName: undefined }));
            }}
          />
          {errors.firstName ? <p role="alert" className={ERROR_CLS}>{errors.firstName}</p> : null}
        </div>
        <div className="space-y-1">
          <label htmlFor="quick-student-last-name" className={LABEL_CLS}>
            {isEn ? "Last name" : "الاسم الأخير"}
          </label>
          <input
            id="quick-student-last-name"
            type="text"
            className={FIELD_CLS}
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="quick-student-guardian-name" className={LABEL_CLS}>
            {isEn ? "Guardian name *" : "اسم ولي الأمر *"}
          </label>
          <input
            ref={guardianNameRef}
            id="quick-student-guardian-name"
            type="text"
            className={FIELD_CLS}
            value={form.guardianName}
            onChange={(e) => {
              setForm({ ...form, guardianName: e.target.value });
              if (errors.guardianName) setErrors((p) => ({ ...p, guardianName: undefined }));
            }}
          />
          {errors.guardianName ? <p role="alert" className={ERROR_CLS}>{errors.guardianName}</p> : null}
        </div>
        <div className="space-y-1">
          <label htmlFor="quick-student-guardian-phone" className={LABEL_CLS}>
            {isEn ? "Guardian phone *" : "هاتف ولي الأمر *"}
          </label>
          <input
            ref={guardianPhoneRef}
            id="quick-student-guardian-phone"
            type="tel"
            dir="ltr"
            placeholder="01012345678"
            className={`${FIELD_CLS} font-mono tabular-nums`}
            value={form.guardianPhone}
            onChange={(e) => {
              setForm({ ...form, guardianPhone: e.target.value });
              if (errors.guardianPhone) setErrors((p) => ({ ...p, guardianPhone: undefined }));
            }}
          />
          {errors.guardianPhone ? <p role="alert" className={ERROR_CLS}>{errors.guardianPhone}</p> : null}
        </div>
      </div>

      {errors.submit ? <p role="alert" className={ERROR_CLS}>{errors.submit}</p> : null}

      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className={BTN_SECONDARY_CLS}>
          {isEn ? "Back" : "رجوع"}
        </button>
        <button type="button" disabled={saving} onClick={handleSave} className={BTN_PRIMARY_CLS}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>{isEn ? "Save & select" : "حفظ واختيار"}</span>
        </button>
      </div>
    </div>
  );
};
