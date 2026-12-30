import { useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { FormSheet } from "../education-management/forms/FormSheet";
import { FormSection } from "../education-management/forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  TEXTAREA_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { EducationSegments } from "../education-management/EducationSegments";
import { countPhoneDigits, toAsciiDigits } from "./helpers";

type Place = "ANY" | "OFFLINE" | "ONLINE";

export interface NewDemoRequest {
  studentName: string;
  phone: string;
  guardianName?: string;
  age?: number | null;
  locationPreference?: Place;
  branchId?: string;
  notes?: string;
}

interface AddRequestModalProps {
  branches: Array<{ id: string; name: string }>;
  onClose: () => void;
  onCreateRequest: (payload: NewDemoRequest) => Promise<void>;
  isEn?: boolean;
}

export function AddRequestModal({ branches, onClose, onCreateRequest, isEn = false }: AddRequestModalProps) {
  const uid = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [studentName, setStudentName] = useState("");
  const [phone, setPhone] = useState("");
  const [age, setAge] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [place, setPlace] = useState<Place>("ANY");
  const [branchId, setBranchId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; phone?: string; form?: string }>({});

  const save = async () => {
    if (savingRef.current) return;
    const cleanPhone = toAsciiDigits(phone).trim();
    const next: typeof errors = {};
    if (!studentName.trim()) next.name = isEn ? "Child name is required" : "اسم الطفل مطلوب";
    if (!cleanPhone) next.phone = isEn ? "Phone is required" : "رقم الهاتف مطلوب";
    else if (countPhoneDigits(cleanPhone) < 10) {
      next.phone = isEn ? "Phone number must be at least 10 digits" : "رقم الهاتف يجب أن يحتوي على 10 أرقام على الأقل";
    }
    setErrors(next);
    if (next.name || next.phone) {
      focusAndScroll(next.name ? nameRef.current : phoneRef.current);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onCreateRequest({
        studentName: studentName.trim(),
        phone: cleanPhone,
        guardianName: guardianName.trim() || undefined,
        age: age.trim() ? Number(age) : null,
        locationPreference: place,
        branchId: branchId || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setErrors({
        form: err instanceof Error ? err.message : isEn ? "Could not save the request" : "فشل حفظ الطلب",
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <FormSheet
      title={isEn ? "Add waitlist request" : "إضافة طلب انتظار"}
      onClose={onClose}
      isEn={isEn}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button type="button" onClick={save} disabled={saving} className={BTN_PRIMARY_CLS}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{saving ? (isEn ? "Saving..." : "جارٍ الحفظ...") : isEn ? "Save" : "حفظ"}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {errors.form ? <p role="alert" className={ERROR_CLS}>{errors.form}</p> : null}

        <div className="space-y-1">
          <label htmlFor={`${uid}-name`} className={LABEL_CLS}>{isEn ? "Child name" : "اسم الطفل"} *</label>
          <input
            ref={nameRef}
            id={`${uid}-name`}
            type="text"
            className={FIELD_CLS}
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
          />
          {errors.name ? <p role="alert" className={ERROR_CLS}>{errors.name}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={`${uid}-phone`} className={LABEL_CLS}>{isEn ? "Phone" : "رقم الهاتف"} *</label>
            <input
              ref={phoneRef}
              id={`${uid}-phone`}
              type="tel"
              dir="ltr"
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            {errors.phone ? <p role="alert" className={ERROR_CLS}>{errors.phone}</p> : null}
          </div>
          <div className="space-y-1">
            <label htmlFor={`${uid}-age`} className={LABEL_CLS}>{isEn ? "Age" : "السن"}</label>
            <input
              id={`${uid}-age`}
              type="number"
              min={3}
              max={99}
              className={`${FIELD_CLS} font-mono tabular-nums`}
              value={age}
              onChange={(e) => setAge(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1">
          <span className={LABEL_CLS}>{isEn ? "Place" : "المكان"}</span>
          <EducationSegments<Place>
            label={isEn ? "Place" : "المكان"}
            options={[
              { value: "ANY", label: isEn ? "Either" : "أي مكان" },
              { value: "OFFLINE", label: isEn ? "In center" : "في المركز" },
              { value: "ONLINE", label: isEn ? "Online" : "أونلاين" },
            ]}
            value={place}
            onChange={setPlace}
          />
        </div>

        <FormSection label={isEn ? "More details" : "تفاصيل إضافية"}>
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor={`${uid}-guardian`} className={LABEL_CLS}>{isEn ? "Guardian name" : "اسم ولي الأمر"}</label>
              <input
                id={`${uid}-guardian`}
                type="text"
                className={FIELD_CLS}
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-branch`} className={LABEL_CLS}>{isEn ? "Branch" : "الفرع"}</label>
              <select
                id={`${uid}-branch`}
                className={FIELD_CLS}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">{isEn ? "Not specified" : "غير محدد"}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-notes`} className={LABEL_CLS}>{isEn ? "Notes" : "ملاحظات"}</label>
              <textarea
                id={`${uid}-notes`}
                rows={2}
                className={TEXTAREA_CLS}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
}
