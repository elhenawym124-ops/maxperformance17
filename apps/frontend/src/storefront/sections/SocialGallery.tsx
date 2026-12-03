import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { useProducts } from '../hooks/useProducts';
import { useStorefrontSettings } from '../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../utils/currency';
import { buildStorefrontPath } from '../utils/paths';
import { buildOptimizedStorefrontImageUrl, getPrimaryProductImage } from '../utils/productImages';

interface SocialGalleryProps {
  section?: { variant?: string };
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    handle?: string;
    images?: string[] | string;
    newTitle?: string;
    featuredTitle?: string;
    saleTitle?: string;
    instagramTitle?: string;
  };
}

const SOCIAL_VARIANTS = new Set([
  'standard',
  'grid',
  'marquee',
  'woodmart-organic-lists-instagram',
]);

const normalizeVariant = (value: unknown): string => {
  const normalizedValue = String(value || '').trim().toLowerCase();
  return SOCIAL_VARIANTS.has(normalizedValue) ? normalizedValue : 'standard';
};

const DEFAULT_IMAGES = [
  '/assets/themes/soft-graceful/soft-graceful--defaults--47f164fdd70cd02bbb66b1dcb7c26a2fba4828af.jpg',
  '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle_45382.png',
  '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle_45379.png',
  '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle_45380.png',
  '/assets/themes/soft-graceful/soft-graceful--defaults--181d35ac45c081698fb605a0ea26ecd2e95158dc.jpg',
  '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle_45446.png',
];

const parseImages = (value: SocialGalleryProps['settings'] extends undefined ? never : unknown): string[] => {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return [];
  }
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
};

const WoodMartOrganicListsAndInstagram: React.FC<{
  settings?: SocialGalleryProps['settings'];
  resolvedImages: string[];
  socialHandleHref: string;
}> = ({ settings, resolvedImages, socialHandleHref }) => {
  const { theme } = useStorefrontTheme();
  const location = useLocation();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const { products: liveProducts } = useProducts({ limit: 12 });

  const isRtl = theme.direction === 'rtl';
  const currency =
    storefrontSettings?.storefront?.settings?.currency ||
    storefrontSettings?.company?.currency ||
    'EGP';

  const listAll = liveProducts || [];
  const newList = listAll.slice(0, 3);
  const featuredList = listAll.slice(3, 6).length > 0 ? listAll.slice(3, 6) : listAll.slice(0, 3);
  const onSalePool = listAll.filter((p) => Number(p.comparePrice || 0) > Number(p.price || 0));
  const saleList = (onSalePool.length >= 3 ? onSalePool.slice(6, 9).length > 0 ? onSalePool.slice(6, 9) : onSalePool : listAll).slice(0, 3);

  const igTiles = resolvedImages.slice(0, 9);

  const productColumns = [
    {
      heading: settings?.newTitle || (isRtl ? 'وصل حديثاً' : 'NEW PRODUCTS'),
      items: newList,
    },
    {
      heading: settings?.featuredTitle || (isRtl ? 'المنتجات المميزة' : 'FEATURED'),
      items: featuredList,
    },
    {
      heading: settings?.saleTitle || (isRtl ? 'عروض وتخفيضات' : 'ON SALE'),
      items: saleList,
    },
  ];

  return (
    <section
      dir={theme.direction}
      data-testid="woodmart-organic-lists-instagram"
      className="w-full bg-white py-14 md:py-16"
    >
      <div className="mx-auto max-w-[1222px] px-4 md:px-6">
        <div className="grid grid-cols-1 gap-9 sm:grid-cols-2 lg:grid-cols-4 lg:gap-7">
          {productColumns.map((col, colIdx) => (
            <div key={`${col.heading}-${colIdx}`} className="text-start">
              <h3 className="font-heading text-[16px] font-bold text-[#333333]">
                {col.heading}
              </h3>
              <div className="mt-2 mb-5 h-[2px] w-9 bg-[#83AC2B]" />

              <div className="divide-y divide-[#878787]/15">
                {col.items.map((prod) => {
                  const href = buildStorefrontPath(
                    location.pathname,
                    `/product/${prod.slug || prod.id}`,
                    location.search,
                  );
                  const imgSrc = getPrimaryProductImage(prod);
                  const price = Number(prod.price) || 0;
                  const compare = Number(prod.comparePrice) || 0;

                  return (
                    <Link
                      key={`${colIdx}-${prod.id}`}
                      to={href}
                      className="group flex items-center gap-3.5 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="h-[68px] w-[68px] shrink-0 overflow-hidden bg-[#F8F8F8]">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={prod.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-heading text-[13px] font-semibold leading-5 text-[#333333] transition-colors group-hover:text-[#83AC2B]">
                          {prod.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[13px] font-bold tabular-nums">
                          <span className="text-[#83AC2B]">
                            {formatStorefrontCurrency(price, currency)}
                          </span>
                          {compare > price ? (
                            <span className="text-[11px] font-normal text-[#A5A5A5] line-through">
                              {formatStorefrontCurrency(compare, currency)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="text-start">
            <h3 className="font-heading text-[16px] font-bold text-[#333333]">
              {settings?.instagramTitle || (isRtl ? 'إنستغرام' : 'INSTAGRAM')}
            </h3>
            <div className="mt-2 mb-5 h-[2px] w-9 bg-[#83AC2B]" />

            <div className="grid grid-cols-3 gap-1.5">
              {igTiles.map((src, index) => (
                <a
                  key={`${src}-${index}`}
                  href={socialHandleHref}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Instagram ${index + 1}`}
                  className="group relative aspect-square overflow-hidden bg-[#F8F8F8]"
                >
                  <img
                    src={src}
                    alt={isRtl ? `صورة مزرعة ${index + 1}` : `Instagram photo ${index + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-200 group-hover:bg-black/35 group-hover:opacity-100">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 text-white"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <rect x="3" y="3" width="18" height="18" rx="5" />
                      <circle cx="12" cy="12" r="4" />
                      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                    </svg>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

const SocialGallery: React.FC<SocialGalleryProps> = ({ section, settings }) => {
  const variant = normalizeVariant(section?.variant);
  const badge = settings?.badge || 'Styled By Our Community';
  const title = settings?.title || 'Styled By Our Community';
  const subtitle = settings?.subtitle || 'Instagram · Follow Us';
  const handle = settings?.handle || '@Graceful';
  const images = parseImages(settings?.images);
  const resolvedImages = images.length > 0 ? images : DEFAULT_IMAGES;
  const isMarquee = variant === 'marquee';
  const { theme } = useStorefrontTheme();
  const socialHandleHref = handle.startsWith('@')
    ? `https://instagram.com/${handle.slice(1)}`
    : handle.startsWith('http')
      ? handle
      : `https://instagram.com/${handle}`;

  if (variant === 'woodmart-organic-lists-instagram') {
    return (
      <WoodMartOrganicListsAndInstagram
        settings={settings}
        resolvedImages={resolvedImages}
        socialHandleHref={socialHandleHref}
      />
    );
  }

  const renderTile = (src: string, index: number) => (
    <div key={`${src}-${index}`} className="group relative aspect-square shrink-0 overflow-hidden">
      <img
        src={buildOptimizedStorefrontImageUrl(src, { width: 400 })}
        alt="community"
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/30 group-hover:opacity-100">
        <svg viewBox="0 0 24 24" className="h-8 w-8 text-white" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
        </svg>
      </div>
    </div>
  );

  if (isMarquee) {
    const doubled = [...resolvedImages, ...resolvedImages];
    const isWholesaleHouse =
      theme.id === 'tpl-001-bulk-commerce-women-fashion';
    return (
      <section className={`w-full py-12 md:py-16 ${isWholesaleHouse ? 'bg-[#2233A8] text-white' : 'bg-white'}`}>
        <div className="mb-8 text-center">
          <span
            className={`inline-block border-b pb-2 text-[11px] font-semibold uppercase tracking-[0.3em] ${
              isWholesaleHouse ? 'border-white/40 text-white/80' : 'border-[#e16244] text-[#e16244]'
            }`}
          >
            {badge}
          </span>
          <h2 className={`mt-3 font-heading text-3xl font-semibold md:text-4xl ${isWholesaleHouse ? 'text-white' : 'text-[#171717]'}`}>{title}</h2>
          <p className={`mt-1 text-sm ${isWholesaleHouse ? 'text-white/75' : 'text-[#575757]'}`}>{subtitle}</p>
        </div>
        <style>{`
          .sf-social-track { display: flex; width: max-content; animation: sfSocialScroll 28s linear infinite; }
          .sf-social-track:hover { animation-play-state: paused; }
          @keyframes sfSocialScroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
          @media (prefers-reduced-motion: reduce) { .sf-social-track { animation: none; } }
        `}</style>
        <div className="relative overflow-hidden">
          <div className="sf-social-track gap-3">
            {doubled.map((src, index) => {
              const tile = renderTile(src, index % resolvedImages.length);
              return React.cloneElement(tile as React.ReactElement, { key: `marquee-${index}` });
            })}
            <span className="sr-only">{handle}</span>
          </div>
          {/* Center Instagram card */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <a
              href={socialHandleHref}
              target="_blank"
              rel="noreferrer"
              className="pointer-events-auto flex w-56 flex-col items-center gap-2 rounded-2xl bg-white/95 px-6 py-7 text-center shadow-[0_30px_70px_-30px_rgba(0,0,0,0.4)] backdrop-blur-sm transition-transform duration-300 hover:scale-[1.03]"
            >
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="url(#sfIgGrad)" strokeWidth="1.8" />
                <circle cx="12" cy="12" r="4.2" stroke="url(#sfIgGrad)" strokeWidth="1.8" />
                <circle cx="17.2" cy="6.8" r="1.2" fill="#e1306c" />
                <defs>
                  <linearGradient id="sfIgGrad" x1="3" y1="21" x2="21" y2="3">
                    <stop stopColor="#f9ce34" />
                    <stop offset="0.5" stopColor="#ee2a7b" />
                    <stop offset="1" stopColor="#6228d7" />
                  </linearGradient>
                </defs>
              </svg>
              <p className="text-sm font-bold text-[#171717]">Instagram</p>
              <p className="-mt-1 text-xs text-[#8a8a8a]">Follow Us</p>
              <span className="mt-1 inline-flex rounded-lg bg-[#171717] px-4 py-2 text-[11px] font-semibold text-white">
                {handle}
              </span>
            </a>
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'grid' && theme.id === 'tpl-001-bulk-commerce-women-fashion') {
    return (
      <section className="w-full bg-[#2233A8] py-12 text-white md:py-16">
        <div className="mb-8 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-white/80">{badge}</p>
          <h2 className="mt-2 font-heading text-3xl font-semibold text-white md:text-4xl">{title}</h2>
          <a
            href={socialHandleHref}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex min-h-[24px] items-center text-[13px] text-white/75 hover:text-white"
          >
            {subtitle}
          </a>
        </div>
        <div className="grid grid-cols-2 gap-0 md:grid-cols-5">
          {resolvedImages.slice(0, 5).map((src, index) => (
            <a
              key={`${src}-${index}`}
              href={socialHandleHref}
              target="_blank"
              rel="noreferrer"
              className="group relative block aspect-square overflow-hidden"
            >
              <img
                src={buildOptimizedStorefrontImageUrl(src, { width: 500 })}
                alt="Instagram post"
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </a>
          ))}
        </div>
      </section>
    );
  }

  if (variant === 'grid' && settings?.layout === 'woodmart-instagram') {
    const isMultideptInstagram =
      theme.id === 'tpl-002-marketplace-multi-women-fashion';
    return (
      <section className={`w-full bg-white ${isMultideptInstagram ? 'py-10 md:py-14' : 'py-12 md:py-16'}`}>
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <div className="mb-10 text-center">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#83AC2B]">
              {settings?.badge || 'SEE OUR COLLECTION'}
            </p>
            <h2 className="font-heading text-[26px] font-bold leading-tight text-[#242424] md:text-[32px]">
              {settings?.instagramTitle || title}
            </h2>
            <a
              href={socialHandleHref}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex min-h-[24px] items-center text-[13px] font-semibold uppercase tracking-[0.08em] text-[#767676] transition-colors hover:text-[#83AC2B]"
            >
              {settings?.subtitle || 'FOLLOW US ON INSTAGRAM'}
            </a>
          </div>
          <div className="grid grid-cols-2 gap-0 md:grid-cols-4 lg:grid-cols-7">
            {resolvedImages.slice(0, 7).map((src, index) => (
              <a
                key={`${src}-${index}`}
                href={socialHandleHref}
                target="_blank"
                rel="noreferrer"
                className={`group relative block overflow-hidden ${theme.id === 'tpl-002-marketplace-multi-women-fashion' ? 'aspect-[7/10]' : 'aspect-[3/4]'}`}
              >
                <img
                  src={buildOptimizedStorefrontImageUrl(src, { width: 400 })}
                  alt="Instagram post"
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/30 group-hover:opacity-100">
                  <svg viewBox="0 0 24 24" className="h-7 w-7 text-white" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="3" width="18" height="18" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                  </svg>
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full bg-white py-12 md:py-16">
      <div className="container mx-auto max-w-[176rem] px-5 md:px-10">
        <div className="mb-8 text-center">
          <span className="inline-block border-b border-[#e16244] pb-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-[#e16244]">
            {badge}
          </span>
          <h2 className="mt-3 font-heading text-3xl font-semibold text-[#171717] md:text-4xl">{title}</h2>
          <p className="mt-1 text-sm text-[#575757]">{subtitle}</p>
        </div>
        <div className={`grid gap-3 ${variant === 'grid' ? 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6' : 'flex overflow-x-auto'}`}>
          {resolvedImages.map((src, index) => renderTile(src, index))}
        </div>
      </div>
    </section>
  );
};

export default SocialGallery;
