import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KitchenTicket, Payment, Product, Receipt, ServiceType, Tab, TabLine, Variant } from '../../shared/contract';
import { call, CashierError, messageOf } from '../lib/bridge';
import { buildSale } from '../lib/cart';
import { searchProducts, useCatalog } from '../lib/catalog';
import { addLine, fromTab, groupsFor, mergeTab, newDraft, orderTotals, stockLeft, toSave, type Choice, type Draft } from '../lib/order';
import { useSelling, type Sale } from '../lib/useSelling';
import { useStored } from '../lib/useStored';
import { useSync } from '../lib/useSync';
import { CustomerDialog, MoveDialog, SplitDialog, VoidDialog } from './CafeDialogs';
import { CommonDialogs, isCommon, type CommonOpen } from './CommonDialogs';
import { FloorView } from './FloorView';
import { ItemDialog } from './ItemDialog';
import { OrderPanel } from './OrderPanel';
import { ProductGrid } from './ProductGrid';
import { DiscountDialog, PaymentDialog, PendingDialog } from './SaleDialogs';
import { STALE, type PageProps } from './SalePage';
import { SearchBox } from './SearchBox';
import { TopBar } from './TopBar';
import { UnprintedBar } from './UnprintedBar';

const REFRESH_MS = 10_000;

type Open =
  | { name: 'item'; product: Product; variant: Variant | null; editing?: TabLine }
  | { name: 'void'; line: TabLine }
  | { name: 'payment'; lines: TabLine[] }
  | { name: 'discount' | 'move' | 'split' | 'customer' }
  | CommonOpen
  | null;

export function CafePage({ boot, user, serverUrl, shift, onSettings, onShiftClosed, onReload, onLogout }: PageProps) {
  const { register, settings } = boot;
  const catalog = useCatalog();
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [draft, setDraft] = useStored<Draft | null>(`order:${register.id}`, null);
  const [lastTicket, setLastTicket] = useState<{ tabId: string; ticket: KitchenTicket } | null>(null);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  const loadTabs = useCallback(async () => {
    const next = await call(window.cashier.tabs());
    setTabs(next);
    return next;
  }, []);

  /** The part of an order that was just paid is gone; whatever is left stays on screen. */
  const afterPaying = async (tabId: string) => {
    const left = (await loadTabs().catch(() => [] as Tab[])).find((tab) => tab.id === tabId);
    setDraft((current) => (current?.id === tabId ? (left ? { ...fromTab(left), discount: null } : null) : current));
  };
  const sync = useSync(boot.canManage, () => {
    void catalog.refresh();
    // What is on screen catches up too, unless it is being changed right now.
    if (draft && !draft.dirty && !draft.ticketId && draft.version) void afterPaying(draft.id);
    else void loadTabs().catch(() => {});
  });
  const show = (dialog: Open) => {
    setError('');
    setOpen(dialog);
  };

  const selling = useSelling({
    registerId: register.id,
    onSold: ({ request }: Sale) => {
      setOpen(null);
      if (request.tab) void afterPaying(request.tab.id);
      else setDraft(newDraft('TAKEAWAY'));
      void catalog.refresh();
    },
    onRefused: (refusal) => {
      setOpen(null);
      if (handleConflict(refusal)) return true;
      if (!STALE.has(refusal.code ?? '')) return false;
      refreshAll();
      return true;
    },
    onShiftGone: () => void onReload(),
  });
  const { pending, notice, setNotice, lastReceipt, setLastReceipt } = selling;

  const refreshAll = () => {
    void catalog.refresh();
    call(window.cashier.bootstrap()).then((next) => onSettings(next.settings), () => {});
  };
  /** Someone else changed or closed this order. True when that is what happened. */
  function handleConflict({ code, details }: CashierError): boolean {
    if (code === 'TAB_CHANGED' && details?.tab) {
      const { tab } = details;
      setDraft((current) => (current?.id === tab.id ? mergeTab(tab, current) : current));
      return true;
    }
    if (code !== 'TAB_CLOSED') return false;
    setDraft(null);
    void loadTabs().catch(() => {});
    return true;
  }

  const onFloor = draft === null;
  useEffect(() => {
    if (!onFloor) return undefined;
    const load = () => loadTabs().catch((err) => setNotice(messageOf(err)));
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [onFloor, loadTabs, setNotice]);

  /** Runs one change on the server. False when it did not happen, with the reason on screen. */
  const run = async (work: () => Promise<void>, showIn: (message: string) => void = setNotice): Promise<boolean> => {
    setWorking(true);
    setNotice('');
    setError('');
    try {
      await work();
      return true;
    } catch (err) {
      if (handleConflict(err as CashierError)) {
        setOpen(null);
        setNotice(messageOf(err));
      } else {
        if (STALE.has((err as CashierError).code ?? '')) refreshAll();
        showIn(messageOf(err));
      }
      return false;
    } finally {
      setWorking(false);
    }
  };

  const deliver = (tabId: string, ticket: KitchenTicket | null) => {
    if (!ticket) return;
    setLastTicket({ tabId, ticket });
    void selling.printTicket(ticket);
  };
  /**
   * Saves the order; `send` also sends what is new to the kitchen. A send whose answer was
   * lost is still owed a ticket, so the next save asks for the same one.
   */
  const save = async (from: Draft, send = false, showIn?: (message: string) => void): Promise<Draft | null> => {
    const ticketId = from.ticketId ?? (send ? crypto.randomUUID() : null);
    if (ticketId !== from.ticketId) setDraft({ ...from, ticketId });
    let saved: Draft | null = null;
    await run(async () => {
      const { tab, ticket } = await call(window.cashier.saveTab(from.id, toSave(from, ticketId)));
      saved = mergeTab(tab, from);
      setDraft(tab.lines.length ? saved : null);
      deliver(tab.id, ticket);
    }, showIn);
    return saved;
  };

  const openOrder = (next: Draft) => {
    setNotice('');
    setLastReceipt(null);
    setQuery('');
    setCategoryId(null);
    setDraft(next);
    if (next.serviceType === 'DELIVERY' && !next.version) show({ name: 'customer' });
  };
  const back = async () => {
    if (!draft) return;
    const untouched = draft.version ? !draft.dirty && !draft.ticketId : !draft.lines.length;
    if (untouched || await save(draft)) setDraft(null);
  };

  const change = (patch: Partial<Draft>) => setDraft((current) => current && { ...current, ...patch, dirty: true });
  const add = (product: Product, choice: Choice, replacing?: TabLine) => {
    if (!draft) return;
    const lines = draft.lines.filter((line) => line !== replacing);
    const left = settings.allowNegativeStock ? null : stockLeft(lines, product, choice.variant);
    setOpen(null);
    setQuery('');
    if (left !== null && left < choice.qty) return setNotice(`المتاح من ${product.name}: ${Math.max(0, left)}`);
    setNotice('');
    change({ lines: addLine(lines, product, choice) });
  };
  const pick = (product: Product, variant: Variant | null = null) => {
    if ((product.variants.length && !variant) || groupsFor(boot.modifierGroups, product).length) show({ name: 'item', product, variant });
    else add(product, { variant, modifiers: [], notes: '', qty: 1 });
  };
  const setQty = (line: TabLine, qty: number) => {
    const product = catalog.products.get(line.productId);
    const variant = product?.variants.find((row) => row.id === line.variantId) ?? null;
    if (qty > line.qty && product && !settings.allowNegativeStock && stockLeft(draft?.lines ?? [], product, variant) === 0) {
      return setNotice(`المتاح من ${product.name}: 0`);
    }
    change({ lines: (draft?.lines ?? []).flatMap((row) => (row !== line ? [row] : qty > 0 ? [{ ...row, qty }] : [])) });
  };

  const totalsFor = (lines: TabLine[]) => orderTotals(lines, draft?.discount ?? null, draft?.serviceType ?? 'TAKEAWAY', settings);
  const totals = totalsFor(draft?.lines ?? []);
  const receiptOrder = (from: Draft, lines: TabLine[]): Partial<Receipt> => ({
    orderNo: from.orderNo,
    tableName: from.tableName,
    serviceType: from.serviceType,
    customer: { name: from.customerName, phone: from.customerPhone, address: from.customerAddress },
    lines: lines.map(({ name, qty, price, modifiers }) => ({ name, qty, price, modifiers: modifiers.map((row) => row.name) })),
  });

  /** A quick takeaway is paid in one step; anything else exists on the server first. */
  const isQuick = (from: Draft) => from.serviceType === 'TAKEAWAY' && from.version === 0;
  const ready = async (from: Draft) => (from.version === 0 || from.dirty || from.ticketId ? save(from) : from);
  const startPayment = async () => {
    if (!draft?.lines.length || working) return;
    const current = isQuick(draft) && !draft.ticketId ? draft : await ready(draft);
    selling.setPayError('');
    if (current) show({ name: 'payment', lines: current.lines });
  };
  const pay = (lines: TabLine[], payments: Payment[], cashReceived: number | null) => {
    if (!draft) return;
    const quick = isQuick(draft);
    void selling.send(buildSale({
      boot, shift, cashier: user.name, lines, totals: totalsFor(lines), payments, cashReceived,
      order: {
        request: {
          serviceType: draft.serviceType,
          ...(draft.customerName && { customer: { name: draft.customerName, phone: draft.customerPhone ?? '' } }),
          ...(!quick && { tab: { id: draft.id, version: draft.version, lines: lines.map(({ lineId, qty }) => ({ lineId, qty })) } }),
          cart: lines.map(({ productId, variantId, name, qty, price, modifiers, notes }) => ({
            productId, variantId, name, qty, price, itemNotes: notes, selectedModifiers: modifiers.map(({ id }) => ({ id })),
          })),
        },
        receipt: receiptOrder(draft, lines),
      },
    }));
  };
  const printBill = () => {
    if (!draft) return;
    const { receipt } = buildSale({ boot, shift, cashier: user.name, lines: draft.lines, totals, payments: [], cashReceived: null });
    void selling.print({ ...receipt, ...receiptOrder(draft, draft.lines), unpaid: true });
  };
  const startSplit = async () => {
    if (draft && await ready(draft)) show({ name: 'split' });
  };
  const voidLine = (line: TabLine, quantity: number, reason: string, ticketId: string) => run(async () => {
    if (!draft) return;
    const current = draft.dirty || draft.ticketId ? await save(draft) : draft;
    if (!current) return;
    const { tab, ticket } = await call(window.cashier.voidLine(current.id, { version: current.version, lineId: line.lineId, quantity, reason, ticketId }));
    setDraft(tab.lines.length ? { ...fromTab(tab), discount: current.discount } : null);
    deliver(tab.id, ticket);
    setOpen(null);
  }, setError);

  const results = useMemo(() => searchProducts(catalog.products.values(), query, categoryId), [catalog.products, query, categoryId]);
  const categories = useMemo(() => {
    const found = new Map<string, string>();
    for (const { category } of catalog.products.values()) if (category) found.set(category.id, category.name);
    return [...found].map(([id, name]) => ({ id, name }));
  }, [catalog.products]);

  const idle = !open && !pending;
  useEffect(() => {
    if (!idle) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const action = {
        F4: () => void startPayment(),
        F6: () => (onFloor || !draft?.lines.length) && openOrder(newDraft('TAKEAWAY')),
        F8: () => draft?.lines.length && show({ name: 'discount' }),
        F9: () => show({ name: 'return' }),
      }[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = () => setOpen(null);
  const seated = new Set(tabs.filter((tab) => tab.serviceType === 'DINE_IN').map((tab) => tab.tableName));
  const reprint = () => lastReceipt && void selling.print(lastReceipt);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <TopBar who={`${register.name} · ${user.name}`} sync={sync} canManage={boot.canManage} onOpen={show} onLogout={onLogout}>
        {draft
          ? <SearchBox products={catalog.products} loading={catalog.loading} results={results} query={query} active={idle} onQuery={setQuery} onFound={pick}
              onReceipt={(receipt) => show({ name: 'return', receipt })}
              onUnknown={(code) => setNotice(`مفيش صنف بالكود ${code}`)} />
          : <h1 className="font-semibold">الطاولات</h1>}
      </TopBar>
      <UnprintedBar unprinted={selling.unprinted} onRetry={selling.retryTickets} onDrop={selling.dropTickets} />
      {draft ? (
        <div className="flex min-h-0 flex-1">
          <main className="flex min-w-0 flex-1 flex-col">
            <ProductGrid catalog={catalog} results={results} categoryId={categoryId} onCategory={setCategoryId} onPick={(product) => pick(product)} serverUrl={serverUrl} />
          </main>
          <OrderPanel draft={draft} totals={totals} settings={settings} notice={notice} busy={working} lastReceipt={lastReceipt}
            canReprintTicket={lastTicket?.tabId === draft.id} onBack={() => void back()} onQty={setQty}
            onEdit={(line) => {
              const product = catalog.products.get(line.productId);
              if (product) show({ name: 'item', product, variant: product.variants.find((row) => row.id === line.variantId) ?? null, editing: line });
            }}
            onVoid={(line) => show({ name: 'void', line })} onCustomer={() => show({ name: 'customer' })}
            onSend={() => void save(draft, true)} onBill={printBill} onMove={() => show({ name: 'move' })} onSplit={() => void startSplit()}
            onDiscount={() => show({ name: 'discount' })} onPay={() => void startPayment()} onReprint={reprint}
            onReprintTicket={() => lastTicket && void selling.printTicket({ ...lastTicket.ticket, copy: true })} />
        </div>
      ) : (
        <FloorView tables={settings.tableNames} tabs={tabs} notice={notice} lastReceipt={lastReceipt} onReprint={reprint}
          onTable={(name) => openOrder(newDraft('DINE_IN', name))} onTab={(tab) => openOrder(fromTab(tab))} onNew={(type: ServiceType) => openOrder(newDraft(type))} />
      )}

      {pending ? <PendingDialog total={pending.request.total} busy={selling.busy} error={selling.payError} onRetry={() => void selling.send(pending)} />
        : isCommon(open) ? (
          <CommonDialogs open={open} boot={boot} user={user} shift={shift} selling={selling} sync={sync} products={catalog.products} categories={categories}
            warnings={tabs.length ? [`طلبات مفتوحة: ${tabs.length}`] : []} onSettings={onSettings} onShiftClosed={onShiftClosed} onClose={close} />
        ) : !draft || !open ? null
          : open.name === 'item' ? (
            <ItemDialog key={open.product.id} product={open.product} groups={groupsFor(boot.modifierGroups, open.product)}
              scanned={open.variant} initial={open.editing && { variant: open.variant, modifiers: open.editing.modifiers, notes: open.editing.notes, qty: open.editing.qty }}
              onDone={(choice) => add(open.product, choice, open.editing)} onClose={close} />
          ) : open.name === 'void' ? (
            <VoidDialog line={open.line} busy={working} error={error} onVoid={(quantity, reason, ticketId) => void voidLine(open.line, quantity, reason, ticketId)} onClose={close} />
          ) : open.name === 'move' ? (
            <MoveDialog free={settings.tableNames.filter((name) => !seated.has(name) && name !== draft.tableName)} busy={working} error={error} onClose={close}
              onMove={(tableName) => void save({ ...draft, tableName, dirty: true }, false, setError).then((saved) => saved && close())} />
          ) : open.name === 'split' ? (
            <SplitDialog lines={draft.lines} total={(lines) => totalsFor(lines).total} onClose={close}
              onPay={(lines) => {
                selling.setPayError('');
                show({ name: 'payment', lines });
              }} />
          ) : open.name === 'customer' ? (
            <CustomerDialog draft={draft} onClose={close}
              onSave={(customer) => {
                change(customer);
                close();
              }} />
          ) : open.name === 'discount' ? (
            <DiscountDialog current={draft.discount} subtotal={totals.subtotal} onClose={close}
              maxPercent={boot.canManage ? 100 : settings.maxCashierDiscountPercent}
              onApply={(discount) => {
                // Not part of the saved order, so it does not make it dirty.
                setDraft({ ...draft, discount });
                close();
              }} />
          ) : open.name === 'payment' ? <PaymentDialog total={totalsFor(open.lines).total} busy={selling.busy} error={selling.payError} onClose={close}
            onPay={(payments, cashReceived) => pay(open.lines, payments, cashReceived)} /> : null}
    </div>
  );
}
