import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import { formatStorefrontCurrency } from '../../utils/currency';
import type { Product } from '../../hooks/useProducts';

interface BabyShopProductCardProps {
  product: Product;
  currency: string;
  className?: string;
}

const resolveImage = (product: Product): string => {
  const mainValue = (product as Record<string, unknown>)['mainImage'];
  const main = typeof mainValue === 'string' ? mainValue.trim() : '';
  if (main) return main;
  const images = Array.isArray(product.images) ? product.images : [];
  return images.find((image) => typeof image === 'string' && image.trim()) || '';
};

export const BabyShopProductCard: React.FC<BabyShopProductCardProps> = ({
  product,
  currency,
  className = '',
}) => {
  const location = useLocation();
  const image = resolveImage(product);
  const categoryName =
    (product.category && typeof product.category.name === 'string'
      ? product.category.name
      : '') || 'مستلزمات البيبي';
  const comparePrice =
    typeof product.comparePrice === 'number' && product.comparePrice > product.price
      ? product.comparePrice
      : 0;
  const hasDiscount = comparePrice > 0;
  const discountPercent = hasDiscount
    ? Math.round(((comparePrice - product.price) / comparePrice) * 100)
    : 0;

  return (
    <Link
      to={buildStorefrontPath(
        location.pathname,
        `/product/${product.slug || product.id}`,
        location.search,
      )}
      className={`baby-shop-product group block text-center ${className}`}
    >
      <span className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-[1.35rem] bg-white transition-transform duration-500 group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_-30px_rgba(62,62,62,0.5)]">
        {image ? (
          <img
            src={image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-contain p-4 transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <span className="text-xs text-[var(--baby-muted)]">صورة قريبًا</span>
        )}
        {hasDiscount ? (
          <span className="absolute end-3 top-3 rounded-full bg-[var(--baby-pink)] px-2.5 py-1 text-[10px] font-extrabold text-white">
            -{discountPercent}%
          </span>
        ) : null}
      </span>

      <span className="mt-4 block text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--baby-muted)]">
        {categoryName}
      </span>
      <span className="mt-1 block line-clamp-2 min-h-[2.6rem] text-[13px] font-bold leading-5 text-[var(--baby-ink)] transition-colors group-hover:text-[var(--baby-mint-deep)]">
        {product.name}
      </span>
      <span className="mt-1 flex items-center justify-center gap-2 text-[12px] font-semibold text-[var(--baby-ink)]">
        <span className={hasDiscount ? 'text-[var(--baby-price)]' : ''}>
          {formatStorefrontCurrency(product.price, currency)}
        </span>
        {hasDiscount ? (
          <span className="text-[11px] font-normal text-[var(--baby-muted)] line-through">
            {formatStorefrontCurrency(comparePrice, currency)}
          </span>
        ) : null}
      </span>
    </Link>
  );
};

export default BabyShopProductCard;
