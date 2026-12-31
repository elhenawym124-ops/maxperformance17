import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { personName } from '../lib/format';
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

type StudentOption = {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  code?: string | null;
  phone?: string | null;
  customer?: { phone?: string | null } | null;
};

export function NewIssueDialog({
  onClose,
  onDone,
  defaultStudent,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
  defaultStudent?: StudentOption | null;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('COMPLAINT');
  const [severity, setSeverity] = useState('MEDIUM');
  const [studentName, setStudentName] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [student, setStudent] = useState<StudentOption | null>(defaultStudent || null);
  const [studentQuery, setStudentQuery] = useState('');
  const [studentResults, setStudentResults] = useState<StudentOption[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (student) return;
    let alive = true;
    const timer = setTimeout(async () => {
      setSearchingStudents(true);
      const res = await apiRequest('GET', '/api/v1/education/students', {
        search: studentQuery.trim() || undefined,
        page: 1,
        pageSize: 6,
        sortBy: 'createdAt',
        sortDir: 'desc',
      });
      if (!alive) return;
      setStudentResults(res.ok && Array.isArray(res.body?.data) ? res.body.data : []);
      setSearchingStudents(false);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [student, studentQuery]);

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
      studentId: student?.id || undefined,
      studentName: student
        ? personName(student.firstName, student.lastName) || undefined
        : studentName.trim() || undefined,
      phone: student
        ? student.phone || student.customer?.phone || undefined
        : phone.trim() || undefined,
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
      <form onSubmit={(e) => void submit(e)} className="animate-modal relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold">ملاحظة / شكوى جديدة</h3>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <label className="label" htmlFor="issue-title">العنوان</label>
        <input id="issue-title" className="input mb-3 w-full" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />

        <div className="mb-3">
          <span className="label">الطالب</span>
          {student ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line-subdued bg-subtle px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  {personName(student.firstName, student.lastName) || 'طالب'}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-muted" dir="ltr">
                  {student.code || student.phone || student.customer?.phone || '—'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost !px-2 !py-1"
                onClick={() => setStudent(null)}
                disabled={busy}
              >
                تغيير
              </button>
            </div>
          ) : (
            <>
              <input
                id="issue-student-search"
                className="input w-full"
                placeholder="ابحث بالاسم أو الكود أو الهاتف"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                autoComplete="off"
              />
              {studentResults.length > 0 && (
                <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-line bg-surface">
                  {studentResults.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="flex w-full items-center justify-between gap-2 border-b border-line-subdued px-3 py-2 text-start last:border-b-0 hover:bg-hover"
                      onClick={() => {
                        setStudent(s);
                        setStudentResults([]);
                        setStudentQuery('');
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold">
                          {personName(s.firstName, s.lastName)}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted" dir="ltr">
                          {s.code || '—'}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-muted" dir="ltr">
                        {s.phone || s.customer?.phone || ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {!searchingStudents && studentQuery.trim() && studentResults.length === 0 && (
                <p className="mt-1 text-[11px] text-muted">لا نتائج</p>
              )}
            </>
          )}
        </div>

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

        {!student && (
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
        )}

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
