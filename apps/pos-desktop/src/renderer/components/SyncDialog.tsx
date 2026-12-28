import { useState } from 'react';
import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { money } from '../../shared/money';
import { call, messageOf } from '../lib/bridge';
import type { Sync } from '../lib/useSync';
import { Button, Dialog, ErrorText } from './ui';

const REASON: Record<string, string> = {
  OVERSOLD: 'المخزون بقى بالسالب',
  PRICE_DIFFERS: 'السعر مختلف عن الحالي',
  TOTAL_DIFFERS: 'الإجمالي مختلف',
  PAYMENT_MISMATCH: 'المدفوع لا يساوي الإجمالي',
  PRODUCT_MISSING: 'صنف أو إضافة اتحذفت',
  DISCOUNT_LIMIT: 'خصم أكبر من المسموح',
  NO_SHIFT: 'من غير وردية',
  SHIFT_CLOSED: 'وصلت بعد قفل الوردية',
  CLOCK: 'ساعة الجهاز غير مظبوطة',
  ORDER_DIFFERS: 'الطلب اتغير من جهاز تاني',
  OFFLINE_NOT_ALLOWED: 'البيع من غير نت كان مقفول',
};
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** Shown only when there is something to say. */
export function SyncBadge({ sync, onOpen }: { sync: Sync; onOpen: () => void }) {
  const { status, reviews } = sync;
  const attention = status.parked.length + reviews.length;
  if (status.online && !status.queued && !attention) return null;
  const count = (value: number) => <span className="font-mono">{value}</span>;
  return (
    <button type="button" onClick={onOpen}
      className="flex h-10 items-center gap-2 rounded-lg bg-persimmon-tint px-3 text-[13px] font-medium text-persimmon-ink active:scale-[0.97]">
      {!status.online ? <CloudOff className="size-4" /> : status.queued ? <RefreshCw className="size-4" /> : <TriangleAlert className="size-4" />}
      {!status.online ? 'من غير نت' : status.queued ? 'جارٍ الرفع' : 'للمراجعة'}
      {status.queued > 0 ? count(status.queued) : status.online && count(attention)}
    </button>
  );
}

export function SyncDialog({ sync, onClose }: { sync: Sync; onClose: () => void }) {
  const { status, reviews, loadReviews } = sync;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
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
  return (
    <Dialog title={status.online ? 'الرفع والمراجعة' : 'من غير نت'} wide onClose={onClose}>
      <div className="space-y-5 text-sm">
        <ErrorText>{error || status.blocked}</ErrorText>
        <div className="flex items-center justify-between">
          <span>في انتظار الرفع <span data-testid="queued" className="font-mono font-medium">{status.queued}</span></span>
          <Button variant="outline" disabled={busy || (!status.queued && !status.parked.length)} onClick={() => void run(() => call(window.cashier.syncNow()))}>
            <RefreshCw className="size-4" />رفع الآن</Button>
        </div>
        {status.parked.length > 0 && (
          <section aria-label="السيرفر رفضها">
            <h3 className="mb-1 font-semibold">السيرفر رفضها</h3>
            <ul>
              {status.parked.map((op) => (
                <li key={op.id} className="border-b py-2">
                  <span className="flex justify-between gap-3"><span>{op.label}</span><span className="font-mono text-xs text-muted-foreground">{when(op.at)}</span></span>
                  <span className="text-[13px] text-persimmon-ink">{op.message}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {reviews.length > 0 && (
          <section aria-label="بيعات للمراجعة">
            <h3 className="mb-1 font-semibold">بيعات للمراجعة</h3>
            <ul>
              {reviews.map((sale) => (
                <li key={sale.id} className="flex items-center gap-3 border-b py-2">
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-3 font-mono"><span dir="ltr">{sale.receiptNumber}</span><span>{money(sale.total)}</span></span>
                    <span className="text-[13px] text-persimmon-ink">{sale.reasons.map((reason) => REASON[reason] ?? reason).join('، ')}</span>
                  </span>
                  <Button variant="outline" className="shrink-0" disabled={busy}
                    onClick={() => void run(async () => {
                      await call(window.cashier.markReviewed(sale.id));
                      await loadReviews();
                    })}>تمت المراجعة</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Dialog>
  );
}
