import React, { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import { useCategories } from '../../hooks/useCategories';

type SortValue = 'default' | 'newest' | 'price-asc' | 'price-desc' | 'popularity';

const SORT_OPTIONS: Array<{ value: SortValue; label: string }> = [
  { value: 'default', label: 'الترتيب الافتراضي' },
  { value: 'newest', label: 'الأحدث' },
  { value: 'price-asc', label: 'السعر: من الأقل للأعلى' },
  { value: 'price-desc', label: 'السعر: من الأعلى للأقل' },
  { value: 'popularity', label: 'الأكثر شعبية' },
];

const resolveSortValue = (params: URLSearchParams): SortValue => {
  const sortBy = params.get('sortBy');
  const sortOrder = params.get('sortOrder');
  if (sortBy === 'createdAt' && sortOrder === 'desc') return 'newest';
  if (sortBy === 'price' && sortOrder === 'asc') return 'price-asc';
  if (sortBy === 'price' && sortOrder === 'desc') return 'price-desc';
  if (sortBy === 'popularity') return 'popularity';
  return 'default';
};

export const BabyShopShopHeader: React.FC = () => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories } = useCategories();
  const [filterOpen, setFilterOpen] = useState(false);
  const sortValue = resolveSortValue(searchParams);

  const updateSort = (value: SortValue) => {
    const next = new URLSearchParams(searchParams);
    next.delete('sortBy');
    next.delete('sortOrder');
    if (value === 'newest') {
      next.set('sortBy', 'createdAt');
      next.set('sortOrder', 'desc');
    } else if (value === 'price-asc') {
      next.set('sortBy', 'price');
      next.set('sortOrder', 'asc');
    } else if (value === 'price-desc') {
      next.set('sortBy', 'price');
      next.set('sortOrder', 'desc');
    } else if (value === 'popularity') {
      next.set('sortBy', 'popularity');
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <section className="w-full bg-white pt-5">
      <div className="mx-auto w-full max-w-[1170px] px-5 md:px-6">
        <nav
          aria-label="مسار التنقل"
          className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--baby-muted)]"
        >
          <Link to={buildStorefrontPath(location.pathname, '/', location.search)} className="hover:text-[var(--baby-mint-deep)]">
            الرئيسية
          </Link>
          <span aria-hidden="true">›</span>
          <Link to={buildStorefrontPath(location.pathname, '/shop', location.search)} className="hover:text-[var(--baby-mint-deep)]">
            المتجر
          </Link>
        </nav>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-[#eeeeee] py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setFilterOpen((current) => !current)}
              aria-expanded={filterOpen}
              className="inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--baby-ink)] hover:text-[var(--baby-mint-deep)]"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              الفلاتر
            </button>

            <label className="sr-only" htmlFor="baby-shop-sort">
              الترتيب
            </label>
            <select
              id="baby-shop-sort"
              value={sortValue}
              onChange={(event) => updateSort(event.target.value as SortValue)}
              className="h-9 min-w-[190px] border border-[#dddddd] bg-white px-3 text-[12px] text-[var(--baby-ink)] outline-none focus:border-[var(--baby-mint)]"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <span className="hidden items-center gap-2 sm:flex" aria-hidden="true">
              <span className="inline-flex h-8 w-8 items-center justify-center border border-[var(--baby-mint)] text-[var(--baby-mint-deep)]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center border border-[#dddddd] text-[var(--baby-muted)]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </span>
            </span>
          </div>

          <label className="inline-flex items-center gap-2 text-[12px] text-[var(--baby-muted)]">
            عرض
            <select
              aria-label="عدد المنتجات في الصفحة"
              defaultValue="12"
              className="h-9 border border-[#dddddd] bg-white px-3 text-[12px] text-[var(--baby-ink)] outline-none focus:border-[var(--baby-mint)]"
            >
              <option value="12">12</option>
              <option value="24">24</option>
              <option value="36">36</option>
            </select>
          </label>
        </div>

        {filterOpen ? (
          <div className="mt-3 border border-[#eeeeee] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-bold text-[var(--baby-ink)]">الفئة</p>
              <Link
                to={buildStorefrontPath(location.pathname, '/shop', location.search)}
                onClick={() => setFilterOpen(false)}
                className="text-[11px] font-semibold text-[var(--baby-mint-deep)] underline underline-offset-4"
              >
                مسح الفلاتر
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to={buildStorefrontPath(location.pathname, '/shop', location.search)}
                onClick={() => setFilterOpen(false)}
                className="inline-flex min-h-8 items-center border border-[var(--baby-line)] px-3 text-[11px] font-semibold text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]"
              >
                كل المنتجات
              </Link>
              {categories.map((category) => (
                <Link
                  key={category.id}
                  to={buildStorefrontPath(
                    location.pathname,
                    `/shop?category=${encodeURIComponent(category.slug)}`,
                    location.search,
                  )}
                  onClick={() => setFilterOpen(false)}
                  className="inline-flex min-h-8 items-center border border-[var(--baby-line)] px-3 text-[11px] font-semibold text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]"
                >
                  {category.name}
                </Link>
              ))}
            </div>

            <p className="mt-4 text-[12px] font-bold text-[var(--baby-ink)]">السعر</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                { label: 'أقل من 500 ج.م', query: 'minPrice=0&maxPrice=500' },
                { label: '500 - 1500 ج.م', query: 'minPrice=500&maxPrice=1500' },
                { label: '1500 - 3000 ج.م', query: 'minPrice=1500&maxPrice=3000' },
                { label: 'أكثر من 3000 ج.م', query: 'minPrice=3000' },
              ].map((price) => (
                <Link
                  key={price.label}
                  to={buildStorefrontPath(location.pathname, `/shop?${price.query}`, location.search)}
                  onClick={() => setFilterOpen(false)}
                  className="inline-flex min-h-8 items-center border border-[var(--baby-line)] px-3 text-[11px] font-semibold text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]"
                >
                  {price.label}
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default BabyShopShopHeader;
