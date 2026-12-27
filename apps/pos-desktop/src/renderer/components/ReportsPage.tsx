import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Printer } from 'lucide-react';
import type { Register, Report, Shift } from '../../shared/contract';
import { money } from '../../shared/money';
import { differenceLabel, METHOD_LABEL } from '../../shared/receipt';
import { call, messageOf } from '../lib/bridge';
import { fromInputs, lastDay, PRESETS, toInput, type Period } from '../lib/period';
import { Button, ErrorText, inputClass, useInertPage } from './ui';

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const methodName = (method: string) => (METHOD_LABEL as Record<string, string>)[method] ?? method;

type Cell = string | number | { text: ReactNode; className?: string };
/** Numbers line up in their columns; everything else reads as text. */
function Table({ title, head, rows, empty = 'مفيش' }: { title: string; head: string[]; rows: { key: string; cells: Cell[] }[]; empty?: string }) {
  return (
    <section aria-label={title} className="border-b p-5">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {!rows.length ? <p className="text-[13px] text-muted-foreground">{empty}</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-[13px] text-muted-foreground">{head.map((label) => <th key={label} className="pb-2 text-start font-normal">{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t">
                {row.cells.map((cell, index) => {
                  const { text, className = '' } = typeof cell === 'object' ? cell : { text: typeof cell === 'number' ? money(cell) : cell, className: typeof cell === 'number' ? 'font-mono' : '' };
                  return <td key={head[index]} className={`py-2 pe-3 align-top ${className}`}>{text}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
const count = (value: number): Cell => ({ text: value, className: 'font-mono' });

export function ReportsPage({ company, registers, canPrint, onClose }: { company: string; registers: Register[]; canPrint: boolean; onClose: () => void }) {
  const [period, setPeriod] = useState<Period>(() => PRESETS[0].period(new Date()));
  const [first, setFirst] = useState(() => toInput(period.from));
  const [last, setLast] = useState(() => toInput(lastDay(period)));
  const [registerId, setRegisterId] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  useInertPage(onClose);

  useEffect(() => {
    let current = true;
    setError('');
    call(window.cashier.report({ from: period.from.toISOString(), to: period.to.toISOString(), registerId: registerId || undefined })).then(
      (next) => current && setReport(next),
      (err) => {
        if (!current) return;
        setReport(null);
        setError(messageOf(err));
      },
    );
    // A slow answer for an earlier choice must not replace the later one.
    return () => {
      current = false;
    };
  }, [period, registerId]);

  const choose = (next: Period) => {
    setPeriod(next);
    setFirst(toInput(next.from));
    setLast(toInput(lastDay(next)));
  };
  const type = (from: string, to: string) => {
    setFirst(from);
    setLast(to);
    const next = fromInputs(from, to);
    if (next) setPeriod(next);
  };
  const print = (shift: Shift) => call(window.cashier.printShift(shift, company)).catch((err) => setError(messageOf(err)));

  const totals = report?.totals;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="التقارير" className="fixed inset-0 z-50 flex flex-col bg-card">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <Button variant="ghost" className="px-2.5" aria-label="رجوع" autoFocus onClick={onClose}><ArrowRight className="size-4" /></Button>
        <h1 className="me-2 font-semibold">التقارير</h1>
        {PRESETS.map(({ label, period: preset }) => {
          const target = preset(new Date());
          const on = target.from.getTime() === period.from.getTime() && target.to.getTime() === period.to.getTime();
          return <Button key={label} variant={on ? 'primary' : 'outline'} aria-pressed={on} className="px-3 text-[13px]" onClick={() => choose(target)}>{label}</Button>;
        })}
        <input type="date" aria-label="من يوم" className={`${inputClass} w-36! font-mono`} value={first} onChange={(event) => type(event.target.value, last)} />
        <input type="date" aria-label="إلى يوم" className={`${inputClass} w-36! font-mono`} value={last} onChange={(event) => type(first, event.target.value)} />
        <select aria-label="الكاشير" className={`${inputClass} w-40!`} value={registerId} onChange={(event) => setRegisterId(event.target.value)}>
          <option value="">كل الأجهزة</option>
          {registers.map((register) => <option key={register.id} value={register.id}>{register.name}</option>)}
        </select>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && <div className="p-5"><ErrorText>{error}</ErrorText></div>}
        {!report && !error && <p className="p-10 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>}
        {report && totals && (
          <>
            <dl className="grid grid-cols-4 border-b">
              {([['صافي المبيعات', totals.net], ['المبيعات', totals.total], ['المرتجع', totals.returned], ['متوسط الفاتورة', totals.salesCount ? totals.total / totals.salesCount : 0]] as const).map(([label, value]) => (
                <div key={label} className="border-e p-5 last:border-e-0"><dt className="text-[13px] text-muted-foreground">{label}</dt>
                  <dd data-testid={label} className="mt-1 font-mono text-2xl font-medium" dir="ltr">{money(value)}</dd></div>
              ))}
            </dl>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 border-b px-5 py-3 text-[13px]">
              {([['الفواتير', String(totals.salesCount)], ['المرتجعات', String(totals.returnsCount)], ['الخصومات', money(totals.discount)], ['الخدمة', money(totals.serviceCharge)], ['الضريبة', money(totals.tax)]]).map(([label, value]) => (
                <div key={label} className="flex gap-2"><dt className="text-muted-foreground">{label}</dt><dd className="font-mono">{value}</dd></div>
              ))}
            </dl>
            <div className="grid grid-cols-2">
              <div className="border-e">
                <Table title="الكاشيرات" head={['الاسم', 'فواتير', 'مبيعات', 'خصومات', 'مرتجع']}
                  rows={report.cashiers.map((row) => ({ key: row.id ?? '-', cells: [row.name, count(row.count), row.total, row.discount, row.returned] }))} />
                <Table title="طرق الدفع" head={['الطريقة', 'مبيعات', 'مرتجع', 'الصافي']}
                  rows={report.methods.map((row) => ({ key: row.method, cells: [methodName(row.method), row.sold, row.returned, row.sold - row.returned] }))} />
                <Table title="الأوقات" head={['الوقت', 'فواتير', 'مبيعات']}
                  rows={report.times.map((row) => ({ key: row.label, cells: [{ text: row.label, className: 'font-mono' }, count(row.count), row.total] }))} />
              </div>
              <Table title="الأصناف الأكثر مبيعًا" head={['الصنف', 'الكمية', 'رجع', 'قبل الخصم والضريبة']}
                rows={report.products.map((row) => ({ key: row.id ?? row.name, cells: [row.name, count(row.quantity), count(row.returned), row.total] }))} />
            </div>
            <Table title="الورديات" head={['الجهاز', 'الكاشير', 'من', 'إلى', 'مبيعات', 'المفروض', 'المعدود', 'الفرق', '']}
              rows={report.shifts.map((shift) => ({
                key: shift.id,
                cells: shift.status === 'OPEN' ? [shift.register, shift.cashierName, { text: time(shift.openedAt), className: 'font-mono' }, 'مفتوحة', '', '', '', '', ''] : [
                  shift.register, shift.cashierName, { text: time(shift.openedAt), className: 'font-mono' }, { text: time(shift.closedAt), className: 'font-mono' },
                  shift.totals?.salesTotal ?? 0, shift.expectedCash ?? 0, shift.countedCash ?? 0,
                  { text: shift.difference ? <>{differenceLabel(shift.difference)} <span className="font-mono">{money(Math.abs(shift.difference))}</span></> : '—', className: (shift.difference ?? 0) < 0 ? 'text-destructive' : '' },
                  { text: <Button variant="ghost" className="h-8! px-2" aria-label={`طباعة وردية ${shift.cashierName}`} disabled={!canPrint} onClick={() => void print(shift)}><Printer className="size-4" /></Button> },
                ],
              }))} />
            {report.voids.length > 0 && (
              <Table title="أصناف اتلغت بعد المطبخ" head={['الصنف', 'الكمية', 'القيمة', 'السبب', 'بواسطة', 'الوقت']}
                rows={report.voids.map((row) => ({ key: row.id, cells: [row.name, count(row.quantity), row.amount, row.reason, row.userName ?? '', { text: time(row.createdAt), className: 'font-mono' }] }))} />
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
