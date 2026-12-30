import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { getLevelsForAge } from "../education-management/educationSharedHelpers";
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
import { countPhoneDigits, toAsciiDigits } from "./helpers";

interface AddAttendeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRegister: (data: any) => Promise<void>;
  demoDayTitle: string;
  branches?: Array<{ id: string; name: string; city?: string }>;
  isEn?: boolean;
}

export function AddAttendeeModal({
  isOpen,
  onClose,
  onRegister,
  branches = [],
  isEn = false,
}: AddAttendeeModalProps) {
  const uid = useId();
  const levelListId = `${uid}-levels`;
  const studentNameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const ageId = `${uid}-age`;
  const guardianId = `${uid}-guardian`;
  const phone2Id = `${uid}-phone2`;
  const branchIdAttr = `${uid}-branch`;
  const gradeId = `${uid}-grade`;
  const emailId = `${uid}-email`;
  const channelId = `${uid}-channel`;
  const campaignId = `${uid}-campaign`;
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
  const [branchId, setBranchId] = useState("");
  const [grade, setGrade] = useState("");
  const [sourceChannel, setSourceChannel] = useState("PHONE");
  const [campaignName, setCampaignName] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ studentName?: string; phone?: string; form?: string }>({});

  useEffect(() => {
    if (!isOpen) return;
    setStudentName("");
    setGuardianName("");
    setPhone("");
    setPhone2("");
    setEmail("");
    setAge("");
    setBranchId("");
    setGrade("");
    setSourceChannel("PHONE");
    setCampaignName("");
    setNotes("");
    setErrors({});
  }, [isOpen]);

  const suggestedLevels = useMemo(
    () => getLevelsForAge(typeof age === "number" ? age : undefined),
    [age],
  );

  if (!isOpen) return null;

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
    } else if (countPhoneDigits(normalizedPhone) < 10) {
      nextErrors.phone = isEn
        ? "Phone number must be at least 10 digits"
        : "رقم الهاتف يجب أن يحتوي على 10 أرقام على الأقل";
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
      await onRegister({
        studentName: studentName.trim(),
        guardianName: guardianName.trim() || null,
        phone: normalizedPhone,
        phone2: normalizedPhone2 || null,
        email: email.trim() || null,
        age: age === "" ? null : Number(age),
        branchId: branchId || null,
        grade: grade.trim() || null,
        leadSource: sourceChannel || "PHONE",
        campaignName: campaignName.trim() || null,
        notes: notes.trim() || null,
      });
      onClose();
    } catch (err: unknown) {
      setErrors({
        form: err instanceof Error
          ? err.message
          : isEn
            ? "Failed to register attendee"
            : "فشل تسجيل الحاضر",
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
      title={isEn ? "Add Attendee" : "إضافة حاضر"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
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
              placeholder="01012345678"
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
              max={80}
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

        <FormSection label={isEn ? "Additional details" : "تفاصيل إضافية"}>
          <div className={`grid gap-2.5 ${branches.length > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
            <div className="space-y-1">
              <label htmlFor={phone2Id} className={LABEL_CLS}>{isEn ? "Second phone" : "هاتف بديل"}</label>
              <input id={phone2Id} type="tel" inputMode="tel" dir="ltr" value={phone2} onChange={(e) => setPhone2(toAsciiDigits(e.target.value))} className={`${FIELD_CLS} font-mono tabular-nums`} />
            </div>
            {branches.length > 0 ? (
              <div className="space-y-1">
                <label htmlFor={branchIdAttr} className={LABEL_CLS}>{isEn ? "Branch" : "الفرع"}</label>
                <select id={branchIdAttr} value={branchId} onChange={(e) => setBranchId(e.target.value)} className={FIELD_CLS}>
                  <option value="">{isEn ? "-- Select --" : "-- اختر --"}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}{b.city ? ` (${b.city})` : ""}</option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={gradeId} className={LABEL_CLS}>{isEn ? "Grade / level" : "المستوى الدراسي"}</label>
              <input id={gradeId} type="text" list={levelListId} value={grade} onChange={(e) => setGrade(e.target.value)} className={FIELD_CLS} />
              <datalist id={levelListId}>
                {suggestedLevels.levels.map((lvl) => (
                  <option key={lvl.id} value={lvl.name} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <label htmlFor={emailId} className={LABEL_CLS}>{isEn ? "Email" : "البريد الإلكتروني"}</label>
              <input id={emailId} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD_CLS} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={channelId} className={LABEL_CLS}>{isEn ? "Channel" : "قناة الحجز"}</label>
              <select id={channelId} value={sourceChannel} onChange={(e) => setSourceChannel(e.target.value)} className={FIELD_CLS}>
                <option value="PHONE">{isEn ? "Phone" : "هاتف"}</option>
                <option value="WHATSAPP">{isEn ? "WhatsApp" : "واتساب"}</option>
                <option value="WALK_IN">{isEn ? "Walk-in" : "حضور مباشر"}</option>
                <option value="FACEBOOK">{isEn ? "Facebook" : "فيسبوك"}</option>
                <option value="INSTAGRAM">{isEn ? "Instagram" : "إنستجرام"}</option>
                <option value="MESSENGER">{isEn ? "Messenger" : "ماسنجر"}</option>
                <option value="REFERRAL">{isEn ? "Referral" : "ترشيح"}</option>
                <option value="WEBSITE">{isEn ? "Website" : "الموقع"}</option>
                <option value="OTHER">{isEn ? "Other" : "أخرى"}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={campaignId} className={LABEL_CLS}>{isEn ? "Campaign" : "الحملة"}</label>
              <input id={campaignId} type="text" value={campaignName} onChange={(e) => setCampaignName(e.target.value)} className={FIELD_CLS} />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={notesId} className={LABEL_CLS}>{isEn ? "Notes" : "ملاحظات"}</label>
            <textarea id={notesId} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={TEXTAREA_CLS} />
          </div>
        </FormSection>
      </div>
    </FormSheet>
  );
}
