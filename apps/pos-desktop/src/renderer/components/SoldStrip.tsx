import { Printer } from 'lucide-react';
import type { Receipt } from '../../shared/contract';
import { money } from '../../shared/money';
import { Button } from './ui';

/** Not a dialog: the next scan must land in the next sale, not on a button. */
export function SoldStrip({ receipt, onReprint }: { receipt: Receipt; onReprint: () => void }) {
  const change = receipt.cashReceived != null;
  return (
    <div role="status" className="space-y-3 border-b bg-petrol-tint p-5">
      <div className="flex items-center justify-between">
        <span className="text-[13px]">تم البيع</span>
        <span className="font-mono text-[13px]" dir="ltr">{receipt.orderNo ?? receipt.receiptNumber}</span>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm">{change ? 'الباقي للعميل' : 'المدفوع'}</span>
        <span className="font-mono text-3xl font-medium">{money(change ? receipt.change : receipt.total)}</span>
      </div>
      <Button variant="outline" className="h-9 w-full" onClick={onReprint}><Printer className="size-4" />طباعة الإيصال</Button>
    </div>
  );
}

/** Subtotal down to the total, showing only the lines that say something. */
export function TotalsBlock({ totals, tax }: {
  totals: { subtotal: number; discount: number; serviceCharge: number; tax: number; total: number };
  tax: { taxRate: number; pricesIncludeTax: boolean };
}) {
  const row = (label: string, value: string, className = 'text-muted-foreground') => (
    <div className={`flex justify-between ${className}`}><span>{label}</span><span className="font-mono" dir="ltr">{value}</span></div>
  );
  return (
    <>
      {(totals.discount > 0 || totals.serviceCharge > 0 || tax.taxRate > 0) && row('المجموع', money(totals.subtotal))}
      {totals.discount > 0 && row('خصم', `-${money(totals.discount)}`, 'text-persimmon-ink')}
      {totals.serviceCharge > 0 && row('خدمة', money(totals.serviceCharge))}
      {tax.taxRate > 0 && row(`${tax.pricesIncludeTax ? 'شامل ضريبة' : 'ضريبة'} ${tax.taxRate}%`, money(totals.tax))}
      <div className="flex items-baseline justify-between"><span className="font-semibold">الإجمالي</span>
        <span data-testid="total" className="font-mono text-2xl font-medium">{money(totals.total)}</span></div>
    </>
  );
}
