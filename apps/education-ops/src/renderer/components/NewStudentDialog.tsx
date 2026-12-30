import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { Banner } from './Banner';
import { Spinner } from './Spinner';

const EGYPT_PHONE = /^01[0125]\d{8}$/;
const cleanPhone = (value: string) => value.replace(/[\s-]/g, '');

export function NewStudentDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [grade, setGrade] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!firstName.trim()) return setError('اسم الطالب مطلوب');
    if (!guardianName.trim()) return setError('اسم ولي الأمر مطلوب');
    if (!EGYPT_PHONE.test(cleanPhone(guardianPhone))) {
      return setError('رقم ولي الأمر يجب أن يكون 11 رقمًا يبدأ بـ 010/011/012/015');
    }
    if (studentPhone.trim() && !EGYPT_PHONE.test(cleanPhone(studentPhone))) {
      return setError('رقم هاتف الطالب غير صالح');
    }

    setBusy(true);
    setError('');
    const res = await apiRequest('POST', '/api/v1/education/students', undefined, {
      firstName: firstName.trim(),
      lastName: lastName.trim() || undefined,
      grade: grade.trim() || undefined,
      phone: studentPhone.trim() ? cleanPhone(studentPhone) : undefined,
      guardianName: guardianName.trim(),
      guardianPhone: cleanPhone(guardianPhone),
      notes: notes.trim() || undefined,
    });
    setBusy(false);

    if (res.ok) {
      const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
      const code = res.body?.data?.code;
      onDone(`تم تسجيل الطالب ${fullName}${code ? ` — الكود ${code}` : ''}`);
    } else {
      setError(res.error || 'تعذر تسجيل الطالب');
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button type="button" aria-label="إغلاق" className="animate-overlay absolute inset-0 cursor-default bg-petrol/25" onClick={busy ? undefined : onClose} />
      <form onSubmit={(e) => void submit(e)} className="animate-modal relative w-full max-w-lg rounded-xl border border-line bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold">طالب جديد</h3>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ns-first">اسم الطالب</label>
            <input id="ns-first" className="input w-full" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoFocus required />
          </div>
          <div>
            <label className="label" htmlFor="ns-last">اسم العائلة</label>
            <input id="ns-last" className="input w-full" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ns-grade">المرحلة</label>
            <input id="ns-grade" className="input w-full" value={grade} onChange={(e) => setGrade(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ns-phone">هاتف الطالب</label>
            <input id="ns-phone" className="input w-full font-mono" dir="ltr" inputMode="tel" value={studentPhone} onChange={(e) => setStudentPhone(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ns-guardian">اسم ولي الأمر</label>
            <input id="ns-guardian" className="input w-full" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="ns-guardian-phone">هاتف ولي الأمر</label>
            <input id="ns-guardian-phone" className="input w-full font-mono" dir="ltr" inputMode="tel" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} required />
          </div>
        </div>

        <label className="label mt-3" htmlFor="ns-notes">ملاحظات</label>
        <input id="ns-notes" className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />

        {error && <div className="mt-3"><Banner tone="danger" onClose={() => setError('')}>{error}</Banner></div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (<><Spinner /> جارٍ التسجيل…</>) : 'تسجيل الطالب'}
          </button>
        </div>
      </form>
    </div>
  );
}
