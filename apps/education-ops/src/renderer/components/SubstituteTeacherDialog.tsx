import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { Banner } from './Banner';
import { Spinner } from './Spinner';

export function SubstituteTeacherDialog({
  session,
  title,
  onClose,
  onDone,
}: {
  session: any;
  title: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [teachers, setTeachers] = useState<any[]>([]);
  const [teacherId, setTeacherId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currentTeacherId = session.teacher?.id || session.teacherId || '';
  const currentTeacherName = session.teacher?.name || '—';

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await apiRequest('GET', '/api/v1/education/teachers');
      if (!alive) return;
      if (res.ok) {
        const list = (Array.isArray(res.body?.data) ? res.body.data : []).filter(
          (t: any) => t && t.isActive !== false && t.id !== currentTeacherId
        );
        setTeachers(list);
        if (list[0]) setTeacherId(list[0].id);
      } else {
        setError(res.error || 'تعذر تحميل المدرسين');
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [currentTeacherId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!teacherId) {
      setError('اختر المدرس البديل');
      return;
    }
    setBusy(true);
    setError('');
    const res = await apiRequest('POST', `/api/v1/education/sessions/${session.id}/reassign-teacher`, undefined, {
      teacherId,
      sessionType: session.sessionType || 'PRIVATE',
    });
    setBusy(false);
    if (res.ok) onDone(res.body?.message || 'تم إسناد المدرس البديل');
    else setError(res.error || 'تعذر إسناد المدرس البديل');
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button
        type="button"
        aria-label="إغلاق"
        className="animate-overlay absolute inset-0 cursor-default bg-petrol/25"
        onClick={busy ? undefined : onClose}
      />
      <form onSubmit={(e) => void submit(e)} className="animate-modal relative w-full max-w-sm rounded-xl border border-line bg-surface p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="text-sm font-bold">إسناد مدرس بديل</h3>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <div className="mb-3 rounded-lg bg-petrol-tint px-3 py-2 text-[11px] text-petrol">
          <p className="truncate font-semibold">{title}</p>
          <p className="mt-0.5">المدرس الحالي: {currentTeacherName}</p>
        </div>

        <label className="label" htmlFor="sub-teacher">المدرس البديل</label>
        {loading ? (
          <p className="text-[11px] text-muted">جارٍ تحميل المدرسين…</p>
        ) : teachers.length === 0 ? (
          <Banner tone="warn">لا يوجد مدرس بديل متاح</Banner>
        ) : (
          <select id="sub-teacher" className="input w-full" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            {teachers.map((t: any) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        )}

        {error && <div className="mt-3"><Banner tone="danger" onClose={() => setError('')}>{error}</Banner></div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy || loading || !teacherId || teachers.length === 0}>
            {busy ? (<><Spinner /> جارٍ الإسناد…</>) : 'إسناد البديل'}
          </button>
        </div>
      </form>
    </div>
  );
}
