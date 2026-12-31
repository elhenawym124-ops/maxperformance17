import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { Banner } from './Banner';
import { Spinner } from './Spinner';

const CATEGORIES = [
  { value: 'COMPLAINT', label: 'شكوى' },
  { value: 'NOTE', label: 'ملاحظة' },
  { value: 'MAINTENANCE', label: 'صيانة' },
  { value: 'OTHER', label: 'أخرى' },
];
const SEVERITIES = [
  { value: 'HIGH', label: 'عالية' },
  { value: 'MEDIUM', label: 'متوسطة' },
  { value: 'LOW', label: 'منخفضة' },
];

export function NewIssueDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('COMPLAINT');
  const [severity, setSeverity] = useState('MEDIUM');
  const [studentName, setStudentName] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('العنوان مطلوب');
      return;
    }
    setBusy(true);
    setError('');
    const res = await apiRequest('POST', '/api/v1/education/groups/ops-issues', undefined, {
      title: title.trim(),
      category,
      severity,
      studentName: studentName.trim() || undefined,
      phone: phone.trim() || undefined,
      description: description.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) onDone(res.body?.message || 'تم تسجيل الملاحظة');
    else setError(res.error || 'تعذر تسجيل الملاحظة');
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button
        type="button"
        aria-label="إغلاق"
        className="animate-overlay absolute inset-0 cursor-default bg-petrol/25"
        onClick={busy ? undefined : onClose}
      />
      <form onSubmit={(e) => void submit(e)} className="animate-modal relative w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold">ملاحظة / شكوى جديدة</h3>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <label className="label" htmlFor="issue-title">العنوان</label>
        <input id="issue-title" className="input mb-3 w-full" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />

        <div className="mb-3 grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="issue-category">النوع</label>
            <select id="issue-category" className="input w-full" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="issue-severity">الأهمية</label>
            <select id="issue-severity" className="input w-full" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              {SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="issue-student">اسم الطالب</label>
            <input id="issue-student" className="input w-full" value={studentName} onChange={(e) => setStudentName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="issue-phone">الهاتف</label>
            <input id="issue-phone" className="input w-full font-mono" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        <label className="label" htmlFor="issue-description">التفاصيل</label>
        <textarea
          id="issue-description"
          className="input min-h-[72px] w-full resize-y"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        {error && <div className="mt-3"><Banner tone="danger" onClose={() => setError('')}>{error}</Banner></div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (<><Spinner /> جارٍ الحفظ…</>) : 'حفظ الملاحظة'}
          </button>
        </div>
      </form>
    </div>
  );
}
