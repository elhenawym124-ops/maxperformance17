import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useCategories } from '../../hooks/useCategories';
import { useStorefrontLocale } from '../../i18n/useStorefrontLocale';
import { buildStorefrontPath } from '../../utils/paths';
import {
  ExpanseProductCard,
  getExpanseVendor,
  isExpanseSoldOut,
} from './ExpanseShared';
import { EXPANSE_SECTION_COPY, expanseCopy } from './expanseContent';
import './expanse.css';

const SORT_OPTIONS = [
  { value: 'featured', ar: 'المميزة', en: 'Featured' },
  { value: 'best', ar: 'الأكثر مبيعاً', en: 'Best selling' },
  { value: 'az', ar: 'أبجدياً، أ - ي', en: 'Alphabetically, A-Z' },
  { value: 'za', ar: 'أبجدياً، ي - أ', en: 'Alphabetically, Z-A' },
  { value: 'price-asc', ar: 'السعر، من الأقل للأعلى', en: 'Price, low to high' },
  { value: 'price-desc', ar: 'السعر، من الأعلى للأقل', en: 'Price, high to low' },
  { value: 'new', ar: 'التاريخ، من الأحدث للأقدم', en: 'Date, new to old' },
];

const ExpanseShop: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { locale } = useStorefrontLocale();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const categoryParam = params.get('category') || '';
  const searchParam = params.get('search') || '';
  const { products } = useProducts({
    category: categoryParam || undefined,
    search: searchParam || undefined,
    limit: 60,
  });
  const { categories } = useCategories();
  const [vendor, setVendor] = useState('');
  const [availability, setAvailability] = useState<'all' | 'in' | 'out'>('all');
  const [sortBy, setSortBy] = useState('featured');
  const [visibleCount, setVisibleCount] = useState(24);

  const copy = (key: keyof typeof EXPANSE_SECTION_COPY) =>
    expanseCopy(EXPANSE_SECTION_COPY[key], locale);

  const categoryName = useMemo(() => {
    if (searchParam) {
      return locale === 'en' ? `Results for “${searchParam}”` : `نتائج البحث عن «${searchParam}»`;
    }
    if (categoryParam) {
      const match = categories.find(
        (category) => category.id === categoryParam || category.slug === categoryParam,
      );
      if (match) {
        return locale === 'en'
          ? match.nameEn || match.name
          : match.name;
      }
      return categoryParam;
    }
    return locale === 'en' ? 'All Home & Furniture' : 'كل الأثاث والديكور';
  }, [categoryParam, searchParam, categories, locale]);

  const vendors = useMemo(() => {
    const set = new Set<string>();
    products.forEach((product) => {
      const name = getExpanseVendor(product);
      if (name) set.add(name);
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    let list = [...products];
    if (vendor) {
      list = list.filter((product) => getExpanseVendor(product) === vendor);
    }
    if (availability === 'in') {
      list = list.filter((product) => !isExpanseSoldOut(product));
    }
    if (availability === 'out') {
      list = list.filter((product) => isExpanseSoldOut(product));
    }
    switch (sortBy) {
      case 'az':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'za':
        list.sort((a, b) => b.name.localeCompare(a.name));
        break;
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        list.sort((a, b) => b.price - a.price);
        break;
      case 'new':
        list.sort(
          (a, b) =>
            Date.parse(String((b as Record<string, unknown>).createdAt || 0))
            - Date.parse(String((a as Record<string, unknown>).createdAt || 0)),
        );
        break;
      default:
        break;
    }
    return list;
  }, [products, vendor, availability, sortBy]);

  const visible = filtered.slice(0, visibleCount);
  const activeCategory = categoryParam;

  const categoryLink = (value: string) => {
    const next = new URLSearchParams(location.search);
    if (!value || value === activeCategory) {
      next.delete('category');
    } else {
      next.set('category', value);
    }
    next.delete('search');
    return buildStorefrontPath(location.pathname, `/shop${next.toString() ? `?${next.toString()}` : ''}`, location.search);
  };

  return (
    <div className="expanse-theme ex-shop" dir={locale === 'en' ? 'ltr' : 'rtl'}>
      <div className="ex-container">
        <div className="ex-shop-page-head">
          <h1 className="ex-shop-title">{categoryName}</h1>
          <div className="ex-shop-toolbar">
            <span className="ex-shop-count">
              {filtered.length} {locale === 'en' ? 'products' : 'منتج'}
            </span>
            <label className="ex-shop-sort">
              <span>{locale === 'en' ? 'Sort' : 'ترتيب'}</span>
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {locale === 'en' ? option.en : option.ar}
                  </option>
                ))}
              </select>
            </label>
            <div className="ex-shop-view-icons" aria-hidden="true">
              <span />
              <span className="is-active" />
              <span />
            </div>
          </div>
        </div>

        <div className="ex-shop-layout">
          <aside className="ex-shop-sidebar">
            <div className="ex-filter-block">
              <div className="ex-filter-title">
                <span>{locale === 'en' ? 'Product type' : 'نوع المنتج'}</span>
                <span>⌃</span>
              </div>
              <div className="ex-filter-list">
                <Link
                  className={`ex-filter-option ${!activeCategory ? 'is-active' : ''}`}
                  to={categoryLink('')}
                >
                  <span className="ex-filter-check" />
                  {locale === 'en' ? 'All products' : 'كل المنتجات'}
                </Link>
                {categories.map((category) => {
                  const value = category.slug || category.id;
                  const label = locale === 'en' ? category.nameEn || category.name : category.name;
                  return (
                    <Link
                      key={category.id}
                      className={`ex-filter-option ${activeCategory === value ? 'is-active' : ''}`}
                      to={categoryLink(value)}
                    >
                      <span className="ex-filter-check" />
                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {vendors.length > 1 ? (
              <div className="ex-filter-block">
                <div className="ex-filter-title">
                  <span>{locale === 'en' ? 'Brand' : 'البراند'}</span>
                  <span>⌃</span>
                </div>
                <div className="ex-filter-list">
                  <button
                    type="button"
                    className={`ex-filter-option ${!vendor ? 'is-active' : ''}`}
                    onClick={() => setVendor('')}
                  >
                    <span className="ex-filter-check" />
                    {locale === 'en' ? 'All brands' : 'كل البراندات'}
                  </button>
                  {vendors.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className={`ex-filter-option ${vendor === name ? 'is-active' : ''}`}
                      onClick={() => setVendor(vendor === name ? '' : name)}
                    >
                      <span className="ex-filter-check" />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="ex-filter-block">
              <div className="ex-filter-title">
                <span>{locale === 'en' ? 'Availability' : 'التوفر'}</span>
                <span>⌃</span>
              </div>
              <div className="ex-filter-list">
                <button
                  type="button"
                  className={`ex-filter-option ${availability === 'all' ? 'is-active' : ''}`}
                  onClick={() => setAvailability('all')}
                >
                  <span className="ex-filter-check" />
                  {locale === 'en' ? 'All' : 'الكل'}
                </button>
                <button
                  type="button"
                  className={`ex-filter-option ${availability === 'in' ? 'is-active' : ''}`}
                  onClick={() => setAvailability('in')}
                >
                  <span className="ex-filter-check" />
                  {locale === 'en' ? 'In stock' : 'متوفر'}
                </button>
                <button
                  type="button"
                  className={`ex-filter-option ${availability === 'out' ? 'is-active' : ''}`}
                  onClick={() => setAvailability('out')}
                >
                  <span className="ex-filter-check" />
                  {locale === 'en' ? 'Out of stock' : 'غير متوفر'}
                </button>
              </div>
            </div>
          </aside>

          <div className="ex-shop-results">
            {visible.length ? (
              <>
                <div className="ex-shop-grid">
                  {visible.map((product) => (
                    <ExpanseProductCard
                      key={product.id}
                      product={product}
                      locale={locale}
                      soldOutLabel={copy('soldOut')}
                    />
                  ))}
                </div>
                {filtered.length > visible.length ? (
                  <div className="ex-shop-more">
                    <button
                      type="button"
                      className="ex-btn"
                      onClick={() => setVisibleCount((count) => count + 24)}
                    >
                      {locale === 'en' ? 'Load more' : 'عرض المزيد'}
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="ex-shop-empty">
                <h2>{locale === 'en' ? 'No products found' : 'مفيش منتجات مطابقة'}</h2>
                <p>
                  {locale === 'en'
                    ? 'Try another category or clear your filters.'
                    : 'جرّب تصنيف تاني أو امسح الفلاتر.'}
                </p>
                <button
                  type="button"
                  className="ex-btn"
                  onClick={() => {
                    setVendor('');
                    setAvailability('all');
                    navigate(
                      buildStorefrontPath(location.pathname, '/shop', location.search),
                    );
                  }}
                >
                  {locale === 'en' ? 'View all products' : 'شوف كل المنتجات'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpanseShop;
