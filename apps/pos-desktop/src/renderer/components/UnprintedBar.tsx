import type { UnprintedTicket } from '../../shared/contract';
import { SERVICE_LABEL } from '../../shared/receipt';
import { Button } from './ui';

/** Orders the kitchen does not know about. */
export function UnprintedBar({ unprinted, onRetry, onDrop }: { unprinted: UnprintedTicket[]; onRetry: () => void; onDrop: () => void }) {
  if (!unprinted.length) return null;
  const names = unprinted.map(({ ticket, stations }) =>
    `${ticket.tableName ?? ticket.orderNo ?? SERVICE_LABEL[ticket.serviceType]} (${stations.join('، ')})`);
  return (
    <div role="alert" className="flex shrink-0 items-center gap-2 border-b bg-persimmon-tint px-4 py-2 text-sm text-persimmon-ink">
      <p className="min-w-0 flex-1 truncate">تذاكر ما اتطبعتش: {names.join(' · ')}</p>
      <Button className="h-8 px-3 text-[13px]" onClick={onRetry}>إعادة الطباعة</Button>
      <Button variant="ghost" className="h-8 px-3 text-[13px]" onClick={onDrop}>تجاهل</Button>
    </div>
  );
}
