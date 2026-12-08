import React from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useProducts } from '../hooks/useProducts';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import ProductCard from '../components/ProductCard';
import { buildStorefrontPath } from '../utils/paths';

const CATEGORY_FILTERS = [
  { id: '', label: 'كل الأقسام' },
  { id: 'kitchen', label: 'المطبخ' },
  { id: 'table', label: 'المائدة' },
  { id: 'storage', label: 'التخزين' },
  { id: 'cleaning', label: 'التنظيف' },
];

const SORT_OPTIONS = [
  { id: 'featured', label: 'المميزة أولاً' },
  { id: 'price-asc', label: 'السعر: من الأقل' },
  { id: 'price-desc', label: 'السعر: من الأعلى' },
];

const ShopSkeleton: React.FC = () => (
  <div className="sense-card sense-card--skeleton" aria-hidden="true">
    <div className="sense-card__media" />
    <div className="sense-card__body">
      <span className="sense-skeleton-line sense-skeleton-line--title" />
      <span className="sense-skeleton-line sense-skeleton-line--price" />
    </div>
  </div>
);

export const SenseHavenShop: React.FC = () => {
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);
  const category = searchParams.get('category') || '';
  const sort = searchParams.get('sort') || 'featured';
  const sortOption = SORT_OPTIONS.find((option) => option.id === sort) || SORT_OPTIONS[0];
  const sortBy = sort === 'price-asc' || sort === 'price-desc' ? 'price' : undefined;
  const sortOrder = sort === 'price-desc' ? 'desc' : 'asc';

  const { products, pagination, isLoading } = useProducts({
    limit: 12,
    page,
    category: category || undefined,
    sortBy,
    sortOrder: sortBy ? sortOrder : undefined,
  });

  const toLink = (value: string) => buildStorefrontPath(location.pathname, value, location.search);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next, { replace: true });
  };

  const featuredProduct = products[0];

  const [email, setEmail] = React.useState('');
  const [submitted, setSubmitted] = React.useState(false);
  const handleNewsletterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubmitted(true);
    setEmail('');
  };

  const pageNumbers = Array.from({ length: Math.min(pagination.pages || 1, 5) }, (_, index) => index + 1);

  return (
    <div className="sense-shop">
      <div className="sense-container">
        <header className="sense-shop__head">
          <div>
            <h1 className="sense-shop__title">
              {theme.direction === 'rtl' ? 'كل المنتجات' : 'Products'}
            </h1>
            <p className="sense-shop__count">
              {pagination.total
                ? theme.direction === 'rtl'
                  ? `${pagination.total} قطعة متاحة`
                  : `${pagination.total} products`
                : theme.direction === 'rtl'
                  ? 'منتجات جديدة قريبًا'
                  : 'New pieces coming soon'}
            </p>
          </div>
        </header>

        <div className="sense-shop__toolbar">
          <div className="sense-shop__filters" role="group" aria-label={theme.direction === 'rtl' ? 'تصفية' : 'Filter'}>
            <span className="sense-shop__toolbar-label">
              {theme.direction === 'rtl' ? 'تصفية:' : 'Filter:'}
            </span>
            {CATEGORY_FILTERS.map((filter) => (
              <button
                key={filter.id || 'all'}
                type="button"
                className={`sense-filter-chip${category === filter.id ? ' is-active' : ''}`}
                onClick={() => updateParam('category', filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <label className="sense-shop__sort">
            <span>{theme.direction === 'rtl' ? 'ترتيب حسب:' : 'Sort by:'}</span>
            <select
              value={sort}
              onChange={(event) => updateParam('sort', event.target.value)}
              aria-label={theme.direction === 'rtl' ? 'ترتيب المنتجات' : 'Sort products'}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="sense-shop__grid">
          {isLoading && !products.length
            ? Array.from({ length: 8 }).map((_, index) => <ShopSkeleton key={index} />)
            : products.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  variant="sense"
                  imageLoading={index < 4 ? 'eager' : 'lazy'}
                  imageFetchPriority={index < 4 ? 'high' : 'low'}
                />
              ))}
        </div>

        {pagination.pages > 1 ? (
          <nav className="sense-shop__pagination" aria-label={theme.direction === 'rtl' ? 'صفحات المنتجات' : 'Product pages'}>
            <button
              type="button"
              onClick={() => updateParam('page', String(Math.max(1, page - 1)))}
              disabled={page <= 1}
              aria-label={theme.direction === 'rtl' ? 'السابق' : 'Previous'}
            >
              {theme.direction === 'rtl' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
            {pageNumbers.map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                className={pageNumber === page ? 'is-active' : ''}
                onClick={() => updateParam('page', String(pageNumber))}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              onClick={() => updateParam('page', String(Math.min(pagination.pages, page + 1)))}
              disabled={page >= pagination.pages}
              aria-label={theme.direction === 'rtl' ? 'التالي' : 'Next'}
            >
              {theme.direction === 'rtl' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </button>
          </nav>
        ) : null}

        <section className="sense-shop__favorites">
          <h2 className="sense-shop__favorites-title">
            {theme.direction === 'rtl'
              ? 'مش عارف تبدأ منين؟ اختار من المفضلة.'
              : 'Not sure where to start? Shop our favorites.'}
          </h2>
          <div className="sense-favorites__grid">
            {featuredProduct ? (
              <ProductCard product={featuredProduct} variant="sense-feature" imageLoading="lazy" />
            ) : null}
            <Link to={toLink('/shop?category=table')} className="sense-collection-card">
              <span className="sense-collection-card__eyebrow">
                {theme.direction === 'rtl' ? 'المائدة' : 'Table'}
              </span>
              <span className="sense-collection-card__title">
                {theme.direction === 'rtl' ? 'طقم المائدة' : 'Table setting'}
              </span>
              <span className="sense-collection-card__arrow">
                {theme.direction === 'rtl' ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
              </span>
            </Link>
          </div>
        </section>
      </div>

      <section className="sense-newsletter sense-shop__newsletter">
          <div className="sense-newsletter__inner">
            <h2>{theme.direction === 'rtl' ? 'جديد البيت أول بأول' : 'Get 20% off your first order'}</h2>
            <p>
              {theme.direction === 'rtl'
                ? 'رسالة واحدة في الشهر — لما تنزل مجموعة جديدة بس، مش كل أسبوع.'
                : 'Join our email list for exclusive offers and the latest news.'}
            </p>
            <form className="sense-newsletter__form" onSubmit={handleNewsletterSubmit}>
              <label className="sr-only" htmlFor="sense-shop-newsletter-email">
                {theme.direction === 'rtl' ? 'بريدك الإلكتروني' : 'Email'}
              </label>
              <input
                id="sense-shop-newsletter-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={
                  submitted
                    ? theme.direction === 'rtl'
                      ? 'تم الاشتراك بنجاح'
                      : 'Subscribed'
                    : theme.direction === 'rtl'
                      ? 'بريدك الإلكتروني'
                      : 'Email'
                }
                required
                autoComplete="email"
              />
              <button type="submit" aria-label={theme.direction === 'rtl' ? 'اشترك' : 'Subscribe'}>
                {theme.direction === 'rtl' ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
              </button>
            </form>
          </div>
        </section>
      </div>
  );
};

export default SenseHavenShop;
