import React, { useMemo, useState } from 'react';

export interface TargetProduct {
  id: string;
  name: string;
  category?: { id: string; name: string } | null;
}

interface ModifierTargetsProps {
  products: TargetProduct[];
  categoryIds: string[];
  productIds: string[];
  onChange: (next: { categoryIds: string[]; productIds: string[] }) => void;
}

const toggle = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((row) => row !== id) : [...ids, id];

const chip = (on: boolean) =>
  `px-2.5 py-1.5 text-xs rounded-lg border transition-colors active:scale-[0.97] ${
    on
      ? 'bg-primary text-primary-foreground border-primary'
      : 'bg-background border-border/70 text-foreground hover:bg-muted/40'
  }`;

/** Which products ask for this group. Nothing chosen = all of them. */
export const ModifierTargets: React.FC<ModifierTargetsProps> = ({
  products,
  categoryIds,
  productIds,
  onChange,
}) => {
  const [query, setQuery] = useState('');
  const categories = useMemo(() => {
    const found = new Map<string, string>();
    products.forEach(({ category }) => category && found.set(category.id, category.name));
    return [...found];
  }, [products]);
  const wanted = query.trim().toLowerCase();
  const listed = products.filter((product) =>
    wanted ? product.name.toLowerCase().includes(wanted) : productIds.includes(product.id),
  );
  const all = !categoryIds.length && !productIds.length;

  return (
    <div className="space-y-2 pt-2 border-t border-border/60">
      <span className="block text-xs font-bold text-foreground">تظهر مع</span>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={all}
          className={chip(all)}
          onClick={() => onChange({ categoryIds: [], productIds: [] })}
        >
          كل المنتجات
        </button>
        {categories.map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={categoryIds.includes(id)}
            className={chip(categoryIds.includes(id))}
            onClick={() => onChange({ categoryIds: toggle(categoryIds, id), productIds })}
          >
            {name}
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="إضافة منتج محدد"
        placeholder="إضافة منتج محدد"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full px-3 py-2 text-xs rounded-xl bg-muted/30 border border-border/70 text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
      />
      {listed.length > 0 && (
        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
          {listed.slice(0, 30).map((product) => (
            <button
              key={product.id}
              type="button"
              aria-pressed={productIds.includes(product.id)}
              className={chip(productIds.includes(product.id))}
              onClick={() => onChange({ categoryIds, productIds: toggle(productIds, product.id) })}
            >
              {product.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
