import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SessionUser } from '../../shared/types';
import { apiRequest, hasPerm } from '../api';
import { fmtMoney, fmtTime } from '../lib/format';
import { toast } from '../lib/toast';
import { Banner } from './Banner';
import { Money } from './Money';
import { Spinner } from './Spinner';
import { StatusChip } from './StatusChip';

export function CashierShiftCard({ user, onChanged }: { user: SessionUser; onChanged?: () => void }) {
  const [shift, setShift] = useState<any>(null);
  const [live, setLive] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'open' | 'close' | null>(null);
  const [opening, setOpening] = useState('0');
  const [closing, setClosing] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const canUse =
    hasPerm(user, 'education.financials.collect') || hasPerm(user, 'education.financials.manage');

  const load = useCallback(async () => {
    const res = await apiRequest('GET', '/api/v1/education/finance/shifts/current');
    if (res.ok) {
      setShift(res.body?.data?.shift || null);
      setLive(res.body?.data?.live || null);
      setError('');
    } else {
      setError(res.error || 'تعذر تحميل وردية الكاشير');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openShift = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(opening);
    if (!Number.isFinite(amount) || amount < 0) {
      setDialogError('رصيد الافتتاح غير صالح');
      return;
    }
    setBusy(true);
    setDialogError('');
    const res = await apiRequest('POST', '/api/v1/education/finance/shifts/open', undefined, {
      openingBalance: amount,
    });
    setBusy(false);
    if (res.ok) {
      setDialog(null);
      setOpening('0');
      toast('تم فتح الوردية');
      void load();
      onChanged?.();
    } else {
      setDialogError(res.error || 'تعذر فتح الوردية');
    }
  };

  const closeShift = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(closing);
    if (!Number.isFinite(amount) || amount < 0) {
      setDialogError('رصيد الإغلاق غير صالح');
      return;
    }
    if (!shift?.id) return;
    setBusy(true);
    setDialogError('');
    const res = await apiRequest('POST', `/api/v1/education/finance/shifts/${shift.id}/close`, undefined, {
      closingBalance: amount,
      notes: notes.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) {
      const diff = Number(res.body?.data?.difference ?? 0);
      const expected = Number(res.body?.data?.expectedCash ?? 0);
      toast(
        diff === 0
          ? 'تم إغلاق الوردية — لا يوجد فرق'
          : `تم إغلاق الوردية — المتوقع ${fmtMoney(expected)} والفرق ${fmtMoney(diff)}`,
        diff === 0 ? 'success' : 'danger'
      );
      setDialog(null);
      setClosing('');
      setNotes('');
      void load();
      onChanged?.();
    } else {
      setDialogError(res.error || 'تعذر إغلاق الوردية');
    }
  };

  if (loading) return null;

  const expected = Number(live?.expected ?? shift?.openingBalance ?? 0);

  return (
    <section className="mb-4 rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[13px] font-bold">وردية الكاشير</h2>
          {shift ? <StatusChip label="مفتوحة" tone="success" /> : <StatusChip label="غير مفتوحة" tone="neutral" />}
        </div>
        {shift && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
            <span>{shift.cashierName || '—'}</span>
            <span>
              منذ <span className="font-mono tabular-nums text-ink" dir="ltr">{fmtTime(shift.openedAt)}</span>
            </span>
            <span>افتتاحي <Money value={shift.openingBalance} /></span>
            <span>محصّل <Money value={live?.collected ?? 0} /></span>
            <span>المتوقع <Money value={expected} /></span>
          </div>
        )}
        {canUse &&
          (shift ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setClosing(String(expected));
                setNotes('');
                setDialogError('');
                setDialog('close');
              }}
            >
              إغلاق الوردية
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setOpening('0');
                setDialogError('');
                setDialog('open');
              }}
            >
              فتح وردية
            </button>
          ))}
      </div>

      {error && (
        <div className="border-t border-line-subdued px-4 py-2 text-[11px] text-danger">{error}</div>
      )}

      {dialog && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <button
            type="button"
            aria-label="إغلاق"
            className="animate-overlay absolute inset-0 cursor-default bg-petrol/25"
            onClick={busy ? undefined : () => setDialog(null)}
          />
          <form
            onSubmit={(e) => void (dialog === 'open' ? openShift(e) : closeShift(e))}
            className="animate-modal relative w-full max-w-sm rounded-xl border border-line bg-surface p-5 shadow-2xl"
          >
            <h3 className="mb-3 text-sm font-bold">{dialog === 'open' ? 'فتح وردية' : 'إغلاق الوردية'}</h3>

            {dialog === 'open' ? (
              <>
                <label className="label" htmlFor="shift-opening">رصيد الافتتاح</label>
                <input
                  id="shift-opening"
                  className="input w-full font-mono"
                  dir="ltr"
                  inputMode="decimal"
                  value={opening}
                  onChange={(e) => setOpening(e.target.value)}
                  autoFocus
                />
              </>
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between rounded-lg bg-petrol-tint px-3 py-2 text-xs">
                  <span className="text-petrol">المتوقع</span>
                  <span className="font-semibold text-petrol">{fmtMoney(expected)}</span>
                </div>
                <label className="label" htmlFor="shift-closing">رصيد الإغلاق (المعدود)</label>
                <input
                  id="shift-closing"
                  className="input mb-3 w-full font-mono"
                  dir="ltr"
                  inputMode="decimal"
                  value={closing}
                  onChange={(e) => setClosing(e.target.value)}
                  autoFocus
                />
                <label className="label" htmlFor="shift-notes">ملاحظات</label>
                <input id="shift-notes" className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </>
            )}

            {dialogError && (
              <div className="mt-3"><Banner tone="danger" onClose={() => setDialogError('')}>{dialogError}</Banner></div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setDialog(null)} disabled={busy}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? <Spinner /> : dialog === 'open' ? 'فتح الوردية' : 'تأكيد الإغلاق'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
