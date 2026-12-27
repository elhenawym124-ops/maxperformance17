import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import type { Product, Variant } from '../../shared/contract';
import { findByCode, physicalKey } from '../lib/catalog';

const RECEIPT = /^[A-Z0-9]{1,8}-\d{6}-\d{6}$/;

/** Where the scanner types. It keeps the focus whenever nothing else is being typed into. */
export function SearchBox({ products, results, query, active, onQuery, onFound, onReceipt, onUnknown }: {
  products: Map<string, Product>; results: Product[]; query: string;
  /** False while a dialog is open. */
  active: boolean;
  /** One of our own receipts was scanned. */
  onReceipt: (receiptNumber: string) => void;
  onQuery: (text: string) => void; onFound: (product: Product, variant: Variant | null) => void; onUnknown: (code: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const scanned = useRef('');

  useEffect(() => {
    if (!active) return undefined;
    const focus = () => input.current?.focus();
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof HTMLInputElement)) focus();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'F2') return;
      event.preventDefault();
      focus();
    };
    focus();
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // Otherwise this same key press also clicks the button of the dialog it opens.
      event.preventDefault();
      const text = event.currentTarget.value;
      const match = findByCode(products.values(), text) ?? findByCode(products.values(), scanned.current);
      const receipt = [text, scanned.current].map((code) => code.trim().toUpperCase()).find((code) => RECEIPT.test(code));
      scanned.current = '';
      if (match) {
        onQuery('');
        onFound(match.product, match.variant);
      } else if (receipt) {
        onQuery('');
        onReceipt(receipt);
      } else if (results.length === 1) {
        onQuery('');
        onFound(results[0], null);
      } else if (text) onUnknown(text);
    } else if (event.key === 'Backspace') scanned.current = '';
    else if (!event.ctrlKey && !event.altKey) scanned.current += physicalKey(event.nativeEvent);
  };

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" />
      <input ref={input} type="text" aria-label="بحث أو باركود" placeholder="اسم أو باركود" autoComplete="off" value={query}
        onChange={(event) => {
          onQuery(event.target.value);
          if (!event.target.value) scanned.current = '';
        }}
        onKeyDown={onKeyDown} className="h-10 w-full rounded-lg border bg-background ps-9 pe-3 text-sm focus:border-petrol focus:outline-none" />
    </div>
  );
}
