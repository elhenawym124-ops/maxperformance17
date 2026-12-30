import React, { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { DemoDayAttendee } from "./types";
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
import { cleanNotes, countPhoneDigits, toAsciiDigits } from "./helpers";

interface EditAttendeeModalProps {
  isOpen: boolean;
  attendee: DemoDayAttendee | null;
  branches?: Array<{ id: string; name: string; city?: string }>;
  onClose: () => void;
  onSave: (data: Partial<DemoDayAttendee>) => Promise<void>;
  isEn?: boolean;
}

export function EditAttendeeModal({
  isOpen,
  attendee,
  branches = [],
  onClose,
  onSave,
  isEn = false,
}: EditAttendeeModalProps) {
  const uid = useId();
  const studentNameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const ageId = `${uid}-age`;
  const guardianId = `${uid}-guardian`;
  const phone2Id = `${uid}-phone2`;
  const branchIdAttr = `${uid}-branch`;
  const gradeId = `${uid}-grade`;
  const emailId = `${uid}-email`;
  const notesId = `${uid}-notes`;

  const studentNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);

  const [studentName, setStudentName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [phone, setPhone] = useState("");
  const [phone2, setPhone2] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState<number | "">("");
  const [grade, setGrade] = useState("");
  const [branchId, setBranchId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ studentName?: string; phone?: string; form?: string }>({});

  useEffect(() => {
    if (!isOpen || !attendee) return;
    setStudentName(attendee.studentName || "");
    setGuardianName(attendee.guardianName || "");
    setPhone(attendee.phone || "");
    setPhone2(attendee.phone2 || "");
    setEmail(attendee.email || "");
    setAge(attendee.age ?? "");
    setGrade(attendee.grade || "");
    setBranchId(attendee.branchId || "");
    setNotes(cleanNotes(attendee.notes));
    setErrors({});
  }, [attendee, isOpen]);

  if (!isOpen || !attendee) return null;

  const hasExtraValues = Boolean(
    attendee.phone2 || attendee.email || attendee.grade || attendee.branchId || cleanNotes(attendee.notes),
  );

  const handleSave = async () => {
    if (savingRef.current) return;
    const normalizedPhone = toAsciiDigits(phone).trim();
    const normalizedPhone2 = toAsciiDigits(phone2).trim();
    const nextErrors: { studentName?: string; phone?: string } = {};

    if (!studentName.trim()) {
      nextErrors.studentName = isEn ? "Child name is required" : "اسم الطفل مطلوب";
    }
    if (!normalizedPhone) {
      nextErrors.phone = isEn ? "Phone number is required" : "رقم الهاتف مطلوب";
    } else if (countPhoneDigits(normalizedPhone) < 8) {
      nextErrors.phone = isEn
        ? "Phone number is invalid"
        : "رقم الهاتف غير صحيح";
    }

    if (nextErrors.studentName || nextErrors.phone) {
      setErrors(nextErrors);
      if (nextErrors.studentName) focusAndScroll(studentNameRef.current);
      else focusAndScroll(phoneRef.current);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setErrors({});
    try {
      await onSave({
        studentName: studentName.trim(),
        guardianName: guardianName.trim() || null,
        phone: normalizedPhone,
        phone2: normalizedPhone2 || null,
        email: email.trim() || null,
        age: age === "" ? null : Number(age),
        grade: grade.trim() || null,
        branchId: branchId || null,
        notes: notes.trim() || null,
      });
      onClose();
    } catch (err: unknown) {
      setErrors({
        form: err instanceof Error
          ? err.message
          : isEn
            ? "Failed to update attendee"
            : "فشل تحديث بيانات الحاضر",
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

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
      title={isEn ? "Edit Attendee" : "تعديل حاضر"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div key={attendee.id} className="space-y-3.5">
        {errors.form ? <p role="alert" className={ERROR_CLS}>{errors.form}</p> : null}

        <div className="space-y-1">
          <label htmlFor={studentNameId} className={LABEL_CLS}>
            {isEn ? "Child name" : "اسم الطفل"} *
          </label>
          <input
            ref={studentNameRef}
            id={studentNameId}
            type="text"
            value={studentName}
            onChange={(e) => {
              setStudentName(e.target.value);
              if (errors.studentName) setErrors((p) => ({ ...p, studentName: undefined }));
            }}
            className={FIELD_CLS}
          />
          {errors.studentName ? <p role="alert" className={ERROR_CLS}>{errors.studentName}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor={phoneId} className={LABEL_CLS}>
              {isEn ? "Phone" : "رقم الهاتف"} *
            </label>
            <input
              ref={phoneRef}
              id={phoneId}
              type="tel"
              inputMode="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => {
                setPhone(toAsciiDigits(e.target.value));
                if (errors.phone) setErrors((p) => ({ ...p, phone: undefined }));
              }}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
            {errors.phone ? <p role="alert" className={ERROR_CLS}>{errors.phone}</p> : null}
          </div>
          <div className="space-y-1">
            <label htmlFor={ageId} className={LABEL_CLS}>
              {isEn ? "Age" : "السن"}
            </label>
            <input
              id={ageId}
              type="number"
              min={3}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value ? Number(e.target.value) : "")}
              className={`${FIELD_CLS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor={guardianId} className={LABEL_CLS}>
            {isEn ? "Guardian name" : "اسم ولي الأمر"}
          </label>
          <input
            id={guardianId}
            type="text"
            value={guardianName}
            onChange={(e) => setGuardianName(e.target.value)}
            className={FIELD_CLS}
          />
        </div>

        <FormSection
          label={isEn ? "Additional details" : "تفاصيل إضافية"}
          defaultOpen={hasExtraValues}
        >
          <div className={`grid gap-2.5 ${branches.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="space-y-1">
              <label htmlFor={phone2Id} className={LABEL_CLS}>
                {isEn ? "Second phone" : "هاتف بديل"}
              </label>
              <input
                id={phone2Id}
                type="tel"
                inputMode="tel"
                dir="ltr"
                value={phone2}
                onChange={(e) => setPhone2(toAsciiDigits(e.target.value))}
                className={`${FIELD_CLS} font-mono tabular-nums`}
              />
            </div>
            {branches.length > 0 ? (
              <div className="space-y-1">
                <label htmlFor={branchIdAttr} className={LABEL_CLS}>
                  {isEn ? "Branch" : "الفرع"}
                </label>
                <select
                  id={branchIdAttr}
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className={FIELD_CLS}
                >
                  <option value="">{isEn ? "-- No branch --" : "-- بدون فرع --"}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.city ? ` (${b.city})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={gradeId} className={LABEL_CLS}>
                {isEn ? "Grade / level" : "المستوى الدراسي"}
              </label>
              <input
                id={gradeId}
                type="text"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className={FIELD_CLS}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={emailId} className={LABEL_CLS}>
                {isEn ? "Email" : "البريد الإلكتروني"}
              </label>
              <input
                id={emailId}
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={FIELD_CLS}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={notesId} className={LABEL_CLS}>
              {isEn ? "Notes" : "ملاحظات"}
            </label>
            <textarea
              id={notesId}
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={TEXTAREA_CLS}
            />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
}

export default EditAttendeeModal;
