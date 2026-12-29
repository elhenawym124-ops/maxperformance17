import { useEffect, useMemo, useState } from 'react';
import type { AuthUser, Bootstrap, Payment, PosSettings, Product, Shift, Variant } from '../../shared/contract';
import { call } from '../lib/bridge';
import { addToCart, buildSale, cartTotals, lineKey, priceLines, type CartLine, type Discount, type HeldCart } from '../lib/cart';
import { searchProducts, useCatalog } from '../lib/catalog';
import { useSelling } from '../lib/useSelling';
import { useStored } from '../lib/useStored';
import { useSync } from '../lib/useSync';
import { CartPanel } from './CartPanel';
import { CommonDialogs, isCommon, type CommonOpen } from './CommonDialogs';
import { ProductGrid } from './ProductGrid';
import { DiscountDialog, PaymentDialog, PendingDialog, VariantDialog } from './SaleDialogs';
import { SearchBox } from './SearchBox';
import { TopBar } from './TopBar';

export interface PageProps {
  boot: Bootstrap & { register: NonNullable<Bootstrap['register']> };
  user: AuthUser;
  serverUrl: string;
  shift: Shift;
  onSettings: (settings: PosSettings) => void;
  onShiftClosed: () => void;
  onReload: () => Promise<void>;
  onLogout: () => void;
}

type Open = { name: 'variant'; product: Product } | { name: 'discount' | 'payment' } | CommonOpen | null;

/** The server's numbers moved under the cart: fetch them, and let the cashier look before paying again. */
export const STALE = new Set(['PRICE_CHANGED', 'TOTAL_CHANGED', 'OUT_OF_STOCK', 'PRODUCT_NOT_FOUND', 'MODIFIER_NOT_FOUND', 'DISCOUNT_LIMIT']);

export function SalePage({ boot, user, serverUrl, shift, onSettings, onShiftClosed, onReload, onLogout }: PageProps) {
  const { register, settings } = boot;
  const catalog = useCatalog();
  const sync = useSync(boot.canManage, () => void catalog.refresh());
  const [lines, setLines] = useStored<CartLine[]>(`cart:${register.id}`, []);
  const [discount, setDiscount] = useStored<Discount>(`discount:${register.id}`, null);
  const [held, setHeld] = useStored<HeldCart[]>(`held:${register.id}`, []);
  /** Paid back in goods that are still to be chosen. */
  const [credit, setCredit] = useStored(`credit:${register.id}`, 0);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);

  const empty = () => {
    setLines([]);
    setDiscount(null);
  };
  const selling = useSelling({
    registerId: register.id,
    onSold: () => {
      setOpen(null);
      empty();
      setCredit(0);
      void catalog.refresh();
    },
    onRefused: ({ code }) => {
      if (!STALE.has(code ?? '')) return false;
      setOpen(null);
      void catalog.refresh();
      call(window.cashier.bootstrap()).then((next) => onSettings(next.settings), () => {});
      return true;
    },
    onShiftGone: () => void onReload(),
  });
  const { pending, notice, setNotice, lastReceipt } = selling;

  const priced = useMemo(() => priceLines(lines, catalog.products), [lines, catalog.products]);
  const totals = useMemo(() => cartTotals(priced, discount, settings), [priced, discount, settings]);
  const results = useMemo(() => searchProducts(catalog.products.values(), query, categoryId), [catalog.products, query, categoryId]);

  const add = (product: Product, variant: Variant | null) => {
    setNotice('');
    setLines((current) => addToCart(current, product, variant));
    setQuery('');
    setOpen(null);
  };
  const pick = (product: Product, variant: Variant | null = null) =>
    (product.variants.length && !variant ? setOpen({ name: 'variant', product }) : add(product, variant));

  const startPayment = () => {
    if (!priced.length) return;
    const gone = priced.find((line) => line.missing);
    const short = settings.allowNegativeStock ? undefined : priced.find((line) => line.stock !== null && line.qty > line.stock);
    if (gone) return setNotice(`${gone.name} اتحذف، شيله من الفاتورة`);
    if (short) return setNotice(`المتاح من ${short.name}: ${short.stock}`);
    setNotice('');
    selling.setPayError('');
    setOpen({ name: 'payment' });
  };
  const pay = (payments: Payment[], cashReceived: number | null) =>
    void selling.send(buildSale({ boot, shift, cashier: user.name, lines: priced, totals, payments, cashReceived, credit }));

  const hold = () => {
    if (!lines.length) return;
    setHeld((current) => [...current, { id: crypto.randomUUID(), heldAt: new Date().toISOString(), lines, discount }]);
    empty();
    selling.setLastReceipt(null);
  };
  /** Swaps: a cart in progress is held, never dropped. */
  const resume = (id: string) => {
    const cart = held.find((row) => row.id === id);
    if (!cart) return;
    hold();
    setHeld((current) => current.filter((row) => row.id !== id));
    setLines(cart.lines);
    setDiscount(cart.discount);
  };

  const idle = !open && !pending;
  useEffect(() => {
    if (!idle) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const run = { F4: startPayment, F8: () => lines.length && setOpen({ name: 'discount' }), F9: () => setOpen({ name: 'return' }) }[event.key];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = () => setOpen(null);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <TopBar who={`${register.name} · ${user.name}`} sync={sync} canManage={boot.canManage} onOpen={setOpen} onLogout={onLogout}>
        <SearchBox products={catalog.products} loading={catalog.loading} results={results} query={query} active={idle} onQuery={setQuery} onFound={pick}
          onReceipt={(receipt) => setOpen({ name: 'return', receipt })}
          onUnknown={(code) => setNotice(`مفيش منتج بالكود ${code}`)} />
      </TopBar>
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <ProductGrid catalog={catalog} results={results} categoryId={categoryId} onCategory={setCategoryId} onPick={pick} serverUrl={serverUrl} />
        </main>
        <CartPanel lines={priced} totals={totals} settings={settings} held={held} notice={notice} lastReceipt={lastReceipt} credit={credit}
          onCreditBack={() => {
            setCredit(0);
            selling.openDrawer();
          }}
          onQty={(key, qty) => setLines((current) => current.flatMap((line) =>
            (lineKey(line) !== key ? [line] : qty > 0 ? [{ ...line, qty }] : [])))}
          onClear={empty} onHold={hold} onResume={resume} onDiscount={() => setOpen({ name: 'discount' })} onPay={startPayment}
          onReprint={() => lastReceipt && void selling.print(lastReceipt)} />
      </div>

      {pending ? <PendingDialog total={pending.request.total} busy={selling.busy} error={selling.payError} onRetry={() => void selling.send(pending)} />
        : open?.name === 'variant' ? <VariantDialog product={open.product} onPick={(variant) => add(open.product, variant)} onClose={close} />
          : open?.name === 'discount' ? (
            <DiscountDialog current={discount} subtotal={totals.subtotal} onClose={close}
              maxPercent={boot.canManage ? 100 : settings.maxCashierDiscountPercent}
              onApply={(next) => {
                setDiscount(next);
                close();
              }} />
          ) : open?.name === 'payment' ? <PaymentDialog total={totals.total} credit={credit} busy={selling.busy} error={selling.payError} onPay={pay} onClose={close} />
            : isCommon(open) ? (
              <CommonDialogs open={open} boot={boot} user={user} shift={shift} selling={selling} sync={sync} products={catalog.products} onExchange={credit ? undefined : setCredit}
                warnings={[...(held.length ? [`فواتير معلقة: ${held.length}`] : []), ...(credit ? ['رصيد استبدال لسه ما اترّدش'] : [])]}
                onSettings={onSettings} onShiftClosed={onShiftClosed} onClose={close} />
            ) : null}
    </div>
  );
}
