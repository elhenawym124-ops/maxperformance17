import { ArrowRight, ChefHat, Minus, Plus, Trash2, UserRound } from 'lucide-react';
import type { PosSettings, Receipt, TabLine } from '../../shared/contract';
import { money, type Totals } from '../../shared/money';
import { SERVICE_LABEL } from '../../shared/receipt';
import { unsentCount, type Draft } from '../lib/order';
import { SoldStrip, TotalsBlock } from './SoldStrip';
import { Button, ErrorText } from './ui';

const iconButton = 'flex size-9 items-center justify-center rounded-md border hover:bg-muted disabled:opacity-40';

export function OrderPanel(props: {
  draft: Draft; totals: Totals; settings: PosSettings; notice: string; busy: boolean; lastReceipt: Receipt | null; canReprintTicket: boolean;
  onBack: () => void; onQty: (line: TabLine, qty: number) => void; onEdit: (line: TabLine) => void; onVoid: (line: TabLine) => void;
  onCustomer: () => void; onSend: () => void; onBill: () => void; onMove: () => void; onSplit: () => void; onDiscount: () => void;
  onPay: () => void; onReprint: () => void; onReprintTicket: () => void;
}) {
  const { draft, busy } = props;
  const empty = !draft.lines.length;
  const unsent = unsentCount(draft.lines);
  const dineIn = draft.serviceType === 'DINE_IN';
  const small = 'px-1 text-[13px]';
  return (
    <aside aria-label="الطلب" className="flex w-[400px] shrink-0 flex-col border-s bg-card">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <Button variant="ghost" className="px-2.5" aria-label="رجوع للطاولات" disabled={busy} onClick={props.onBack}><ArrowRight className="size-4" /></Button>
        <span className="font-semibold">{dineIn ? draft.tableName : SERVICE_LABEL[draft.serviceType]}</span>
        {draft.orderNo && <span className="font-mono text-[13px] text-muted-foreground" dir="ltr">{draft.orderNo}</span>}
        <Button variant="ghost" className="ms-auto max-w-40 px-2.5" aria-label="العميل" onClick={props.onCustomer}>
          <UserRound className="size-4 shrink-0" />{draft.customerName && <span className="truncate text-[13px]">{draft.customerName}</span>}</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {props.notice && <div className="p-3"><ErrorText>{props.notice}</ErrorText></div>}
        {empty && props.lastReceipt && <SoldStrip receipt={props.lastReceipt} onReprint={props.onReprint} />}
        {empty && !props.lastReceipt && <p className="p-10 text-center text-sm text-muted-foreground">الطلب فاضي</p>}
        <ul>
          {draft.lines.map((line) => (
            <li key={line.lineId} className="border-b px-4 py-3">
              <button type="button" disabled={line.sentQty > 0} aria-label={`تعديل ${line.name}`} onClick={() => props.onEdit(line)}
                className="flex w-full justify-between gap-3 text-start text-sm disabled:opacity-100">
                <span className="min-w-0 break-words">{line.name}
                  {line.modifiers.map((row) => <span key={row.id} className="block text-[13px] text-muted-foreground">+ {row.name}</span>)}
                  {line.notes && <span className="block text-[13px] text-persimmon-ink">{line.notes}</span>}</span>
                <span className="font-mono font-medium">{money(line.price * line.qty)}</span>
              </button>
              <div className="mt-2 flex items-center gap-1">
                <button type="button" className={iconButton} aria-label={`نقص ${line.name}`} disabled={busy}
                  onClick={() => (line.qty > line.sentQty ? props.onQty(line, line.qty - 1) : props.onVoid(line))}>
                  {line.qty > Math.max(1, line.sentQty) ? <Minus className="size-4" /> : <Trash2 className="size-4 text-destructive" />}
                </button>
                <span className="w-10 text-center font-mono text-sm">{line.qty}</span>
                <button type="button" className={iconButton} aria-label={`زود ${line.name}`} disabled={busy} onClick={() => props.onQty(line, line.qty + 1)}><Plus className="size-4" /></button>
                <span className="ms-auto text-xs">
                  {line.sentQty === line.qty ? <span className="text-success">في المطبخ</span>
                    : line.sentQty > 0 ? <span className="text-persimmon-ink">جديد <span className="font-mono">{line.qty - line.sentQty}</span></span> : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="shrink-0 space-y-2 border-t p-4 text-sm">
        <TotalsBlock totals={props.totals} tax={props.settings} />
        <div className="grid grid-cols-4 gap-2 pt-1">
          <Button variant="outline" className={small} disabled={empty || busy} onClick={props.onBill}>الشيك</Button>
          <Button variant="outline" className={small} disabled={empty || busy} onClick={props.onDiscount}>خصم</Button>
          <Button variant="outline" className={small} disabled={empty || busy} onClick={props.onSplit}>تقسيم</Button>
          {dineIn
            ? <Button variant="outline" className={small} disabled={empty || busy} onClick={props.onMove}>نقل</Button>
            : <Button variant="outline" className={small} disabled={!props.canReprintTicket} onClick={props.onReprintTicket}>التذكرة</Button>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-13 border-petrol text-base" disabled={!unsent || busy} onClick={props.onSend}>
            <ChefHat className="size-4" />للمطبخ {unsent > 0 && <span className="font-mono">{unsent}</span>}</Button>
          <Button className="h-13 text-base" disabled={empty || busy} onClick={props.onPay}>دفع <kbd className="font-mono text-xs opacity-70">F4</kbd></Button>
        </div>
        {dineIn && props.canReprintTicket && (
          <button type="button" className="w-full text-[13px] text-muted-foreground hover:text-foreground" onClick={props.onReprintTicket}>إعادة طباعة آخر تذكرة</button>
        )}
      </div>
    </aside>
  );
}
