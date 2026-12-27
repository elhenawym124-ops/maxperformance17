import { useRef, useState, type FormEvent } from 'react';
import type { Bootstrap, Register, Shift } from '../../shared/contract';
import { parseAmount } from '../../shared/money';
import { call, CashierError, messageOf } from '../lib/bridge';
import { UpdateButton } from './UpdateButton';
import { AmountField, Button, ErrorText } from './ui';

export function OpenShiftPage({ boot, register, onOpened, onChangeRegister, onLogout }: {
  boot: Bootstrap; register: Register; onOpened: (shift: Shift) => void; onChangeRegister: () => Promise<void>; onLogout: () => void;
}) {
  const [cash, setCash] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Kept across attempts, so asking again after a lost answer does not open a second shift.
  const clientShiftId = useRef(crypto.randomUUID());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const openingCash = parseAmount(cash);
    if (Number.isNaN(openingCash)) return setError('اكتب المبلغ اللي في الدرج');
    setBusy(true);
    setError('');
    try {
      onOpened(await call(window.cashier.openShift({ clientShiftId: clientShiftId.current, openingCash })));
    } catch (err) {
      const open = err instanceof CashierError && err.code === 'SHIFT_ALREADY_OPEN' && await call(window.cashier.currentShift()).catch(() => null);
      if (open) return onOpened(open);
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="m-auto w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
      <div>
        <h1 className="text-lg font-semibold">فتح وردية</h1>
        <p className="text-[13px] text-muted-foreground">{boot.company.name} · {register.name}</p>
      </div>
      <ErrorText>{error}</ErrorText>
      <AmountField label="الكاش الموجود في الدرج" autoFocus placeholder="0.00" className="h-14! text-center text-2xl!"
        value={cash} onChange={(event) => setCash(event.target.value)} />
      <Button type="submit" className="w-full" disabled={busy}>فتح الوردية</Button>
      <UpdateButton />
      <div className="flex justify-between text-[13px] text-muted-foreground">
        <button type="button" className="hover:text-foreground" onClick={() => void onChangeRegister()}>تغيير الكاشير</button>
        <button type="button" className="hover:text-foreground" onClick={onLogout}>خروج</button>
      </div>
    </form>
  );
}
