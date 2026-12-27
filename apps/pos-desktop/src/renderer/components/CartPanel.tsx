import { Minus, Pause, Plus, Trash2 } from 'lucide-react';
import type { PosSettings, Receipt } from '../../shared/contract';
import { money, type Totals } from '../../shared/money';
import type { HeldCart, PricedLine } from '../lib/cart';
import { SoldStrip, TotalsBlock } from './SoldStrip';
import { Button, ErrorText } from './ui';

const iconButton = 'flex size-8 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40';

export function CartPanel(props: {
  lines: PricedLine[]; totals: Totals; settings: PosSettings; held: HeldCart[]; notice: string; lastReceipt: Receipt | null; credit: number; onCreditBack: () => void;
  onQty: (key: string, qty: number) => void; onClear: () => void; onHold: () => void; onResume: (id: string) => void;
  onDiscount: () => void; onPay: () => void; onReprint: () => void;
}) {
  const { lines, held, lastReceipt } = props;
  const empty = !lines.length;
  return (
    <aside aria-label="الفاتورة" className="flex w-[400px] shrink-0 flex-col border-s bg-card">
      {held.length > 0 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b px-3 py-2">
          {held.map((cart) => (
            <button key={cart.id} type="button" onClick={() => props.onResume(cart.id)}
              className="h-8 shrink-0 rounded-md bg-persimmon-tint px-3 text-[13px] text-persimmon-ink">
              معلقة <span className="font-mono">{new Date(cart.heldAt).toLocaleTimeString('en-GB', { timeStyle: 'short' })}</span>
            </button>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {props.notice && <div className="p-3"><ErrorText>{props.notice}</ErrorText></div>}
        {props.credit > 0 && (
          <div className="flex items-center justify-between border-b bg-persimmon-tint px-4 py-3 text-sm text-persimmon-ink">
            <span>رصيد استبدال <span data-testid="credit" className="font-mono font-medium">{money(props.credit)}</span></span>
            <Button variant="outline" className="text-foreground" onClick={props.onCreditBack}>رد كاش</Button>
          </div>
        )}
        {empty && lastReceipt && <SoldStrip receipt={lastReceipt} onReprint={props.onReprint} />}
        {empty && !lastReceipt && <p className="p-10 text-center text-sm text-muted-foreground">الفاتورة فاضية</p>}
        <ul>
          {lines.map((line) => {
            const short = line.stock !== null && line.qty > line.stock;
            return (
              <li key={line.key} className="border-b px-4 py-3">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words">{line.name}</span>
                  <span className="font-mono font-medium">{money(line.price * line.qty)}</span>
                </div>
                <div className="mt-2 flex items-center gap-1">
                  <button type="button" className={iconButton} aria-label={`نقص ${line.name}`} onClick={() => props.onQty(line.key, line.qty - 1)}>
                    {line.qty > 1 ? <Minus className="size-4" /> : <Trash2 className="size-4 text-destructive" />}
                  </button>
                  <input aria-label={`كمية ${line.name}`} dir="ltr" inputMode="numeric" value={line.qty}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => {
                      const qty = Number(event.target.value.replace(/\D/g, ''));
                      if (qty >= 1 && qty <= 100000) props.onQty(line.key, qty);
                    }}
                    className="h-8 w-14 rounded-md border text-center font-mono text-sm" />
                  <button type="button" className={iconButton} aria-label={`زود ${line.name}`} onClick={() => props.onQty(line.key, line.qty + 1)}>
                    <Plus className="size-4" />
                  </button>
                  <span className="ms-auto text-[13px]">
                    {line.missing ? <span className="text-destructive">المنتج اتحذف</span>
                      : short ? <span className="text-destructive">المتاح <span className="font-mono">{line.stock}</span></span>
                        : <span className="font-mono text-muted-foreground">{money(line.price)}</span>}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="shrink-0 space-y-2 border-t p-4 text-sm">
        <TotalsBlock totals={props.totals} tax={props.settings} />
        <div className="grid grid-cols-3 gap-2 pt-1">
          <Button variant="outline" className="px-2" disabled={empty} onClick={props.onDiscount}>خصم <kbd className="font-mono text-xs text-muted-foreground">F8</kbd></Button>
          <Button variant="outline" className="px-2" disabled={empty} onClick={props.onHold}><Pause className="size-4" />تعليق</Button>
          <Button variant="outline" className="px-2" disabled={empty} onClick={props.onClear}><Trash2 className="size-4" />تفريغ</Button>
        </div>
        <Button className="h-13 w-full text-base" disabled={empty} onClick={props.onPay}>دفع <kbd className="font-mono text-xs opacity-70">F4</kbd></Button>
      </div>
    </aside>
  );
}
