import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney } from '../lib/format';
import { Banner } from './Banner';
import { Spinner } from './Spinner';

export interface PromiseTarget {
  enrollmentId?: string;
  groupMemberId?: string;
}

export function PromiseDialog({
  title,
  subtitle,
  defaultAmount,
  defaultDate,
  target,
  onClose,
  onDone,
}: {
  title: string;
  subtitle?: string;
  defaultAmount: number;
  defaultDate: string;
  target: PromiseTarget;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [amount, setAmount] = useState(String(defaultAmount));
  const [promisedDate, setPromisedDate] = useState(defaultDate);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('أدخل مبلغًا صحيحًا');
      return;
    }
    if (!promisedDate) {
      setError('اختر تاريخ الوعد');
      return;
    }
    setBusy(true);
    setError('');
    const res = await apiRequest('POST', '/api/v1/education/finance/promises', undefined, {
      ...target,
      amount: value,
      promisedDate,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) onDone(res.body?.message || 'تم تسجيل وعد السداد');
    else setError(res.error || 'تعذر تسجيل وعد السداد');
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
            <h3 className="text-sm font-bold">{title}</h3>
            {subtitle && <p className="mt-0.5 text-[11px] text-muted">{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} disabled={busy} aria-label="إغلاق">
            <X size={15} />
          </button>
        </div>

        <div className="mb-3 flex items-center justify-between rounded-lg bg-petrol-tint px-3 py-2 text-xs">
          <span className="text-petrol">المتبقي</span>
          <span className="font-semibold text-petrol">{fmtMoney(defaultAmount)}</span>
        </div>

        <label className="label" htmlFor="promise-amount">المبلغ الموعود به</label>
        <input
          id="promise-amount"
          className="input mb-3 w-full font-mono"
          dir="ltr"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          required
        />

        <label className="label" htmlFor="promise-date">تاريخ الوعد</label>
        <input
          id="promise-date"
          type="date"
          className="input mb-3 w-full font-mono"
          dir="ltr"
          value={promisedDate}
          onChange={(e) => setPromisedDate(e.target.value)}
          required
        />

        <label className="label" htmlFor="promise-notes">ملاحظات</label>
        <input id="promise-notes" className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />

        {error && <div className="mt-3"><Banner tone="danger" onClose={() => setError('')}>{error}</Banner></div>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (<><Spinner /> جارٍ الحفظ…</>) : 'حفظ الوعد'}
          </button>
        </div>
      </form>
    </div>
  );
}
