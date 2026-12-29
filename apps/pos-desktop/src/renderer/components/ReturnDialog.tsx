import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PaymentMethod, RecentSale, ReturnSlip, SaleDetail } from '../../shared/contract';
import { money, refundFor } from '../../shared/money';
import { METHOD_LABEL } from '../../shared/receipt';
import { call, messageOf } from '../lib/bridge';
import { Stepper } from './CafeDialogs';
import { Button, Dialog, ErrorText, Field, inputClass, Toggle } from './ui';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

export interface Returned {
  amount: number;
  method: PaymentMethod;
  exchange: boolean;
  slip: ReturnSlip;
}

/** Goods back against their receipt: money returned, or put towards something else. */
export function ReturnDialog({ initial, company, cashier, canExchange, onDone, onClose }: {
  /** A receipt that was just scanned. */
  initial?: string; company: string; cashier: string; canExchange: boolean; onDone: (returned: Returned) => void; onClose: () => void;
}) {
  const [text, setText] = useState(initial ?? '');
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The same on every try, so a lost answer cannot pay the customer twice.
  const clientReturnId = useRef(crypto.randomUUID());

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const find = (receiptNumber: string) => run(async () => {
    const found = await call(window.cashier.findSale(receiptNumber));
    const main = found.payments.reduce((best, row) => (row.amount > best.amount ? row : best), { method: 'CASH' as PaymentMethod, amount: 0 });
    setSale(found);
    setPicked({});
    setMethod(main.method in METHOD_LABEL ? main.method : 'CASH');
  });
  useEffect(() => {
    if (initial) void find(initial);
    call(window.cashier.recentSales()).then(setRecent, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!sale) {
    return (
      <Dialog title="مرتجع" wide onClose={onClose}>
        <form className="mb-4 flex items-end gap-2" onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void find(text);
        }}>
          <div className="flex-1"><Field label="رقم الفاتورة" data-scan="fill" dir="ltr" autoFocus required className="font-mono uppercase" value={text} onChange={(event) => setText(event.target.value)} /></div>
          <Button type="submit" disabled={busy}>بحث</Button>
        </form>
        <ErrorText>{error}</ErrorText>
        <ul aria-label="آخر الفواتير" className="mt-2">
          {recent.map((row) => (
            <li key={row.receiptNumber + row.soldAt} className="border-b">
              <button type="button" disabled={busy} className="flex w-full items-center gap-3 py-2 text-start text-sm hover:bg-muted" onClick={() => void find(row.receiptNumber)}>
                <span className="w-32 shrink-0 font-mono text-xs text-muted-foreground">{when(row.soldAt)}</span>
                <span className="min-w-0 flex-1 truncate">{row.items}</span>
                {row.orderNo && <span className="font-mono text-xs" dir="ltr">{row.orderNo}</span>}
                <span className="font-mono">{money(row.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }

  const chosen = sale.items.filter((item) => picked[item.id]);
  const amount = refundFor(sale, picked);
  const nothingLeft = sale.items.every((item) => item.returned >= item.qty);
  const finish = (exchange: boolean) => run(async () => {
    // Goods for goods is cash out and cash in: whatever is left over is settled at the drawer.
    const paidBy = exchange ? 'CASH' : method;
    const result = await call(window.cashier.createReturn({
      clientReturnId: clientReturnId.current, saleId: sale.id, method: paidBy, reason: exchange ? `استبدال ${reason}`.trim() : reason,
      items: chosen.map((item) => ({ orderItemId: item.id, quantity: picked[item.id], restock })),
    }));
    onDone({
      amount: result.amount, method: paidBy, exchange,
      slip: {
        company, cashier, receiptNumber: sale.receiptNumber, at: new Date().toISOString(), amount: result.amount, method: paidBy, reason, exchange,
        lines: chosen.map((item) => ({ name: item.name, qty: picked[item.id], price: item.price })),
      },
    });
  });

  return (
    <Dialog title={`مرتجع ${sale.receiptNumber}`} wide onClose={busy ? undefined : onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex justify-between text-muted-foreground"><span className="font-mono">{when(sale.soldAt)}</span>
          <span>{sale.payments.map((row) => METHOD_LABEL[row.method] ?? row.method).join('، ')} <span className="font-mono">{money(sale.total)}</span></span></div>
        <ErrorText>{error || (nothingLeft && 'الفاتورة دي رجعت كلها')}</ErrorText>
        <ul>
          {sale.items.map((item) => {
            const left = item.qty - item.returned;
            return (
              <li key={item.id} className="flex items-center gap-3 border-b py-2">
                <span className="min-w-0 flex-1">{item.name}
                  {item.returned > 0 && <span className="block text-[13px] text-persimmon-ink">رجع منها <span className="font-mono">{item.returned}</span></span>}</span>
                <span className="font-mono text-muted-foreground">{money(item.price)}</span>
                <Stepper label={item.name} value={picked[item.id] ?? 0} max={left} onChange={(value) => setPicked({ ...picked, [item.id]: value })} />
              </li>
            );
          })}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <Field label="السبب" maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
          <label className="block"><span className="mb-1 block text-[13px] font-medium">رد المبلغ</span>
            <select className={inputClass} value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
              {Object.entries(METHOD_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
        </div>
        <Toggle label="يرجع للمخزون" checked={restock} onChange={setRestock} />
        <div className="flex items-baseline justify-between"><span className="font-semibold">المبلغ</span>
          <span data-testid="refund" className="font-mono text-2xl font-medium">{money(amount)}</span></div>
        <div className="flex gap-2">
          <Button className="h-12 flex-1" disabled={busy || !chosen.length} onClick={() => void finish(false)}>رد المبلغ</Button>
          {canExchange && <Button variant="outline" className="h-12 flex-1" disabled={busy || !chosen.length} onClick={() => void finish(true)}>استبدال</Button>}
        </div>
      </div>
    </Dialog>
  );
}
