import { ShoppingBag, Truck } from 'lucide-react';
import type { Receipt, ServiceType, Tab } from '../../shared/contract';
import { money } from '../../shared/money';
import { SERVICE_LABEL } from '../../shared/receipt';
import { SoldStrip } from './SoldStrip';
import { Button, ErrorText } from './ui';

const minutes = (iso: string) => {
  const passed = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  return passed < 60 ? `${passed} د` : `${Math.floor(passed / 60)}:${String(passed % 60).padStart(2, '0')} س`;
};

/** Tables, and the orders that have none. */
export function FloorView({ tables, tabs, notice, lastReceipt, onReprint, onTable, onTab, onNew }: {
  tables: string[]; tabs: Tab[]; notice: string; lastReceipt: Receipt | null; onReprint: () => void; onTable: (name: string) => void; onTab: (tab: Tab) => void; onNew: (type: ServiceType) => void;
}) {
  const seated = tabs.filter((tab) => tab.serviceType === 'DINE_IN');
  // Orders on a name that is not on the floor any more, or that the web page made up, still need paying.
  const names = [...new Set([...tables, ...seated.map((tab) => tab.tableName ?? '')])];
  // Two devices, one of them offline, can each open the same table: both orders are shown.
  const cards = names.flatMap((name): { name: string; tab: Tab | null }[] => {
    const here = seated.filter((tab) => (tab.tableName ?? '') === name);
    return here.length ? here.map((tab) => ({ name, tab })) : [{ name, tab: null }];
  });
  const away = tabs.filter((tab) => tab.serviceType !== 'DINE_IN');

  return (
    <div className="flex min-h-0 flex-1">
      <main aria-label="الطاولات" className="min-w-0 flex-1 overflow-y-auto p-4">
        {!names.length && <p className="p-8 text-center text-sm text-muted-foreground">ضيف أسماء الطاولات من الإعدادات</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {cards.map(({ name, tab }) => {
            const waiting = tab?.lines.some((line) => line.qty > line.sentQty);
            return (
              <button key={tab?.id ?? name} type="button" onClick={() => (tab ? onTab(tab) : onTable(name))}
                className={`flex h-28 flex-col justify-between rounded-lg border p-3 text-start transition active:scale-[0.97] ${tab ? 'border-petrol bg-petrol text-on-petrol' : 'bg-card hover:border-petrol'}`}>
                <span className="font-semibold">{name}</span>
                {tab && (
                  <span className="space-y-1">
                    <span className="block font-mono text-lg">{money(tab.total)}</span>
                    <span className="flex justify-between text-xs opacity-80"><span>{minutes(tab.createdAt)}</span>{waiting && <span>لم يُرسل</span>}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </main>
      <aside aria-label="طلبات خارجية" className="flex w-[400px] shrink-0 flex-col border-s bg-card">
        <div className="grid grid-cols-2 gap-2 border-b p-4">
          <Button className="h-13" onClick={() => onNew('TAKEAWAY')}><ShoppingBag className="size-4" />تيك أواي <kbd className="font-mono text-xs opacity-70">F6</kbd></Button>
          <Button variant="outline" className="h-13" onClick={() => onNew('DELIVERY')}><Truck className="size-4" />دليفري</Button>
        </div>
        {notice && <div className="p-3"><ErrorText>{notice}</ErrorText></div>}
        {lastReceipt && <SoldStrip receipt={lastReceipt} onReprint={onReprint} />}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {away.map((tab) => (
            <li key={tab.id} className="border-b">
              <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start text-sm hover:bg-muted" onClick={() => onTab(tab)}>
                <span className="min-w-0"><span className="font-mono font-medium" dir="ltr">{tab.orderNo}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{[SERVICE_LABEL[tab.serviceType], tab.customerName, minutes(tab.createdAt)].filter(Boolean).join(' · ')}</span></span>
                <span className="font-mono font-medium">{money(tab.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
