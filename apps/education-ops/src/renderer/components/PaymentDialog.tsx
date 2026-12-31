import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney } from '../lib/format';
import { PAYMENT_METHODS } from '../lib/labels';
import { Spinner } from './Spinner';

export interface PaymentTarget {
  enrollmentId?: string;
  groupMemberId?: string;
}

export function PaymentDialog({
  title,
  subtitle,
  remaining,
  target,
  onClose,
  onDone,
}: {
  title: string;
  subtitle?: string;
  remaining: number;
  target: PaymentTarget;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [amount, setAmount] = useState(String(remaining));
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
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
    if (value > remaining + 0.009) {
      setError(`المبلغ أكبر من المتبقي (${fmtMoney(remaining)})`);
      return;
    }
    setBusy(true);
    setError('');
    const res = await apiRequest('POST', '/api/v1/education/finance/payments', undefined, {
      ...target,
      amount: value,
      method,
      reference: reference.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) {
      onDone(`تم تسجيل دفعة ${fmtMoney(value)}`);
    } else {
      setError(res.error || 'تعذر تسجيل الدفعة');
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <button type="button" aria-label="إغلاق" className="animate-overlay absolute inset-0 cursor-default bg-petrol/25" onClick={busy ? undefined : onClose} />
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
          <span className="font-semibold text-petrol">{fmtMoney(remaining)}</span>
        </div>

        <label className="label" htmlFor="pay-amount">المبلغ</label>
        <input
          id="pay-amount"
          className="input mb-3 w-full font-mono"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          required
        />

        <label className="label" htmlFor="pay-method">طريقة الدفع</label>
        <select id="pay-method" className="input mb-3 w-full" value={method} onChange={(e) => setMethod(e.target.value)}>
          {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>

        <label className="label" htmlFor="pay-ref">المرجع</label>
        <input id="pay-ref" className="input mb-3 w-full" value={reference} onChange={(e) => setReference(e.target.value)} />

        <label className="label" htmlFor="pay-notes">ملاحظات</label>
        <input id="pay-notes" className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />

        {error && <p className="mt-3 rounded-lg border border-danger/20 bg-danger/10 px-3 py-2 text-[11px] text-danger">{error}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (<><Spinner /> جارٍ التحصيل…</>) : 'تسجيل الدفع'}
          </button>
        </div>
      </form>
    </div>
  );
}
