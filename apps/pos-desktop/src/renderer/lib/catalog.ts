import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Product, Variant } from '../../shared/contract';
import { latinDigits } from '../../shared/money';
import { isShopCode, shopCode } from '../../shared/labels';
import { call, messageOf } from './bridge';

const REFRESH_MS = 60_000;
/** Asks again for the last half minute: a change can be saved a little after the time it carries. */
const OVERLAP_MS = 30_000;

export interface Catalog {
  products: Map<string, Product>;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** Every product at start, then only what changed. */
export function useCatalog(): Catalog {
  const [products, setProducts] = useState<Map<string, Product>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const since = useRef<string>();
  const running = useRef<Promise<void>>();

  const refresh = useCallback(() => {
    running.current ??= (async () => {
      try {
        const changes: Product[] = [];
        let cursor: string | undefined;
        let startedAt: string | undefined;
        do {
          const page = await call(window.cashier.catalog({ cursor, since: since.current }));
          startedAt ??= page.serverTime;
          changes.push(...page.products);
          cursor = page.nextCursor ?? undefined;
        } while (cursor);
        since.current = new Date(new Date(startedAt).getTime() - OVERLAP_MS).toISOString();
        if (changes.length) {
          setProducts((current) => {
            const next = new Map(current);
            for (const product of changes) {
              if (product.removed) next.delete(product.id);
              else next.set(product.id, product);
            }
            return next;
          });
        }
        setError(null);
      } catch (err) {
        setError(messageOf(err));
      } finally {
        setLoading(false);
        running.current = undefined;
      }
    })();
    return running.current;
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return useMemo(() => ({ products, loading, error, refresh }), [products, loading, error, refresh]);
}

const normalize = (text: string) =>
  latinDigits(text).trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

export interface Match {
  product: Product;
  variant: Variant | null;
}

/** The product, or the exact size, a barcode or SKU belongs to, or the code we printed on its label. A size's own code wins. */
export function findByCode(all: Iterable<Product>, code: string): Match | null {
  const products = [...all];
  const wanted = normalize(code);
  if (!wanted) return null;
  const is = (value: string | null) => Boolean(value) && normalize(value as string) === wanted;
  let byProduct: Match | null = null;
  for (const product of products) {
    const variant = product.variants.find((row) => is(row.barcode) || is(row.sku));
    if (variant) return { product, variant };
    if (!byProduct && (is(product.barcode) || is(product.sku))) byProduct = { product, variant: null };
  }
  if (byProduct || !isShopCode(wanted)) return byProduct;
  for (const product of products) {
    const variant = product.variants.find((row) => shopCode(row.id) === wanted);
    if (variant || shopCode(product.id) === wanted) return { product, variant: variant ?? null };
  }
  return null;
}

export function searchProducts(products: Iterable<Product>, query: string, categoryId: string | null): Product[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return [...products].filter((product) => {
    if (categoryId && product.category?.id !== categoryId) return false;
    if (!words.length) return true;
    const text = normalize([product.name, product.sku, product.barcode, ...product.variants.flatMap((row) => [row.sku, row.barcode])]
      .filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  });
}

/**
 * A scanner types like a keyboard. With Windows set to Arabic its letters arrive as Arabic
 * ones, so the physical keys are kept too: "KeyA" is A whatever the language.
 */
export function physicalKey(event: { code: string; shiftKey: boolean }): string {
  const { code } = event;
  if (/^Key[A-Z]$/.test(code)) return event.shiftKey ? code[3] : code[3].toLowerCase();
  if (/^(Digit|Numpad)\d$/.test(code)) return code.slice(-1);
  return { Minus: event.shiftKey ? '_' : '-', NumpadSubtract: '-', Slash: '/', Period: '.', NumpadDecimal: '.' }[code] ?? '';
}
