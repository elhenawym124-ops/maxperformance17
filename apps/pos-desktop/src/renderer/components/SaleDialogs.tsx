import { useState, type FormEvent } from 'react';
import type { Payment, PaymentMethod, Product, Variant } from '../../shared/contract';
import { money, parseAmount, toCents } from '../../shared/money';
import { METHOD_LABEL } from '../../shared/receipt';
import { priceOf, stockOf, type Discount } from '../lib/cart';
import { AmountField, Button, Dialog, ErrorText } from './ui';

export function VariantDialog({ product, onPick, onClose }: { product: Product; onPick: (variant: Variant) => void; onClose: () => void }) {
  return (
    <Dialog title={product.name} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {product.variants.map((variant, index) => {
          const stock = stockOf(product, variant);
          return (
            <Button key={variant.id} variant="outline" autoFocus={index === 0} className="h-auto flex-col items-stretch gap-1 py-2" onClick={() => onPick(variant)}>
              <span>{variant.name}</span>
              <span className="flex justify-between font-mono text-xs">
                <span>{money(priceOf(product, variant))}</span>
                {stock !== null && <span className={stock > 0 ? 'text-muted-foreground' : 'text-destructive'}>{stock}</span>}
              </span>
            </Button>
          );
        })}
      </div>
    </Dialog>
  );
}

export function DiscountDialog({ current, subtotal, maxPercent, onApply, onClose }: {
  current: Discount; subtotal: number; maxPercent: number; onApply: (discount: Discount) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<'PERCENT' | 'AMOUNT'>(current?.kind ?? 'PERCENT');
  const [text, setText] = useState(current ? String(current.value) : '');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = parseAmount(text || '0');
    if (Number.isNaN(value)) return setError('اكتب رقم صحيح');
    const percent = kind === 'PERCENT' ? value : (value / subtotal) * 100;
    if (percent > 100) return setError('الخصم أكبر من الفاتورة');
    if (percent > maxPercent) return setError(`أقصى خصم مسموح لك ${maxPercent}%`);
    onApply(value ? { kind, value } : null);
  };

  return (
    <Dialog title="خصم" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorText>{error}</ErrorText>
        <div className="grid grid-cols-2 gap-2">
          {([['PERCENT', 'نسبة %'], ['AMOUNT', 'مبلغ']] as const).map(([value, label]) => (
            <Button key={value} variant={kind === value ? 'primary' : 'outline'} aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</Button>
          ))}
        </div>
        <AmountField label="القيمة" autoFocus className="h-14! text-center text-2xl!" value={text} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" className="w-full">تطبيق</Button>
      </form>
    </Dialog>
  );
}

const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[];
const NOTES = [5, 10, 20, 50, 100, 200];

/** The next round amounts a customer is likely to hand over. */
export const likelyCash = (total: number): number[] =>
  [...new Set(NOTES.map((note) => Math.ceil(total / note) * note))].filter((amount) => amount > total).slice(0, 4);

/** `credit`: goods brought back. It counts as cash already in the drawer; only the rest is paid now. */
export function PaymentDialog({ total: full, credit = 0, busy, error, onPay, onClose }: {
  total: number; credit?: number; busy: boolean; error: string; onPay: (payments: Payment[], cashReceived: number | null) => void; onClose: () => void;
}) {
  const used = Math.min(credit, full);
  const total = (toCents(full) - toCents(used)) / 100;
  const back = (toCents(credit) - toCents(used)) / 100;
  const [method, setMethod] = useState<PaymentMethod | 'SPLIT'>('CASH');
  const [received, setReceived] = useState('');
  const [parts, setParts] = useState<Partial<Record<PaymentMethod, string>>>({});

  const cash = received ? parseAmount(received) : total;
  const split = METHODS.map((key) => ({ method: key, amount: parts[key] ? parseAmount(parts[key] as string) : 0 }));
  const left = toCents(total) - split.reduce((sum, row) => sum + toCents(row.amount), 0);
  const ready = method === 'CASH' ? toCents(cash) >= toCents(total) : method !== 'SPLIT' || left === 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    const paid = method === 'SPLIT' ? split.filter((row) => row.amount > 0) : total > 0 ? [{ method, amount: total }] : [];
    const other = paid.filter((row) => row.method !== 'CASH');
    const inCash = (toCents(used) + paid.filter((row) => row.method === 'CASH').reduce((sum, row) => sum + toCents(row.amount), 0)) / 100;
    onPay([...(inCash > 0 ? [{ method: 'CASH' as const, amount: inCash }] : []), ...other], method === 'CASH' ? cash : null);
  };

  return (
    <Dialog title="الدفع" onClose={busy ? undefined : onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-center font-mono text-4xl font-medium">{money(total)}</p>
        <ErrorText>{error}</ErrorText>
        {credit > 0 && (
          <p className="flex justify-between text-sm text-muted-foreground"><span>الفاتورة <span className="font-mono">{money(full)}</span></span>
            <span>رصيد استبدال <span className="font-mono">{money(credit)}</span></span></p>
        )}
        <div className={`grid grid-cols-5 gap-1 ${credit > 0 && !total ? 'hidden' : ''}`}>
          {[...METHODS, 'SPLIT' as const].map((key) => (
            <Button key={key} variant={method === key ? 'primary' : 'outline'} aria-pressed={method === key} disabled={busy} className="px-1 text-[13px]"
              onClick={() => setMethod(key)}>{key === 'SPLIT' ? 'تقسيم' : METHOD_LABEL[key]}</Button>
          ))}
        </div>
        {method === 'CASH' && (
          <>
            <AmountField label="المستلم" autoFocus placeholder={money(total)} className="h-14! text-center text-2xl!"
              value={received} onChange={(event) => setReceived(event.target.value)} />
            <div className="flex gap-2">
              {likelyCash(total).map((amount) => (
                <Button key={amount} variant="outline" className="flex-1 px-1 font-mono" onClick={() => setReceived(String(amount))}>{amount}</Button>
              ))}
            </div>
            <div className="flex items-baseline justify-between"><span>الباقي للعميل</span>
              <span data-testid="change" className="font-mono text-2xl font-medium">{ready ? money((toCents(cash) - toCents(total) + toCents(back)) / 100) : '—'}</span></div>
          </>
        )}
        {method === 'SPLIT' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {METHODS.map((key, index) => (
                <AmountField key={key} label={METHOD_LABEL[key]} autoFocus={index === 0} value={parts[key] ?? ''}
                  onChange={(event) => setParts({ ...parts, [key]: event.target.value })} />
              ))}
            </div>
            <div className="flex items-baseline justify-between"><span>{left < 0 ? 'زيادة' : 'المتبقي'}</span>
              <span className={`font-mono text-2xl font-medium ${left ? 'text-destructive' : 'text-success'}`}>
                {Number.isNaN(left) ? '—' : money(Math.abs(left) / 100)}</span></div>
          </>
        )}
        <Button type="submit" className="h-13 w-full text-base" disabled={busy || !ready} autoFocus={method !== 'CASH' && method !== 'SPLIT'} key={method}>
          {busy ? 'جارٍ التسجيل…' : 'تأكيد الدفع'}
        </Button>
      </form>
    </Dialog>
  );
}

/** The server may already have this sale. Only its answer can say, so nothing else can be sold until then. */
export function PendingDialog({ total, busy, error, onRetry }: { total: number; busy: boolean; error: string; onRetry: () => void }) {
  return (
    <Dialog title="بيعة لسه ما اتأكدتش">
      <div className="space-y-4">
        <p className="text-center font-mono text-4xl font-medium">{money(total)}</p>
        <p className="text-sm">الاتصال قطع قبل ما السيرفر يرد. إعادة المحاولة مش هتسجل البيعة مرتين.</p>
        <ErrorText>{error}</ErrorText>
        <Button className="w-full" autoFocus disabled={busy} onClick={onRetry}>{busy ? 'جارٍ التأكد…' : 'إعادة المحاولة'}</Button>
      </div>
    </Dialog>
  );
}
