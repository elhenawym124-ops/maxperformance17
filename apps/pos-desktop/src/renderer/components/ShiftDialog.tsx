import { useRef, useState, type FormEvent } from 'react';
import type { Shift } from '../../shared/contract';
import { money, parseAmount } from '../../shared/money';
import { differenceLabel } from '../../shared/receipt';
import { call, messageOf } from '../lib/bridge';
import { AmountField, Button, Dialog, ErrorText, Field } from './ui';

export function ShiftDialog({ shift, company, canPrint, warnings, onCashMoved, onClosed, onClose }: {
  shift: Shift; company: string; canPrint: boolean; warnings: string[]; onCashMoved: () => void; onClosed: () => void; onClose: () => void;
}) {
  const [closed, setClosed] = useState<Shift | null>(null);
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [type, setType] = useState<'IN' | 'OUT'>('OUT');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  // One id per movement, renewed only once it is saved.
  const movementId = useRef(crypto.randomUUID());

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await work();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const move = (event: FormEvent) => {
    event.preventDefault();
    const value = parseAmount(amount);
    if (!(value > 0)) return setError('اكتب المبلغ');
    void run(async () => {
      await call(window.cashier.moveCash(shift.id, { clientMovementId: movementId.current, type, amount: value, reason }));
      movementId.current = crypto.randomUUID();
      setAmount('');
      setReason('');
      setDone('اتسجلت');
      onCashMoved();
    });
  };

  const close = (event: FormEvent) => {
    event.preventDefault();
    const value = parseAmount(counted);
    if (Number.isNaN(value)) return setError('عد الكاش واكتب المبلغ');
    void run(async () => {
      const result = await call(window.cashier.closeShift(shift.id, { countedCash: value, notes }));
      setClosed(result);
      if (canPrint) await call(window.cashier.printShift(result, company));
    });
  };

  if (closed) {
    const difference = closed.difference ?? 0;
    return (
      <Dialog title="الوردية اتقفلت">
        <div className="space-y-3 text-sm">
          <ErrorText>{error}</ErrorText>
          <div className="flex justify-between"><span>المبيعات ({closed.totals?.salesCount ?? 0})</span><span className="font-mono">{money(closed.totals?.salesTotal ?? 0)}</span></div>
          <div className="flex justify-between"><span>المفروض في الدرج</span><span className="font-mono">{money(closed.expectedCash ?? 0)}</span></div>
          <div className="flex justify-between"><span>المعدود</span><span className="font-mono">{money(closed.countedCash ?? 0)}</span></div>
          <div className="flex items-baseline justify-between border-t pt-3"><span className="font-semibold">{differenceLabel(difference)}</span>
            <span data-testid="difference" className={`font-mono text-2xl font-medium ${difference < 0 ? 'text-destructive' : ''}`}>{money(Math.abs(difference))}</span></div>
          <div className="flex gap-2 pt-2">
            <Button className="flex-1" autoFocus onClick={onClosed}>تمام</Button>
            <Button variant="outline" disabled={busy || !canPrint} onClick={() => void run(async () => void await call(window.cashier.printShift(closed, company)))}>طباعة</Button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={`وردية ${shift.cashierName}`} onClose={busy ? undefined : onClose}>
      <div className="space-y-5">
        <ErrorText>{error}</ErrorText>
        {done && <p role="status" className="text-[13px] text-success">{done}</p>}
        <form onSubmit={move} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {([['OUT', 'كاش خارج'], ['IN', 'كاش داخل']] as const).map(([value, label]) => (
              <Button key={value} variant={type === value ? 'primary' : 'outline'} aria-pressed={type === value} onClick={() => setType(value)}>{label}</Button>
            ))}
          </div>
          <div className="grid grid-cols-[120px_1fr] gap-2">
            <AmountField label="المبلغ" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <Field label="السبب" required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>
          <Button type="submit" variant="outline" className="w-full" disabled={busy}>تسجيل الحركة</Button>
        </form>
        <form onSubmit={close} className="space-y-3 border-t pt-5">
          {warnings.map((warning) => <ErrorText key={warning}>{warning}</ErrorText>)}
          <AmountField label="الكاش المعدود في الدرج" className="h-14! text-center text-2xl!" value={counted} onChange={(event) => setCounted(event.target.value)} />
          <Field label="ملاحظات" maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
          <Button type="submit" className="w-full" disabled={busy}>قفل الوردية</Button>
        </form>
      </div>
    </Dialog>
  );
}
