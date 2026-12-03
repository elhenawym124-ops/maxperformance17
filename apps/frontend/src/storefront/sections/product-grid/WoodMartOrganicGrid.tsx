import React, { useMemo, useRef, useState } from 'react';
import ProductCard from '../../components/ProductCard';
import { clearCatalogFilters } from '../../utils/catalogFilters';
import type { ProductGridController } from './useProductGridController';

/**
 * Shared WoodMart Organic section header:
 * centered title + iconic green leaf horizontal divider + muted subtitle.
 */
export const WoodMartOrganicSectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  eyebrow?: string;
}> = ({ title, subtitle, eyebrow }) => (
  <div className="mx-auto mb-10 max-w-2xl text-center">
    {eyebrow ? (
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#83AC2B]">
        {eyebrow}
      </p>
    ) : null}
    <h2 className="font-heading text-[26px] font-bold leading-tight text-[#242424] md:text-[32px]">
      {title}
    </h2>

    {eyebrow ? null : (
      <>
        {/* Decorative Green Leaf Divider matching WoodMart Organic */}
        <div className="mx-auto my-3.5 flex items-center justify-center gap-3" aria-hidden="true">
          <span className="h-px w-16 bg-[#E6E6E6]" />
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            className="shrink-0 text-[#83AC2B]"
          >
            <path
              d="M12 20V10"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M12 12C12 7.5 15.8 4 20.5 3.5C20 8.5 16.5 12 12 12Z"
              fill="currentColor"
            />
            <path
              d="M12 15C12 10.8 8.8 8 4 7.5C4.5 12 7.8 15 12 15Z"
              fill="currentColor"
              fillOpacity="0.72"
            />
          </svg>
          <span className="h-px w-16 bg-[#E6E6E6]" />
        </div>
      </>
    )}

    {subtitle ? (
      <p className={`text-[14px] leading-6 text-[#767676] md:text-[15px] ${eyebrow ? 'mt-1.5' : ''}`}>
        {subtitle}
      </p>
    ) : null}
  </div>
);

interface OrganicTabItem {
  key: string;
  label: string;
  icon: 'ice-cream' | 'fruit-tea' | 'fruit-jam' | 'juice' | 'powder';
  keywords: string[];
}

const DEFAULT_ORGANIC_TABS_AR: OrganicTabItem[] = [
  {
    key: 'ice-cream',
    label: 'آيس كريم فواكه',
    icon: 'ice-cream',
    keywords: ['ice-cream', 'sorbet', 'آيس كريم', 'تفاح', 'فواكه'],
  },
  {
    key: 'fruit-tea',
    label: 'شاي فواكه',
    icon: 'fruit-tea',
    keywords: ['fruit-tea', 'tea', 'شاي', 'كركديه', 'بابونج', 'حمضيات'],
  },
  {
    key: 'fruit-jam',
    label: 'مربى طبيعية',
    icon: 'fruit-jam',
    keywords: ['fruit-jam', 'jam', 'مربى', 'توت', 'فراولة'],
  },
  {
    key: 'juice',
    label: 'عصائر طازجة',
    icon: 'juice',
    keywords: ['juice', 'smoothie', 'عصير', 'عصائر', 'مشروب', 'برتقال', 'كيوي'],
  },
  {
    key: 'powder',
    label: 'بودرة سوبرفود',
    icon: 'powder',
    keywords: ['powder', 'superfood', 'بودرة', 'سوبرفود', 'مجففة', 'مورينجا'],
  },
];

const DEFAULT_ORGANIC_TABS_EN: OrganicTabItem[] = [
  { key: 'ice-cream', label: 'ICE CREAM', icon: 'ice-cream', keywords: ['ice-cream', 'sorbet', 'apple'] },
  { key: 'fruit-tea', label: 'FRUIT TEA', icon: 'fruit-tea', keywords: ['fruit-tea', 'tea', 'chamomile'] },
  { key: 'fruit-jam', label: 'FRUIT JAM', icon: 'fruit-jam', keywords: ['fruit-jam', 'jam', 'berry'] },
  { key: 'juice', label: 'JUICE', icon: 'juice', keywords: ['juice', 'drink', 'orange'] },
  { key: 'powder', label: 'POWDER', icon: 'powder', keywords: ['powder', 'superfood', 'dried'] },
];

const renderTabIcon = (icon: OrganicTabItem['icon']) => {
  switch (icon) {
    case 'ice-cream':
      return (
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22 7 11h10l-5 11Z" />
          <path d="M7 11a5 5 0 0 1 10 0" />
          <path d="M9.5 6.5a3 3 0 0 1 5 0" />
        </svg>
      );
    case 'fruit-tea':
      return (
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <path d="M6 2v3M10 2v3M14 2v3" />
        </svg>
      );
    case 'fruit-jam':
      return (
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="7" width="12" height="14" rx="2" />
          <path d="M5 4h14v3H5Z" />
          <path d="M9 13h6" />
        </svg>
      );
    case 'juice':
      return (
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2h8l-1 5H9L8 2Z" />
          <path d="M7 7h10l-1 14H8L7 7Z" />
          <circle cx="12" cy="14" r="2.2" />
        </svg>
      );
    case 'powder':
    default:
      return (
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13a8 8 0 0 0 16 0Z" />
          <path d="M8 13c1-3 3-4 4-4s3 1 4 4" />
          <path d="M9 21h6" />
        </svg>
      );
  }
};

/**
 * Section 3: 4x2 Featured Products Grid matching WoodMart Organic.
 */
export const WoodMartOrganicGrid: React.FC<{
  controller: ProductGridController;
}> = ({ controller }) => {
  const {
    theme,
    settings,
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
  const isMultiDepartment =
    theme.id === 'tpl-002-marketplace-multi-women-fashion';
  const subtitle =
    typeof settings?.['subtitle'] === 'string' && settings['subtitle'].trim()
      ? settings['subtitle'].trim()
      : isRtl
        ? 'مختارات عضوية طازجة يومياً خالية من المواد الحافظة والسكريات المضافة'
        : 'Fresh hand-picked organic products crafted without artificial additives.';

  const limit =
    typeof settings?.limit === 'number' && settings.limit > 0
      ? settings.limit
      : 8;
  const displayProducts = filteredProducts.slice(0, limit);
  const eyebrow =
    typeof settings?.['eyebrow'] === 'string' && settings['eyebrow'].trim()
      ? settings['eyebrow'].trim()
      : undefined;
  const columns =
    typeof settings?.['columns'] === 'number' ? settings['columns'] : 4;
  const gridColsClass =
    columns === 3
      ? 'md:grid-cols-3'
      : columns === 5
        ? 'md:grid-cols-3 lg:grid-cols-5'
        : 'md:grid-cols-3 lg:grid-cols-4';

  return (
    <section
      dir={theme.direction}
      data-testid="woodmart-organic-featured-grid"
      className={`w-full bg-white ${isMultiDepartment ? 'py-9 md:py-11' : 'py-12 md:py-16'}`}
    >
      <div
        className={`mx-auto px-4 md:px-6 ${
          isMultiDepartment
            ? columns === 5
              ? 'max-w-[1140px]'
              : 'max-w-[1016px]'
            : 'max-w-[1222px]'
        }`}
      >
        <WoodMartOrganicSectionHeader title={heading} subtitle={subtitle} eyebrow={eyebrow} />

        {displayProducts.length > 0 ? (
          <div className={`grid grid-cols-2 gap-x-4 gap-y-8 lg:gap-x-6 ${gridColsClass}`}>
            {displayProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                variant="woodmart-organic"
                styleOverrides={shopProductCardStyleOverrides}
                quickViewLabel={settings?.['quickViewLabel'] as string}
                addToWishlistLabel={settings?.['addToWishlistLabel'] as string}
                imageLoading={resolveGridCardImageLoading(index)}
                imageFetchPriority={resolveGridCardImageFetchPriority(index)}
              />
            ))}
          </div>
        ) : (
          <div className="border border-[#E6E6E6] bg-[#FAFAFA] px-6 py-14 text-center">
            <h3 className="font-heading text-xl font-bold text-[#242424]">
              {emptyStateTitle}
            </h3>
            <p className="mx-auto mt-2 max-w-sm text-sm text-[#767676]">
              {emptyStateDescription}
            </p>
            <button
              type="button"
              onClick={() => setSearchParams((prev) => clearCatalogFilters(prev))}
              className="mt-5 rounded-[35px] bg-[#83AC2B] px-7 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#779C27]"
            >
              {clearButtonText}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

/**
 * Section 5: "Our Products" 5-tab interactive category carousel (5-column desktop)
 * matching WoodMart Organic's tabbed product showcase.
 */
export const WoodMartOrganicTabsCarousel: React.FC<{
  controller: ProductGridController;
}> = ({ controller }) => {
  const {
    theme,
    settings,
    heading,
    filteredProducts,
    shopProductCardStyleOverrides,
    resolveGridCardImageLoading,
    resolveGridCardImageFetchPriority,
  } = controller;

  const isRtl = theme.direction === 'rtl';
  const tabs = isRtl ? DEFAULT_ORGANIC_TABS_AR : DEFAULT_ORGANIC_TABS_EN;
  const [activeTabKey, setActiveTabKey] = useState<string>(tabs[0]!.key);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const subtitle =
    typeof settings?.['subtitle'] === 'string' && settings['subtitle'].trim()
      ? settings['subtitle'].trim()
      : isRtl
        ? 'تصفح تشكيلة منتجاتنا العضوية حسب الفئة — جودة مضمونة ومذاق طبيعي أصيل'
        : 'Browse our curated organic range by category — pure flavor and natural nutrition.';

  const activeTabIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeTabKey),
  );
  const activeTab = tabs[activeTabIndex] || tabs[0]!;

  const tabProducts = useMemo(() => {
    const all = filteredProducts || [];
    if (all.length === 0) return [];

    // 1. Direct category slug / keyword match
    const matched = all.filter((product) => {
      const catSlug = String(
        product.category?.slug || product.categoryId || '',
      ).toLowerCase();
      const catName = String(product.category?.name || '').toLowerCase();
      const tags = Array.isArray((product as any).tags)
        ? ((product as any).tags as string[]).join(' ').toLowerCase()
        : '';
      const haystack = `${catSlug} ${catName} ${product.name.toLowerCase()} ${tags}`;
      return activeTab.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
    });

    // If we have enough direct matches, fill up to 5-6 items cleanly so carousel feels full
    if (matched.length >= 5) {
      return matched.slice(0, 8);
    }
    if (matched.length > 0) {
      const seen = new Set(matched.map((p) => p.id));
      const extras = all.filter((p) => !seen.has(p.id));
      return [...matched, ...extras].slice(0, Math.min(all.length, 6));
    }

    // Fallback: rotate array based on activeTabIndex so every tab on any store shows a distinct order
    const shift = (activeTabIndex * 2) % all.length;
    return [...all.slice(shift), ...all.slice(0, shift)].slice(0, Math.min(all.length, 6));
  }, [filteredProducts, activeTab, activeTabIndex]);

  const scrollTrack = (direction: number) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth * 0.65, 260);
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <section
      dir={theme.direction}
      data-testid="woodmart-organic-tabs-carousel"
      className="relative w-full overflow-hidden bg-white py-12 md:py-16"
    >
      {/* Subtle Decorative Edge Foliage Accents matching WoodMart Organic */}
      <div
        className="pointer-events-none absolute -start-12 top-16 h-48 w-48 rounded-full bg-[#83AC2B]/[0.05] blur-2xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -end-12 bottom-12 h-56 w-56 rounded-full bg-[#FBBC34]/[0.07] blur-2xl"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 md:px-8">
        <WoodMartOrganicSectionHeader title={heading} subtitle={subtitle} />

        {/* 5 Icon+Label Category Tabs with #83AC2B Active Underline (no full-width line) */}
        <div
          role="tablist"
          aria-label={heading}
          className="mb-10 flex flex-wrap items-center justify-center gap-5 sm:gap-9 md:gap-12"
        >
          {tabs.map((tab) => {
            const isActive = tab.key === activeTab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTabKey(tab.key);
                  trackRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                }}
                className={`group flex flex-col items-center gap-2 border-b-2 px-1 pb-2 text-[13px] font-bold transition-all duration-200 ${
                  isActive
                    ? 'border-[#83AC2B] text-[#242424]'
                    : 'border-transparent text-[#555555] hover:text-[#242424]'
                }`}
              >
                <span
                  className={`transition-colors ${
                    isActive
                      ? 'text-[#83AC2B]'
                      : 'text-[#888888] group-hover:text-[#83AC2B]'
                  }`}
                >
                  {renderTabIcon(tab.icon)}
                </span>
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 5-Column Horizontal Product Carousel with Minimal Edge Chevrons */}
        <div className="relative px-0 md:px-7">
          <button
            type="button"
            onClick={() => scrollTrack(isRtl ? 1 : -1)}
            aria-label={isRtl ? 'المنتجات السابقة' : 'Previous products'}
            className="absolute start-0 top-[36%] z-20 hidden h-9 w-9 items-center justify-center text-[#888888] transition-colors hover:text-[#242424] md:inline-flex"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={isRtl ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} />
            </svg>
          </button>

          <div
            ref={trackRef}
            className="grid auto-cols-[calc(50%-8px)] grid-flow-col gap-4 overflow-x-auto pb-4 scroll-smooth sm:auto-cols-[calc(33.333%-11px)] lg:auto-cols-[calc(20%-16px)] lg:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {tabProducts.map((product, index) => (
              <div key={`${activeTab.key}-${product.id}`} className="min-w-0">
                <ProductCard
                  product={product}
                  variant="woodmart-organic"
                  styleOverrides={shopProductCardStyleOverrides}
                  quickViewLabel={settings?.['quickViewLabel'] as string}
                  addToWishlistLabel={settings?.['addToWishlistLabel'] as string}
                  imageLoading={resolveGridCardImageLoading(index)}
                  imageFetchPriority={resolveGridCardImageFetchPriority(index)}
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => scrollTrack(isRtl ? -1 : 1)}
            aria-label={isRtl ? 'المنتجات التالية' : 'Next products'}
            className="absolute end-0 top-[36%] z-20 hidden h-9 w-9 items-center justify-center text-[#888888] transition-colors hover:text-[#242424] md:inline-flex"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={isRtl ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
};
