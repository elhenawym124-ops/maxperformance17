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
    product.category && typeof product.category.name === 'string'
      ? product.category.name
      : 'مستلزمات البيبي';

  return (
    <Link
      to={buildStorefrontPath(
        location.pathname,
        `/product/${product.slug || product.id}`,
        location.search,
      )}
      className={`baby-shop-product group block text-center ${className}`}
    >
      <span className="relative block aspect-square w-full overflow-hidden bg-white">
        {image ? (
          <img
            src={image}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-xs text-[var(--baby-muted)]">
            صورة قريبًا
          </span>
        )}
      </span>

      <span className="mt-5 block text-[12px] leading-5 text-[var(--baby-muted)]">
        {categoryName}
      </span>
      <span className="mt-0.5 block line-clamp-2 min-h-[2.5rem] text-[13px] font-bold leading-5 text-[var(--baby-ink)] transition-colors group-hover:text-[var(--baby-mint-deep)]">
        {product.name}
      </span>
      <span className="mt-1 block text-[12px] font-normal text-[var(--baby-muted)]">
        {formatStorefrontCurrency(product.price, currency)}
      </span>
    </Link>
  );
};

export default BabyShopProductCard;
