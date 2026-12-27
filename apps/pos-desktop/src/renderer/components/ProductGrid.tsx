import { useMemo } from 'react';
import type { Product } from '../../shared/contract';
import { money } from '../../shared/money';
import { stockOf } from '../lib/cart';
import type { Catalog } from '../lib/catalog';
import { ErrorText } from './ui';

/** Drawing thousands of cards would make every key press slow; the search narrows them down. */
const SHOWN = 80;

function imageUrl(product: Product, serverUrl: string): string | null {
  if (!product.mainImage) return null;
  try {
    return new URL(product.mainImage, serverUrl).href;
  } catch {
    return null;
  }
}

export function ProductGrid({ catalog, results, categoryId, onCategory, onPick, serverUrl }: {
  catalog: Catalog; results: Product[]; categoryId: string | null; onCategory: (id: string | null) => void;
  onPick: (product: Product) => void; serverUrl: string;
}) {
  const categories = useMemo(() => {
    const found = new Map<string, string>();
    for (const { category } of catalog.products.values()) if (category) found.set(category.id, category.name);
    return [...found];
  }, [catalog.products]);

  return (
    <>
      {categories.length > 1 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2">
          {[[null, 'الكل'] as const, ...categories].map(([id, name]) => (
            <button key={id ?? 'all'} type="button" aria-pressed={categoryId === id} onClick={() => onCategory(id)}
              className={`h-8 shrink-0 rounded-md px-3 text-[13px] ${categoryId === id ? 'bg-petrol text-on-petrol' : 'hover:bg-muted'}`}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {catalog.error && <ErrorText>{catalog.error}</ErrorText>}
        {catalog.loading && <p className="p-8 text-center text-sm text-muted-foreground">جارٍ تحميل المنتجات…</p>}
        {!catalog.loading && !catalog.error && !results.length && <p className="p-8 text-center text-sm text-muted-foreground">مفيش منتجات</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
          {results.slice(0, SHOWN).map((product) => {
            const stock = product.variants.length ? null : stockOf(product, null);
            const image = imageUrl(product, serverUrl);
            return (
              <button key={product.id} type="button" onClick={() => onPick(product)}
                className="flex flex-col rounded-lg border bg-card p-2 text-start transition hover:border-petrol active:scale-[0.97]">
                {image && <img src={image} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded-md bg-muted object-cover" />}
                <span className="line-clamp-2 min-h-10 text-[13px] leading-5">{product.name}</span>
                <span className="mt-1 flex w-full items-baseline justify-between">
                  <span className="font-mono text-sm font-medium">{money(product.price)}</span>
                  {stock !== null && (
                    <span className={`font-mono text-xs ${stock > 0 ? 'text-muted-foreground' : 'text-destructive'}`}>{stock}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {results.length > SHOWN && (
          <p className="p-4 text-center text-[13px] text-muted-foreground">
            <span className="font-mono">{SHOWN}</span> من <span className="font-mono">{results.length}</span>
          </p>
        )}
      </div>
    </>
  );
}
