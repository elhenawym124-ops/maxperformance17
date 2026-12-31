import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { buildStorefrontPath } from '../utils/paths';
import { buildOptimizedStorefrontImageUrl, buildResponsiveStorefrontImage } from '../utils/productImages';
import { buildBackgroundMediaStyle, buildMediaObjectStyle } from './elements/mediaObjectFit';

interface OrganicStatItem {
  value: string;
  label: string;
  caption?: string;
}

interface StoryParallaxProps {
  section?: {
    variant?: string;
  };
  settings?: {
    title?: string;
    content?: string;
    badge?: string;
    eyebrow?: string;
    subtitle?: string;
    description?: string;
    image?: string;
    imageAlt?: string;
    video?: string;
    overlayOpacity?: number;
    ctaText?: string;
    ctaLink?: string;
    titleSize?: string;
    bgColor?: string;
    imagePosition?: 'left' | 'right';
    stats?: OrganicStatItem[];
    /** Ticket FIT-1: object-fit for the background image (mapped to background-size). */
    objectFit?: string;
    /** Ticket FIT-1: focal point for the background image (mapped to background-position). */
    objectPosition?: string;
  };
}

const STORY_VARIANTS = new Set([
  'standard',
  'split-editorial',
  'farmison-editorial',
  'woodmart-organic-stats-banner',
  'oceanwp-banner',
  'oceanwp-split',
]);

const isExternalHref = (href: string) => /^(https?:\/\/|mailto:|tel:)/i.test(href);

const normalizeStoryVariant = (
  value: unknown,
):
  | 'standard'
  | 'split-editorial'
  | 'farmison-editorial'
  | 'woodmart-organic-stats-banner'
  | 'oceanwp-banner'
  | 'oceanwp-split' => {
  const normalizedValue = String(value || '').trim().toLowerCase();
  return STORY_VARIANTS.has(normalizedValue)
    ? (normalizedValue as
        | 'standard'
        | 'split-editorial'
        | 'farmison-editorial'
        | 'woodmart-organic-stats-banner'
        | 'oceanwp-banner'
        | 'oceanwp-split')
    : 'standard';
};

const StoryParallax: React.FC<StoryParallaxProps> = ({ section, settings }) => {
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const isRtl = theme.direction === 'rtl';
  const variant = normalizeStoryVariant(section?.variant);
  const title =
    (typeof settings?.title === 'string' && settings.title.trim()) || 'قصتنا واهتمامنا بالتفاصيل';
  const badge =
    (typeof settings?.badge === 'string' && settings.badge.trim()) ||
    (typeof settings?.eyebrow === 'string' && settings.eyebrow.trim()) ||
    'عن متجرنا';
  const content =
    (typeof settings?.content === 'string' && settings.content.trim()) ||
    (typeof settings?.subtitle === 'string' && settings.subtitle.trim()) ||
    (typeof settings?.description === 'string' && settings.description.trim()) ||
    'نحرص على أعلى معايير الجودة في كل مرحلة من مراحل التحضير والاختيار لنضمن لك تجربة استثنائية.';
  const image =
    settings?.image ||
    'https://images.unsplash.com/photo-1540324155974-7523202daa3f?auto=format&fit=crop&q=80&w=2070';
  const imageAlt = settings?.imageAlt || title;
  const overlayOpacity = settings?.overlayOpacity ?? 0.45;
  const ctaText =
    (typeof settings?.ctaText === 'string' && settings.ctaText.trim()) || 'اكتشف المزيد';
  const ctaLink =
    typeof settings?.ctaLink === 'string' && settings.ctaLink.trim()
      ? buildStorefrontPath(
          location.pathname,
          settings.ctaLink.trim().startsWith('/')
            ? settings.ctaLink.trim()
            : `/${settings.ctaLink.trim()}`,
          location.search,
        )
      : '';

  const responsiveImage = buildResponsiveStorefrontImage(image, {
    widths: [360, 720, 1080],
    fallbackWidth: 720,
    sizes: '(min-width: 768px) 48vw, calc(100vw - 4rem)',
  });
  const optimizedBgUrl = buildOptimizedStorefrontImageUrl(image, { width: 1920 });

  // Ticket FIT-1: the background-image path has no replaced element, so
  // object-fit / object-position map onto background-size / background-position.
  const backgroundMediaStyle = buildBackgroundMediaStyle(settings);
  const imageMediaStyle = buildMediaObjectStyle(settings);

  const renderCta = (className: string) => {
    if (!ctaLink || !ctaText.trim()) {
      return null;
    }

    return isExternalHref(ctaLink) ? (
      <a href={ctaLink} target="_blank" rel="noreferrer" className={className}>
        {ctaText}
      </a>
    ) : (
      <Link to={ctaLink} className={className}>
        {ctaText}
      </Link>
    );
  };

  if (variant === 'woodmart-organic-stats-banner') {
    const bgColor = settings?.bgColor || '#F16A78';
    const stats: OrganicStatItem[] =
      Array.isArray(settings?.stats) && settings.stats.length > 0
        ? settings.stats
        : isRtl
          ? [
              {
                value: '20',
                label: 'مكوّن طبيعي',
                caption: 'فواكه وتوت عضوي نقي بدون ألوان صناعية',
              },
              {
                value: '460',
                label: 'وزن العبوة (جم)',
                caption: 'حجم عائلي مثالي للتقديم والانتعاش',
              },
              {
                value: '135',
                label: 'سعرة حرارية فقط',
                caption: 'تحلية طبيعية خفيفة من عصارة الفاكهة',
              },
            ]
          : [
              { value: '20', label: 'INGREDIENTS', caption: 'Pure organic fruit extracts' },
              { value: '460', label: 'PACKAGE WEIGHT', caption: 'Generous family-size tub' },
              { value: '135', label: 'CALORIES ONLY', caption: 'Naturally sweetened fruit sorbet' },
            ];

    return (
      <section
        dir={theme.direction}
        data-testid="woodmart-organic-stats-banner"
        style={{ backgroundColor: bgColor }}
        className="w-full overflow-hidden py-14 text-white md:py-20"
      >
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
            {/* Coral Berry Ice Cream Visual */}
            <div className="overflow-hidden rounded-none">
              <img
                src={image}
                alt={imageAlt}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>

            {/* White Heading + Copy + 3 Oversized Numeric Stats */}
            <div className="space-y-6 text-start">
              <h2 className="font-heading text-3xl font-extrabold leading-tight text-white md:text-[38px]">
                {title}
              </h2>

              <p className="text-[15px] leading-7 text-white/90">{content}</p>

              <div className="grid grid-cols-1 gap-6 pt-3 sm:grid-cols-3">
                {stats.slice(0, 3).map((stat, idx) => (
                  <div
                    key={`${stat.label}-${idx}`}
                    className="border-t border-white/25 pt-4"
                  >
                    <p className="font-heading text-4xl font-extrabold leading-none text-white tabular-nums md:text-[46px]">
                      {stat.value}
                    </p>
                    <p className="mt-2 font-heading text-[13px] font-bold text-white">
                      {stat.label}
                    </p>
                    {stat.caption ? (
                      <p className="mt-1.5 text-[12px] leading-5 text-white/85">
                        {stat.caption}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'farmison-editorial') {
    const paragraphs = content
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    return (
      <section className="w-full bg-[#1C2B45] py-14 text-[#F9F9F8] md:py-16">
        <div className="mx-auto max-w-[1360px] px-6 md:px-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div className="aspect-[4/3] overflow-hidden rounded-none bg-[#142034]">
              <img
                src={responsiveImage.src}
                srcSet={responsiveImage.srcSet}
                sizes={responsiveImage.sizes}
                alt={imageAlt}
                loading="lazy"
                className="h-full w-full object-cover"
                style={imageMediaStyle}
              />
            </div>

            <div className="mx-auto max-w-lg space-y-4 text-center">
              <h2 className="font-heading text-2xl font-bold text-[#F9F9F8] md:text-3xl">
                {title}
              </h2>
              {paragraphs.map((paragraph, idx) => (
                <p key={idx} className="text-base leading-8 text-[#F9F9F8]/90 md:text-[17px]">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'split-editorial') {
    return (
      <section className="w-full bg-[linear-gradient(180deg,#f7f2ec_0%,#f3ece4_48%,#fbf8f4_100%)] py-16 md:py-24">
        <div className="container px-4 md:px-6">
          <div className="grid items-center gap-8 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:gap-12">
            <div className="space-y-5 text-start">
              <span className="inline-flex w-fit border-b border-[#b89763] pb-2 text-[11px] font-semibold uppercase tracking-[0.32em] text-[#846841]">
                {badge}
              </span>
              <h2 className="font-heading text-[2.2rem] font-semibold leading-[1.2] tracking-tight text-[#173126] md:text-[2.8rem]">
                {title}
              </h2>
              <p className="max-w-xl text-base leading-8 text-[#5f554d] md:text-lg">
                {content}
              </p>
              {renderCta(
                'inline-flex items-center gap-2 border-b border-[#173126] pb-1 text-sm font-semibold text-[#173126] transition-colors hover:text-[#8a6a3c] hover:border-[#8a6a3c]',
              )}
            </div>

            <div className="relative overflow-hidden border-s-4 border-[#d3b47f] bg-[#e8ddd0] p-4 shadow-[0_30px_70px_-54px_rgba(58,41,29,0.28)]">
              <img
                src={responsiveImage.src}
                srcSet={responsiveImage.srcSet}
                sizes={responsiveImage.sizes}
                alt={imageAlt}
                loading="lazy"
                className="h-[22rem] w-full object-cover md:h-[31rem]"
                style={imageMediaStyle}
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'oceanwp-banner') {
    const isOceanwpScale = settings?.titleSize === 'oceanwp';
    return (
      <section
        dir={theme.direction}
        className={`relative flex w-full items-center justify-center overflow-hidden ${
          isOceanwpScale
            ? 'my-0 min-h-[300px] py-16 md:min-h-[317px] md:py-20'
            : 'my-8 min-h-[380px] py-20 md:my-12 md:min-h-[430px]'
        }`}
      >
        <div
          className={`absolute inset-0 bg-cover bg-center bg-no-repeat ${
            isOceanwpScale ? '' : 'md:bg-fixed'
          }`}
          style={{ backgroundImage: `url(${optimizedBgUrl})`, ...backgroundMediaStyle }}
          data-storefront-story-background
          data-object-fit={settings?.objectFit || undefined}
          data-object-position={settings?.objectPosition || undefined}
        />
        <div className="absolute inset-0 bg-black" style={{ opacity: overlayOpacity }} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-white/15"
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 25%, 0 100%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-white/15"
          style={{ clipPath: 'polygon(0 75%, 100% 0, 100% 100%, 0 100%)' }}
        />

        <div className="relative z-10 mx-auto max-w-4xl px-6 text-center text-white">
          <h2
            className={`font-heading font-normal leading-tight text-white ${
              isOceanwpScale ? 'text-[46px] md:text-[70px]' : 'text-3xl font-bold md:text-5xl'
            }`}
          >
            {title}
          </h2>
          <div className="mx-auto my-5 h-px w-14 bg-white/40" />
          <p
            className={`mx-auto max-w-3xl italic leading-relaxed text-white/90 ${
              isOceanwpScale ? 'font-body text-base md:text-[17px]' : 'text-base md:text-lg'
            }`}
          >
            {content}
          </p>
        </div>
      </section>
    );
  }

  if (variant === 'oceanwp-split') {
    const imageFirst = settings?.imagePosition !== 'right';
    const isOceanwpScale = settings?.titleSize === 'oceanwp';
    return (
      <section dir={theme.direction} className={`bg-white ${isOceanwpScale ? 'py-16 md:py-20' : 'py-12 md:py-16'}`}>
        <div className="mx-auto max-w-6xl px-4 md:px-8">
          <div className={`grid grid-cols-1 items-center gap-10 lg:grid-cols-2 ${isOceanwpScale ? 'lg:gap-16' : 'lg:gap-14'}`}>
            <div className={imageFirst ? 'lg:order-1' : 'lg:order-2'}>
              <div
                className={
                  isOceanwpScale
                    ? 'overflow-hidden'
                    : 'overflow-hidden rounded-xl shadow-[0_18px_40px_-14px_rgba(0,0,0,0.28)]'
                }
              >
                <img
                  src={responsiveImage.src}
                  srcSet={responsiveImage.srcSet}
                  sizes={responsiveImage.sizes}
                  alt={imageAlt}
                  loading={isOceanwpScale ? 'eager' : 'lazy'}
                  className="aspect-[4/3] w-full object-cover"
                  style={imageMediaStyle}
                />
              </div>
            </div>

            <div
              className={`flex flex-col space-y-5 ${
                isOceanwpScale
                  ? 'items-center text-center lg:items-start lg:text-start'
                  : 'items-center text-center'
              } ${imageFirst ? 'lg:order-2' : 'lg:order-1'}`}
            >
              <h2
                className={`font-heading font-normal leading-tight text-primary ${
                  isOceanwpScale ? 'text-[40px] md:text-[45px]' : 'text-3xl md:text-4xl'
                }`}
              >
                {title}
              </h2>
              {isOceanwpScale ? null : (
                <span aria-hidden="true" className="text-sm text-accent">
                  ◆
                </span>
              )}
              <p
                className={`max-w-md text-muted-foreground ${
                  isOceanwpScale ? 'text-base leading-8 md:text-[17px]' : 'text-sm leading-7 md:text-base'
                }`}
              >
                {content}
              </p>
              {renderCta(
                isOceanwpScale
                  ? 'inline-flex min-h-[42px] items-center justify-center border border-primary px-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary transition-colors hover:bg-primary hover:text-primary-foreground'
                  : 'inline-flex min-h-6 items-center border-b border-foreground pb-1 text-xs font-bold uppercase tracking-[0.2em] text-foreground transition-colors hover:border-accent hover:text-accent',
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative my-12 flex min-h-[500px] w-full items-center justify-center overflow-hidden md:my-20">
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat bg-fixed"
        style={{ backgroundImage: `url(${optimizedBgUrl})`, ...backgroundMediaStyle }}
        data-storefront-story-background
        data-object-fit={settings?.objectFit || undefined}
        data-object-position={settings?.objectPosition || undefined}
      />
      <div className="absolute inset-0 bg-black" style={{ opacity: overlayOpacity }} />

      <div className="container relative z-10 px-4 text-center">
        <div className="inline-block max-w-4xl rounded-[3rem] border border-white/30 bg-white/20 px-10 py-16 backdrop-blur-3xl shadow-[0_30px_100px_-50px_rgba(0,0,0,0.5)] md:py-24">
          <span className="mb-6 block text-xs font-bold uppercase tracking-[.3em] text-primary opacity-80">
            {badge}
          </span>
          <h2 className="mb-4 font-heading text-3xl font-extrabold leading-[1.1] tracking-tight text-white md:text-5xl lg:text-7xl">
            {title}
          </h2>
          <p className="mx-auto max-w-2xl text-lg font-medium leading-relaxed text-white/80 md:text-xl">
            {content}
          </p>
          <div className="mt-8 flex justify-center">
            <div className="h-[2px] w-12 rounded-full bg-primary/60" />
          </div>

          {renderCta(
            'group mx-auto mt-12 flex items-center gap-4 text-xs font-bold uppercase tracking-[.4em] text-white transition-colors hover:text-primary',
          )}
        </div>
      </div>

      <div className="absolute right-20 top-20 h-32 w-32 rounded-full bg-primary/30 opacity-20 blur-3xl" />
      <div className="absolute bottom-20 left-20 h-48 w-48 rounded-full bg-secondary/30 opacity-20 blur-[100px]" />
    </section>
  );
};

export default StoryParallax;
