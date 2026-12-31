import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ProductCard from '../../components/ProductCard';
import { clearCatalogFilters } from '../../utils/catalogFilters';
import { buildStorefrontPath } from '../../utils/paths';
import type { ProductGridController } from './useProductGridController';

export interface ButcherAtelierProductGridProps {
  controller: ProductGridController;
}

export const ButcherAtelierProductGrid: React.FC<ButcherAtelierProductGridProps> = ({ controller }) => {
  const location = useLocation();
  const {
    theme,
    settings,
    isShopPage,
    activeCategoryLabel,
    activeSearchTerm,
    activeFilterCount,
    hideHeader,
    heading,
    resultsCount,
    productsFoundLabel,
    filteredProducts,
    gridClass,
    resolvedCardVariant,
    shopProductCardStyleOverrides,
    resolveGridCardImageLoading,
    resolveGridCardImageFetchPriority,
    emptyStateTitle,
    emptyStateDescription,
    setSearchParams,
    clearButtonText,
  } = controller;

  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
      bgToken.includes('98%') ||
      bgToken.includes('95%') ||
      bgToken === '0 0% 100%',
  );

  const isRtl = theme?.direction === 'rtl';
  const isOrganicButchery = theme?.id === 'tpl-065-qassab-noir';

  const butcherSubtitle =
    typeof settings?.['subtitle'] === 'string' && settings['subtitle'].trim()
      ? settings['subtitle'].trim()
      : isShopPage
        ? isRtl
          ? 'كتالوج تقطيعات طازجة مصمم لسهولة الاختيار: صورة واضحة، وزن دقيق، وتجهيز بالطلب.'
          : 'Fresh pasture-fed cuts prepared to order with transparent weight and vacuum packaging.'
        : isLight
          ? isRtl
            ? 'لحوم بلدية عضوية 100% من مزارع مفتوحة، مقطعة طازجة يومياً ومغلفة فاكيوم.'
            : '100% certified organic grass-fed meat, cut fresh to order every day.'
          : 'اختيارات سوداء الهوية تبرز القطعية والجودة بدل شبكة كروت متجر عادية.';

  const atelierStats = [
    activeCategoryLabel,
    activeSearchTerm ? (isRtl ? `بحث: ${activeSearchTerm}` : `Search: ${activeSearchTerm}`) : '',
    activeFilterCount > 0
      ? isRtl
        ? `${activeFilterCount} فلاتر`
        : `${activeFilterCount} filters`
      : isLight
        ? isRtl
          ? 'تقطيع طازج بالطلب'
          : 'Cut fresh to order'
        : 'Black label cuts',
  ].filter(Boolean);

  const [carouselOffset, setCarouselOffset] = useState(0);

  if (isLight) {
    const eyebrow =
      typeof settings?.['eyebrow'] === 'string' && settings['eyebrow'].trim()
        ? settings['eyebrow'].trim()
        : '';
    const shouldReverse = settings?.['reverseOrder'] === true;
    const baseProducts = shouldReverse ? [...filteredProducts].reverse() : filteredProducts;
    const displayedProducts =
      baseProducts.length > 1 && carouselOffset !== 0
        ? baseProducts.map(
            (_, idx) =>
              baseProducts[((idx + carouselOffset) % baseProducts.length + baseProducts.length) % baseProducts.length]!,
          )
        : baseProducts;
    const surface = isOrganicButchery && settings?.['surface'] === 'paper' ? 'bg-white' : 'bg-[#f3efe7]';
    return (
      <section className={`relative w-full border-y border-[#e7e2d7] ${surface} text-[#1c1c1c] ${isOrganicButchery ? 'py-9' : 'py-10 md:py-14'}`}>
        <div className={`mx-auto ${isOrganicButchery ? 'max-w-[1268px] px-4 md:px-0' : 'max-w-[1440px] px-6 md:px-10'}`}>
          {!hideHeader ? (
            <div className={`flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${isOrganicButchery ? 'mb-10' : 'mb-8'}`}>
              <div className="space-y-1.5 text-start">
                {eyebrow ? (
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#a67c52]">
                    {eyebrow}
                  </p>
                ) : null}
                <h2 className={`font-heading text-2xl leading-[1.08] text-[#1c1c1c] ${isOrganicButchery ? 'font-semibold md:text-[38px]' : 'font-bold leading-tight md:text-[36px]'}`} style={isOrganicButchery ? { fontWeight: 600 } : undefined}>
                  {heading}
                </h2>
                <p className="max-w-3xl text-sm text-[#524e48]">
                  {butcherSubtitle}
                </p>
              </div>
              {!isShopPage ? (
                <Link
                  to={buildStorefrontPath(
                    location.pathname,
                    typeof settings?.['ctaLink'] === 'string' && settings['ctaLink'].trim()
                      ? settings['ctaLink'].trim()
                      : '/shop',
                    location.search,
                  )}
                  className={`inline-flex shrink-0 items-center justify-center rounded-none bg-[#4a5338] px-7 font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#586344] ${isOrganicButchery ? 'h-12 text-[13px]' : 'h-11 text-xs'}`}
                >
                  {typeof settings?.['ctaText'] === 'string' && settings['ctaText'].trim()
                    ? settings['ctaText'].trim()
                    : isRtl
                      ? 'تسوق الكل ←'
                      : 'SHOP ALL >'}
                </Link>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-none bg-[#4a5338] px-4 py-2 text-xs font-bold text-white">
                    {resultsCount} {productsFoundLabel}
                  </span>
                </div>
              )}
            </div>
          ) : null}

          {displayedProducts.length > 0 ? (
            <div className="relative">
              {!isShopPage && displayedProducts.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setCarouselOffset((prev) => prev - 1)}
                    aria-label={isRtl ? 'المنتجات السابقة' : 'Previous products'}
                    className="hidden xl:flex absolute -end-5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#dfd9cc] bg-white text-[#524e48] shadow-sm transition-colors hover:border-[#4a5338] hover:text-[#1c1c1c]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarouselOffset((prev) => prev + 1)}
                    aria-label={isRtl ? 'المنتجات التالية' : 'Next products'}
                    className="hidden xl:flex absolute -start-5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#dfd9cc] bg-white text-[#524e48] shadow-sm transition-colors hover:border-[#4a5338] hover:text-[#1c1c1c]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              ) : null}
              <div className={gridClass}>
                {displayedProducts.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    variant={resolvedCardVariant}
                    styleOverrides={shopProductCardStyleOverrides}
                    quickViewLabel={settings?.['quickViewLabel'] as string}
                    addToWishlistLabel={settings?.['addToWishlistLabel'] as string}
                    imageLoading={resolveGridCardImageLoading(index)}
                    imageFetchPriority={resolveGridCardImageFetchPriority(index)}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-[2px] border border-[#e5e1d8] bg-white px-6 py-16 text-center">
              <h3 className="mb-2 font-heading text-2xl font-bold text-[#1c1c1c]">
                {emptyStateTitle}
              </h3>
              <p className="mx-auto mb-6 max-w-sm text-sm leading-7 text-[#524e48]">
                {emptyStateDescription}
              </p>
              <button
                onClick={() => setSearchParams((prev) => clearCatalogFilters(prev))}
                className="rounded-[2px] bg-[#3a462f] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#4a583b]"
              >
                {clearButtonText}
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="relative overflow-hidden bg-[#080706] py-12 text-[#f4ead8] md:py-16">
      <div className="pointer-events-none absolute inset-0 opacity-[0.24] [background-image:linear-gradient(90deg,rgba(255,255,255,0.06)_0_1px,transparent_1px_92px),linear-gradient(180deg,rgba(255,255,255,0.04)_0_1px,transparent_1px_72px)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[linear-gradient(180deg,rgba(103,20,29,0.22),transparent)]" />
      <div className="container relative z-10 px-4 md:px-6">
        {!hideHeader ? (
          <div className="mb-8 border-y border-[#37312c] py-5 md:mb-10">
            <div className="grid gap-5 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:items-end">
              <div className="space-y-3">
                <span className="inline-flex border border-[#8b6b3e] bg-[#15110f] px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.28em] text-[#d7b674]">
                  {isShopPage ? 'CUT INDEX' : 'BLACK LABEL'}
                </span>
                <h2 className="font-heading text-[2.25rem] font-black leading-[1.02] text-[#fff7e8] md:text-[3.4rem]">
                  {heading}
                </h2>
              </div>
              <div className="space-y-4 lg:border-s lg:border-[#37312c] lg:ps-6">
                <p className="max-w-2xl text-sm leading-7 text-[#b7ab9c] md:text-base">
                  {butcherSubtitle}
                </p>
                <div className="flex flex-wrap gap-2">
                  <span className="border border-[#8f1d2b] bg-[#5f1118] px-4 py-2 text-sm font-black text-[#fff4dc]">
                    {resultsCount} {productsFoundLabel}
                  </span>
                  {atelierStats.map((item) => (
                    <span
                      key={item}
                      className="border border-[#37312c] bg-[#15110f] px-4 py-2 text-sm font-bold text-[#d6cbbb]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {filteredProducts.length > 0 ? (
          <div className={gridClass}>
            {filteredProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                variant={resolvedCardVariant}
                styleOverrides={shopProductCardStyleOverrides}
                quickViewLabel={settings?.['quickViewLabel'] as string}
                addToWishlistLabel={settings?.['addToWishlistLabel'] as string}
                imageLoading={resolveGridCardImageLoading(index)}
                imageFetchPriority={resolveGridCardImageFetchPriority(index)}
              />
            ))}
          </div>
        ) : (
          <div className="border border-[#37312c] bg-[#0b0908] px-6 py-20 text-center">
            <div className="mx-auto mb-5 h-px max-w-xs bg-[linear-gradient(90deg,transparent,#8b6b3e,transparent)]" />
            <h3 className="mb-3 font-heading text-2xl font-black text-[#fff7e8]">
              {emptyStateTitle}
            </h3>
            <p className="mx-auto mb-8 max-w-sm text-sm leading-7 text-[#b7ab9c]">
              {emptyStateDescription}
            </p>
            <button
              onClick={() => setSearchParams((prev) => clearCatalogFilters(prev))}
              className="border border-[#8f1d2b] bg-[#5f1118] px-6 py-3 text-sm font-black text-[#fff4dc] transition-colors hover:bg-[#7a131d]"
            >
              {clearButtonText}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default ButcherAtelierProductGrid;
