import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Search } from 'lucide-react';
import type { DeviceSettings, Label, LabelSize, Product } from '../../shared/contract';
import { LABEL_MM, labelCode, labelItems, sharedCodes, type LabelItem } from '../../shared/labels';
import { latinDigits, money } from '../../shared/money';
import { call, messageOf } from '../lib/bridge';
import { findByCode, searchProducts } from '../lib/catalog';
import { SCAN } from '../lib/scanGuard';
import { Button, ErrorText, inputClass, Toggle, useInertPage } from './ui';

const SHOWN = 100;
const BATCH = 50;
const MAX_COUNT = 999;
const SIZES = Object.entries(LABEL_MM) as [LabelSize, [number, number]][];

export function LabelsPage({ products, device, onDevice, onClose }: {
  products: Map<string, Product>; device: DeviceSettings; onDevice: (device: DeviceSettings) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Map<string, number>>(() => new Map());
  const [printers, setPrinters] = useState<string[]>([]);
  const [showPrice, setShowPrice] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const printing = progress !== null || testing;
  useInertPage(printing ? undefined : onClose);

  useEffect(() => {
    let active = true;
    searchRef.current?.focus();
    call(window.cashier.printers()).then((list) => active && setPrinters(list), () => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const input = searchRef.current;
    const onScan = (event: Event) => {
      if (printing) return;
      const codes = (event as CustomEvent<string[]>).detail;
      const match = codes.map((code) => findByCode(products.values(), code)).find(Boolean) ?? null;
      if (!match) { setQuery(''); return setError(`مفيش منتج بالكود ${codes[0] ?? ''}`); }
      setError('');
      // A product-level code for a multi-size product narrows the list so the owner picks the size.
      if (match.product.variants.length > 0 && !match.variant) {
        if (categoryId && match.product.category?.id !== categoryId) setCategoryId(null);
        return setQuery(match.product.name);
      }
      const id = (match.variant ?? match.product).id;
      setCounts((current) => new Map(current).set(id, Math.min(MAX_COUNT, (current.get(id) ?? 0) + 1)));
      setQuery('');
    };
    input?.addEventListener(SCAN, onScan);
    return () => input?.removeEventListener(SCAN, onScan);
  });

  const categories = useMemo(() => {
    const found = new Map<string, string>();
    for (const { category } of products.values()) if (category) found.set(category.id, category.name);
    return [...found];
  }, [products]);
  const allItems = useMemo(() => labelItems(products.values()), [products]);
  const shared = useMemo(() => sharedCodes(products.values()), [products]);
  const matched = useMemo(() => labelItems(searchProducts(products.values(), query, categoryId)), [products, query, categoryId]);
  const visible = matched.slice(0, SHOWN);
  const total = allItems.reduce((sum, item) => sum + (counts.get(item.id) ?? 0), 0);
  // Keep an unplugged printer visible as the selected option.
  const printerNames = [...new Set([...(device.labelPrinterName ? [device.labelPrinterName] : []), ...printers])];
  const sampleItem = visible.find((item) => (counts.get(item.id) ?? 0) > 0) ?? allItems.find((item) => (counts.get(item.id) ?? 0) > 0) ?? visible[0];

  const toLabel = (item: LabelItem): Label => ({
    name: item.name, detail: item.detail, code: labelCode(item, shared, device.labelSize), price: showPrice ? item.price : null,
  });
  const setCount = (id: string, raw: string) => {
    const value = Math.min(MAX_COUNT, Number(latinDigits(raw).replace(/\D/g, '')) || 0);
    setCounts((current) => {
      const next = new Map(current);
      if (value > 0) next.set(id, value); else next.delete(id);
      return next;
    });
  };
  const fillFromStock = () => setCounts((current) => {
    const next = new Map(current);
    for (const item of matched) if (item.stock !== null && item.stock >= 1) next.set(item.id, Math.min(MAX_COUNT, Math.floor(item.stock)));
    return next;
  });
  const saveDevice = (patch: Partial<DeviceSettings>) => {
    setError('');
    call(window.cashier.saveDevice(patch)).then(onDevice, (err) => setError(messageOf(err)));
  };

  const printSample = async () => {
    if (!sampleItem || !device.labelPrinterName || printing) return;
    setTesting(true);
    setError('');
    try { await call(window.cashier.printLabels([toLabel(sampleItem)])); } catch (err) { setError(messageOf(err)); } finally { setTesting(false); }
  };

  const printAll = async () => {
    const queue = allItems.flatMap((item) => Array.from({ length: counts.get(item.id) ?? 0 }, () => ({ id: item.id, label: toLabel(item) })));
    if (!device.labelPrinterName || printing || !queue.length) return;
    setError('');
    setProgress({ done: 0, total: queue.length });
    try {
      for (let offset = 0; offset < queue.length; offset += BATCH) {
        const chunk = queue.slice(offset, offset + BATCH);
        await call(window.cashier.printLabels(chunk.map((entry) => entry.label)));
        setCounts((current) => {
          const next = new Map(current);
          for (const { id } of chunk) {
            const left = (next.get(id) ?? 0) - 1;
            if (left > 0) next.set(id, left); else next.delete(id);
          }
          return next;
        });
        setProgress({ done: offset + chunk.length, total: queue.length });
      }
    } catch (err) { setError(messageOf(err)); }
    finally { setProgress(null); }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ملصقات المنتجات" className="fixed inset-0 z-50 flex flex-col bg-card">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <Button variant="ghost" className="px-2.5" aria-label="رجوع" disabled={printing} onClick={onClose}><ArrowRight className="size-4" /></Button>
        <h1 className="me-2 font-semibold">ملصقات المنتجات</h1>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" />
          <input ref={searchRef} type="text" autoFocus data-scan="own" aria-label="بحث أو باركود" placeholder="اسم أو باركود" autoComplete="off"
            value={query} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} className={`${inputClass} ps-9`} />
        </div>
        {categories.length > 1 && (
          <select aria-label="القسم" className={`${inputClass} w-44!`} value={categoryId ?? ''} onChange={(event) => setCategoryId(event.target.value || null)}>
            <option value="">كل الأقسام</option>
            {categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        <Button variant="outline" disabled={printing} onClick={fillFromStock}>العدد = المخزون</Button>
        <Button variant="outline" disabled={printing} onClick={() => setCounts(new Map())}>تصفير</Button>
      </header>
      {error && <div className="shrink-0 border-b px-4 py-2"><ErrorText>{error}</ErrorText></div>}
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {!matched.length ? <p className="p-8 text-center text-sm text-muted-foreground">مفيش منتجات</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-[13px] text-muted-foreground">
              {['المنتج', 'المقاس', 'الكود', 'السعر', 'المخزون', 'العدد'].map((head) => <th key={head} className="py-3 text-start font-normal">{head}</th>)}
            </tr></thead>
            <tbody>{visible.map((item) => {
              const count = counts.get(item.id) ?? 0;
              return (
                <tr key={item.id} className="border-t">
                  <td className="py-2 pe-3">{item.name}</td>
                  <td className="py-2 pe-3 text-muted-foreground">{item.detail ?? '—'}</td>
                  <td className="py-2 pe-3"><span dir="ltr" className="inline-block font-mono text-[13px]">{labelCode(item, shared, device.labelSize)}</span></td>
                  <td className="py-2 pe-3 font-mono">{money(item.price)}</td>
                  <td className="py-2 pe-3 font-mono">{item.stock === null ? '-' : item.stock}</td>
                  <td className="py-2"><input type="text" inputMode="numeric" dir="ltr" autoComplete="off" disabled={printing}
                    aria-label={item.detail ? `عدد ملصقات ${item.name} ${item.detail}` : `عدد ملصقات ${item.name}`}
                    value={count ? String(count) : ''} onChange={(event) => setCount(item.id, event.target.value)}
                    className={`${inputClass} h-8! w-20! text-center font-mono`} /></td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
        {matched.length > SHOWN && (
          <p className="p-4 text-center text-[13px] text-muted-foreground"><span className="font-mono">{SHOWN}</span> من <span className="font-mono">{matched.length}</span></p>
        )}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t px-4 py-3">
        <select aria-label="طابعة الملصقات" className={`${inputClass} w-56!`} disabled={printing} value={device.labelPrinterName ?? ''}
          onChange={(event) => saveDevice({ labelPrinterName: event.target.value || null })}>
          <option value="">بدون طابعة</option>
          {printerNames.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select aria-label="مقاس الملصق" className={`${inputClass} w-36!`} disabled={printing} value={device.labelSize}
          onChange={(event) => saveDevice({ labelSize: event.target.value as LabelSize })}>
          {SIZES.map(([size, [w, h]]) => <option key={size} value={size}>{w} × {h} مم</option>)}
        </select>
        <div className="shrink-0 [&_label]:gap-2"><Toggle label="السعر" checked={showPrice} onChange={setShowPrice} /></div>
        <div className="ms-auto flex items-center gap-2">
          <Button variant="outline" disabled={!device.labelPrinterName || !sampleItem || printing} onClick={() => void printSample()}>تجربة ملصق</Button>
          <Button disabled={total === 0 || !device.labelPrinterName || printing} onClick={() => void printAll()}>
            {progress ? <>طباعة <span className="font-mono">{progress.done}</span> من <span className="font-mono">{progress.total}</span></>
              : <>طباعة <span className="font-mono">{total}</span> ملصق</>}
          </Button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}
