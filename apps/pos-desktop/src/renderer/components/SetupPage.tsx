import { useEffect, useState, type FormEvent } from 'react';
import type { Bootstrap, Company, Mode } from '../../shared/contract';
import { call, messageOf } from '../lib/bridge';
import { Button, ErrorText, Field, inputClass } from './ui';

const MODE_LABEL: Record<Mode, string> = { RETAIL: 'محل', CAFE: 'مطعم وكافيه' };

/** Which register this machine is. Asked once per machine. */
export function SetupPage({ boot, onChanged, onLogout }: { boot: Bootstrap; onChanged: () => Promise<void>; onLogout: () => void }) {
  const { registers, modes } = boot;
  const [mode, setMode] = useState<Mode>(modes[0]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call(window.cashier.companies()).then(setCompanies, () => {});
  }, []);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const choose = (registerId: string) => call(window.cashier.saveDevice({ registerId }));
  const create = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => choose((await call(window.cashier.createRegister({ name, code, mode }))).id));
  };

  return (
    <div className="m-auto w-full max-w-md rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-5 py-3">
        <h1 className="font-semibold">الجهاز ده أنهي كاشير؟</h1>
        <Button variant="ghost" className="h-8 px-2 text-[13px]" onClick={onLogout}>خروج</Button>
      </div>
      <div className="space-y-4 p-5">
        <ErrorText>{error}</ErrorText>
        {companies.length > 1 && (
          <label className="block">
            <span className="mb-1 block text-[13px] font-medium">الشركة</span>
            <select className={inputClass} disabled={busy} value={boot.company.id}
              onChange={(event) => void run(() => call(window.cashier.switchCompany(event.target.value)))}>
              {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
          </label>
        )}
        {registers.map((register) => (
          <Button key={register.id} variant="outline" className="w-full justify-between!" disabled={busy}
            onClick={() => void run(() => choose(register.id))}>
            <span>{register.name}{modes.length > 1 && <span className="text-[13px] text-muted-foreground"> · {MODE_LABEL[register.mode]}</span>}</span>
            <span className="font-mono text-muted-foreground">{register.code}</span>
          </Button>
        ))}
        {!registers.length && !boot.canManage && <p className="text-sm text-muted-foreground">مفيش كاشير متسجل. المدير يضيفه من هنا بحسابه.</p>}
        {boot.canManage && (
          <form onSubmit={create} className={`space-y-3 ${registers.length ? 'border-t pt-4' : ''}`}>
            <Field label="كاشير جديد" placeholder="كاشير 1" required value={name} onChange={(event) => setName(event.target.value)} />
            <Field label="كود الفواتير" placeholder="K1" dir="ltr" required maxLength={8} pattern="[A-Za-z0-9]+"
              className="font-mono uppercase" value={code} onChange={(event) => setCode(event.target.value)} />
            {modes.length > 1 && (
              <div role="group" aria-label="الوضع" className="grid grid-cols-2 gap-2">
                {modes.map((value) => (
                  <Button key={value} variant={mode === value ? 'primary' : 'outline'} aria-pressed={mode === value} onClick={() => setMode(value)}>{MODE_LABEL[value]}</Button>
                ))}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={busy}>إضافة</Button>
          </form>
        )}
      </div>
    </div>
  );
}
