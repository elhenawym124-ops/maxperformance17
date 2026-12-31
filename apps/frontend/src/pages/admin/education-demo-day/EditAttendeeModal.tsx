import React, { useEffect, useState } from "react";
import { X, Pencil, Check, AlertCircle } from "lucide-react";
import { DemoDayAttendee } from "./types";

interface EditAttendeeModalProps {
  isOpen: boolean;
  attendee: DemoDayAttendee | null;
  branches?: Array<{ id: string; name: string; city?: string }>;
  onClose: () => void;
  onSave: (data: Partial<DemoDayAttendee>) => Promise<void>;
  isEn?: boolean;
}

const inputCls =
  "w-full bg-background border border-input rounded-xl px-3 py-2 text-xs focus:ring-1 focus:ring-primary focus:outline-none";

export function EditAttendeeModal({
  isOpen,
  attendee,
  branches = [],
  onClose,
  onSave,
  isEn = false,
}: EditAttendeeModalProps) {
  const [studentName, setStudentName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [phone, setPhone] = useState("");
  const [phone2, setPhone2] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState<number | "">("");
  const [grade, setGrade] = useState("");
  const [branchId, setBranchId] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setNotes((attendee.notes || "").replace(/\[ATTR:\s*{.*?}\]/g, "").trim());
    setError(null);
  }, [attendee, isOpen]);

  if (!isOpen || !attendee) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !phone.trim()) {
      setError(isEn ? "Student name and phone number are required" : "اسم الطالب ورقم الهاتف مطلوبان");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onSave({
        studentName: studentName.trim(),
        guardianName: guardianName.trim() || null,
        phone: phone.trim(),
        phone2: phone2.trim() || null,
        email: email.trim() || null,
        age: age === "" ? null : Number(age),
        grade: grade.trim() || null,
        branchId: branchId || null,
        notes: notes.trim() || null,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || (isEn ? "Failed to update attendee" : "فشل تحديث بيانات الحاضر"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs">
      <div className="bg-card border border-border rounded-xl w-full max-w-xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between p-4 border-b border-border/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Pencil className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-foreground">
              {isEn ? "Edit Attendee Details" : "تعديل بيانات الحاضر"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {error && (
            <div className="flex items-center gap-2 p-3 text-xs rounded-xl bg-destructive/10 text-destructive border border-destructive/20">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {isEn ? "Student Name" : "اسم الطالب"} <span className="text-destructive">*</span>
              </label>
              <input type="text" required value={studentName} onChange={(e) => setStudentName(e.target.value)} className={inputCls} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Guardian Name" : "اسم ولي الأمر"}</label>
              <input type="text" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                {isEn ? "Phone" : "رقم الهاتف"} <span className="text-destructive">*</span>
              </label>
              <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" className={`${inputCls} font-mono`} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Alternative Phone" : "رقم هاتف بديل"}</label>
              <input type="tel" value={phone2} onChange={(e) => setPhone2(e.target.value)} dir="ltr" className={`${inputCls} font-mono`} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Email" : "البريد الإلكتروني"}</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" className={inputCls} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Age (Years)" : "السن (سنوات)"}</label>
              <input
                type="number"
                min="3"
                max="120"
                value={age}
                onChange={(e) => setAge(e.target.value ? Number(e.target.value) : "")}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Branch" : "فرع الحضور"}</label>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={inputCls}>
                <option value="">{isEn ? "-- No branch --" : "-- بدون فرع --"}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.city ? `(${b.city})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Grade / School Level" : "المرحلة الدراسية"}</label>
              <input type="text" value={grade} onChange={(e) => setGrade(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground">{isEn ? "Notes" : "الملاحظات"}</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} resize-none`} />
          </div>
        </form>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-border/80 bg-muted/20">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors disabled:opacity-50"
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all shadow-xs disabled:opacity-50"
          >
            {loading ? (
              <div className="w-3.5 h-3.5 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            {isEn ? "Save Changes" : "حفظ التعديلات"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default EditAttendeeModal;
