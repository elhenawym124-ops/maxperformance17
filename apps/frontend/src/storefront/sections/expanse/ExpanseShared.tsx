import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import { useStorefrontLocale } from '../../i18n/useStorefrontLocale';
import type { Product } from '../../hooks/useProducts';
import type { ExpanseBilingual } from './expanseContent';
import { expanseCopy } from './expanseContent';

export type ExpanseIconName =
  | 'search'
  | 'user'
  | 'cart'
  | 'chevron'
  | 'chevron-left'
  | 'chevron-right'
  | 'menu'
  | 'close'
  | 'globe'
  | 'returns'
  | 'leaf'
  | 'truck'
  | 'pin'
  | 'lock'
  | 'spark'
  | 'box';

const ICON_PATHS: Record<ExpanseIconName, React.ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20.5 20.5-4.2-4.2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.4" />
      <path d="M4.8 20c.8-3.5 3.6-5.4 7.2-5.4s6.4 1.9 7.2 5.4" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2l2.4 10.2a1.6 1.6 0 0 0 1.55 1.25h8.4a1.6 1.6 0 0 0 1.55-1.2L20.5 7.5H6" />
      <circle cx="9.5" cy="19.4" r="1.1" />
      <circle cx="17.6" cy="19.4" r="1.1" />
    </>
  ),
  chevron: <path d="m5 7.5 7 7 7-7" />,
  'chevron-left': <path d="m14.5 5-7 7 7 7" />,
  'chevron-right': <path d="m9.5 5 7 7-7 7" />,
  menu: (
    <>
      <path d="M3 6h18" />
      <path d="M3 12h18" />
      <path d="M3 18h18" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 9h17M3.5 15h17" />
      <path d="M12 3c2.2 2.5 3.2 5.5 3.2 9S14.2 18.5 12 21c-2.2-2.5-3.2-5.5-3.2-9S9.8 5.5 12 3Z" />
    </>
  ),
  returns: (
    <>
      <path d="M4 9h13a4 4 0 0 1 0 8H9" />
      <path d="m8 5-4 4 4 4" />
    </>
  ),
  leaf: (
    <>
      <path d="M20 4c-8.5.2-14 4.3-14 11a5 5 0 0 0 5 5c6.6 0 8.8-6.8 9-16Z" />
      <path d="M4 21c1.5-4.5 4.5-7.5 9-9.5" />
    </>
  ),
  truck: (
    <>
      <path d="M3 6h11v11H3z" />
      <path d="M14 10h4l3 3v4h-7z" />
      <circle cx="7" cy="19" r="1.4" />
      <circle cx="17.5" cy="19" r="1.4" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s6.5-5.2 6.5-10.5A6.5 6.5 0 0 0 5.5 10.5C5.5 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.3" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="1.6" />
      <path d="M8 10V7.8a4 4 0 0 1 8 0V10" />
    </>
  ),
  spark: (
    <>
      <path d="M12 3.5 13.6 9l5.4 1.6-5.4 1.6L12 17.7l-1.6-5.5L5 10.6 10.4 9 12 3.5Z" />
      <path d="M19 17.5 19.7 20l2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.5Z" />
    </>
  ),
  box: (
    <>
      <path d="m12 3 8 4.3v9.4L12 21l-8-4.3V7.3L12 3Z" />
      <path d="m4.4 7.6 7.6 4 7.6-4M12 11.6V21" />
    </>
  ),
};

export const ExpanseIcon: React.FC<{
  name: ExpanseIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}> = ({ name, size = 20, strokeWidth = 1.6, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {ICON_PATHS[name]}
  </svg>
);

export const useExpanseLocale = () => {
  const { locale, isRtl } = useStorefrontLocale();
  return { locale, isRtl };
};

export const ExpansePrice: React.FC<{
  value: number;
  compareValue?: number | null;
  locale: 'ar' | 'en';
  className?: string;
}> = ({ value, compareValue, locale, className }) => {
  const amount = Number.isFinite(Number(value)) ? Number(value) : 0;
  const whole = Math.floor(amount);
  const fraction = Math.round((amount - whole) * 100);
  const hasFraction = fraction > 0;
  const compare = Number(compareValue || 0);
  return (
    <span className={className}>
      <span className="ex-price-value">
        {locale === 'en' ? (
          <>
            <span className="ex-currency">EGP&nbsp;</span>
            {whole}
            {hasFraction ? <sup>{String(fraction).padStart(2, '0')}</sup> : null}
          </>
        ) : (
          <>
            {whole}
            {hasFraction ? <sup>{String(fraction).padStart(2, '0')}</sup> : null}
            <span className="ex-currency">ج.م</span>
          </>
        )}
      </span>
      {compare > amount ? (
        <span className="ex-price-compare">
          {locale === 'en' ? 'EGP ' : ''}
          {compare.toLocaleString(locale === 'en' ? 'en-US' : 'ar-EG')}
          {locale === 'ar' ? ' ج.م' : ''}
        </span>
      ) : null}
    </span>
  );
};

export const ExpanseSectionHead: React.FC<{
  title: string;
  cta?: string;
  href?: string;
}> = ({ title, cta, href }) => {
  const location = useLocation();
  if (!cta || !href) {
    return (
      <div className="ex-section-head">
        <h2 className="ex-section-title">{title}</h2>
      </div>
    );
  }
  return (
    <div className="ex-section-head">
      <h2 className="ex-section-title">{title}</h2>
      <Link
        className="ex-section-link"
        to={buildStorefrontPath(location.pathname, href, location.search)}
      >
        {cta}
      </Link>
    </div>
  );
};

export const getExpanseVendor = (product: Product): string => {
  const candidate = (product as Record<string, unknown>).vendor
    || (product as Record<string, unknown>).brand
    || (product as Record<string, unknown>).brandName;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  return product.category?.name || '';
};

export const isExpanseSoldOut = (product: Product): boolean => {
  const record = product as Record<string, unknown>;
  if (record.available === false) return true;
  if (record.isAvailable === false) return true;
  if (record.stock === 0) return true;
  if (record.inventoryQuantity === 0) return true;
  return false;
};

export const ExpanseProductCard: React.FC<{
  product: Product;
  locale: 'ar' | 'en';
  soldOutLabel: string;
}> = ({ product, locale, soldOutLabel }) => {
  const location = useLocation();
  const image = product.images?.[0] || product.mainImage || '';
  const href = `/product/${encodeURIComponent(product.slug || product.id)}`;
  const soldOut = isExpanseSoldOut(product);
  const compare = Number((product as Record<string, unknown>).comparePrice || 0);
  const variantCount = Array.isArray(product.variants) ? product.variants.length : 0;
  return (
    <Link
      className="ex-product-card"
      to={buildStorefrontPath(location.pathname, href, location.search)}
    >
      <div className="ex-product-media">
        {image ? (
          <img src={image} alt={product.name} loading="lazy" decoding="async" />
        ) : (
          <div style={{ width: '100%', height: '100%', background: '#f4f1ef' }} />
        )}
        {soldOut ? <span className="ex-product-tag">{soldOutLabel}</span> : null}
      </div>
      <div className="ex-product-meta">
        <span className="ex-product-title">{product.name}</span>
        {getExpanseVendor(product) ? (
          <span className="ex-product-vendor">{getExpanseVendor(product)}</span>
        ) : null}
        <span className="ex-product-price">
          {variantCount > 1 ? (
            <span className="ex-from">{locale === 'ar' ? 'يبدأ من' : 'from'} </span>
          ) : null}
          <ExpansePrice value={product.price} compareValue={compare} locale={locale} />
        </span>
      </div>
    </Link>
  );
};

export const pickProductsBySlug = (
  products: Product[],
  slugs: string[],
  fallbackCount: number,
): Product[] => {
  if (!products.length) return [];
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const picked = slugs
    .map((slug) => bySlug.get(slug))
    .filter((product): product is Product => Boolean(product));
  if (picked.length >= Math.min(slugs.length, 3)) return picked;
  const seen = new Set(picked.map((product) => product.id));
  for (const product of products) {
    if (picked.length >= fallbackCount) break;
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    picked.push(product);
  }
  return picked.slice(0, fallbackCount);
};

export const expanseText = (
  copy: ExpanseBilingual | undefined,
  locale: 'ar' | 'en',
): string => expanseCopy(copy, locale);
