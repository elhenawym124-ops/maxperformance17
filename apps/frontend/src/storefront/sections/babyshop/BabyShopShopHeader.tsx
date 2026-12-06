import React from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';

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
              onClick={() => {
                document
                  .querySelector('[data-baby-shop-filters]')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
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
      </div>
    </section>
  );
};

export default BabyShopShopHeader;
