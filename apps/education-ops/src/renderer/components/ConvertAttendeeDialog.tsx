import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney } from '../lib/format';
import { Banner } from './Banner';
import { Spinner } from './Spinner';

export function ConvertAttendeeDialog({
  attendee,
  onClose,
  onDone,
}: {
  attendee: any;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [packages, setPackages] = useState<any[]>([]);
  const [packageId, setPackageId] = useState('');
  const [amountPaid, setAmountPaid] = useState('0');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await apiRequest('GET', '/api/v1/education/packages');
      if (!alive) return;
      if (res.ok) {
        const list = Array.isArray(res.body?.data) ? res.body.data : [];
        setPackages(list.filter((p: any) => p && p.isActive !== false));
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body: Record<string, any> = {};
    if (packageId) {
      body.packageId = packageId;
      body.amountPaid = Number(amountPaid) || 0;
    }
    const res = await apiRequest(
      'POST',
      `/api/v1/education/demo-day/attendees/${attendee.id}/convert`,
      undefined,
      body
    );
    setBusy(false);
    if (res.ok) {
      const message = res.body?.message || 'تم تحويل العميل المحتمل إلى طالب بنجاح';
      const code = res.body?.data?.student?.code;
      onDone(code ? `${message} — كود ${code}` : message);
    } else {
      setError(res.error || 'تعذر تحويل الحاضر');
    }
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
          <div>
            <h3 className="text-sm font-bold">تحويل لطالب</h3>
            <p className="mt-0.5 text-[11px] text-muted">
              {attendee.studentName || '—'}
              {attendee.phone ? ` · ${attendee.phone}` : ''}
            </p>
          </div>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <label className="label" htmlFor="convert-package">الباقة</label>
        <select
          id="convert-package"
          className="input mb-3 w-full"
          value={packageId}
          onChange={(e) => setPackageId(e.target.value)}
          disabled={loading}
        >
          <option value="">{loading ? 'جارٍ تحميل الباقات…' : 'بدون اشتراك الآن'}</option>
          {packages.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.name} — {fmtMoney(p.price)}
            </option>
          ))}
        </select>

        {packageId && (
          <>
            <label className="label" htmlFor="convert-amount">المدفوع الآن</label>
            <input
              id="convert-amount"
              className="input w-full font-mono"
              dir="ltr"
              inputMode="decimal"
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
            />
          </>
        )}

        {error && <div className="mt-3"><Banner tone="danger" onClose={() => setError('')}>{error}</Banner></div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy || loading}>
            {busy ? (<><Spinner /> جارٍ التحويل…</>) : 'تأكيد التحويل'}
          </button>
        </div>
      </form>
    </div>
  );
}
