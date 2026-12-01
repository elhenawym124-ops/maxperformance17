import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import ProductCard from '../../components/ProductCard';
import { clearCatalogFilters } from '../../utils/catalogFilters';
import { buildStorefrontPath } from '../../utils/paths';
import type { ProductGridController } from './useProductGridController';

export interface FarmisonProductGridProps {
  controller: ProductGridController;
}

export const FarmisonProductGrid: React.FC<FarmisonProductGridProps> = ({ controller }) => {
  const location = useLocation();
  const {
    theme,
    settings,
    isShopPage,
    hideHeader,
    heading,
    filteredProducts,
    shopProductCardStyleOverrides,
    resolveGridCardImageLoading,
    resolveGridCardImageFetchPriority,
    emptyStateTitle,
    emptyStateDescription,
    setSearchParams,
    clearButtonText,
  } = controller;

  const isRtl = theme.direction === 'rtl';
  const shouldReverse = settings?.['reverseOrder'] === true;
  const displayProducts = shouldReverse ? [...filteredProducts].reverse() : filteredProducts;
  const ctaLink =
    typeof settings?.['ctaLink'] === 'string' && settings['ctaLink'].trim()
      ? settings['ctaLink'].trim()
      : '/shop';
  const ctaText =
    typeof settings?.['ctaText'] === 'string' && settings['ctaText'].trim()
      ? settings['ctaText'].trim()
      : isRtl
        ? 'عرض الكل'
        : 'View all';

  return (
    <section
      dir={theme.direction}
      className="w-full bg-[#F9F9F8] py-10 text-[#1C2B45] md:py-12"
    >
      <div className="mx-auto max-w-[1360px] px-5 md:px-10">
        {!hideHeader ? (
          <div className="mb-6 flex items-baseline justify-between gap-4">
            <h2 className="font-heading text-xl font-bold text-[#1C2B45] md:text-2xl">
              {heading}
            </h2>
            {!isShopPage ? (
              <Link
                to={buildStorefrontPath(location.pathname, ctaLink, location.search)}
                className="border-b border-transparent text-sm text-[#1C2B45] transition-colors hover:border-[#945D5E] hover:text-[#945D5E]"
              >
                {ctaText}
              </Link>
            ) : null}
          </div>
        ) : null}

        {displayProducts.length > 0 ? (
          <div
            className={`grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 ${
              displayProducts.length <= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
            }`}
          >
            {displayProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                variant="farmison-minimal"
                styleOverrides={shopProductCardStyleOverrides}
                quickViewLabel={settings?.['quickViewLabel'] as string}
                addToWishlistLabel={settings?.['addToWishlistLabel'] as string}
                imageLoading={resolveGridCardImageLoading(index)}
                imageFetchPriority={resolveGridCardImageFetchPriority(index)}
              />
            ))}
          </div>
        ) : (
          <div className="border border-[#E6E2D8] bg-white px-6 py-14 text-center">
            <h3 className="font-heading text-xl font-bold text-[#1C2B45]">{emptyStateTitle}</h3>
            <p className="mx-auto mt-2 max-w-sm text-sm text-[#465368]">{emptyStateDescription}</p>
            <button
              type="button"
              onClick={() => setSearchParams((prev) => clearCatalogFilters(prev))}
              className="mt-5 bg-[#945D5E] px-6 py-2.5 text-xs font-bold text-[#F9F9F8] hover:bg-[#A1696A]"
            >
              {clearButtonText}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
