import React from 'react';
import { Link } from 'react-router-dom';
import type { ProductGridController } from './useProductGridController';
import { BabyShopProductCard } from '../babyshop/BabyShopProductCard';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';

export const BabyShopGrid: React.FC<{ controller: ProductGridController }> = ({ controller }) => {
  const { settings } = useStorefrontSettings();
  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    'EGP';
  const pages = controller.pagination?.pages || 0;
  const page = controller.pagination?.page || 1;

  return (
    <section className="relative w-full overflow-hidden bg-white pb-14 pt-6 md:pb-16">
      <div className="baby-shop-confetti-shop pointer-events-none absolute inset-y-0 start-0 w-10 md:w-20" aria-hidden="true" />
      <div className="baby-shop-confetti-shop pointer-events-none absolute inset-y-0 end-0 w-10 md:w-20" aria-hidden="true" />

      <div className={controller.containerClassName}>
        {controller.hideHeader ? null : (
          <div className="mb-6 flex flex-col items-start justify-between gap-3 md:flex-row md:items-end">
            <div>
              {controller.sectionEyebrow ? (
                <p className="baby-shop-eyebrow text-[var(--baby-mint-deep)]">
                  {controller.sectionEyebrow}
                </p>
              ) : null}
              <h2 className="baby-shop-display mt-1 text-[clamp(1.6rem,3.4vw,2.4rem)] text-[var(--baby-ink)]">
                {controller.heading}
              </h2>
            </div>
            <p className="text-[12px] font-medium text-[var(--baby-muted)]">
              {controller.resultsCount} منتج
            </p>
          </div>
        )}

        {controller.filteredProducts.length ? (
          <>
            <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 md:gap-x-7 xl:grid-cols-4">
              {controller.filteredProducts.map((product) => (
                <BabyShopProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>

            {pages > 1 ? (
              <nav className="mt-10 flex flex-wrap items-center justify-center gap-2" aria-label="ترقيم الصفحات">
                {page > 1 ? (
                  <Link
                    to={controller.buildPageUrl(page - 1)}
                    className="inline-flex h-10 items-center justify-center rounded-full border border-[var(--baby-line)] px-5 text-xs font-semibold text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]"
                  >
                    السابق
                  </Link>
                ) : null}
                {Array.from({ length: pages })
                  .slice(Math.max(0, page - 3), Math.max(0, page - 3) + 5)
                  .map((_, index) => {
                    const pageNumber = Math.max(1, page - 2) + index;
                    if (pageNumber > pages) return null;
                    return (
                      <Link
                        key={`baby-page-${pageNumber}`}
                        to={controller.buildPageUrl(pageNumber)}
                        aria-current={pageNumber === page}
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold ${
                          pageNumber === page
                            ? 'bg-[var(--baby-mint)] text-white'
                            : 'border border-[var(--baby-line)] text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]'
                        }`}
                      >
                        {pageNumber}
                      </Link>
                    );
                  })}
                {page < pages ? (
                  <Link
                    to={controller.buildPageUrl(page + 1)}
                    className="inline-flex h-10 items-center justify-center rounded-full border border-[var(--baby-line)] px-5 text-xs font-semibold text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]"
                  >
                    التالي
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        ) : (
          <div className={controller.emptyStateClassName}>
            <p className="text-lg font-bold text-[var(--baby-ink)]">{controller.emptyStateTitle}</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--baby-muted)]">
              {controller.emptyStateDescription}
            </p>
            <Link
              to={controller.sectionCtaHref || '/shop'}
              className="mt-5 inline-flex min-h-10 items-center justify-center rounded-full bg-[var(--baby-mint)] px-6 text-xs font-bold text-white"
            >
              {controller.clearButtonText}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
};

export default BabyShopGrid;
