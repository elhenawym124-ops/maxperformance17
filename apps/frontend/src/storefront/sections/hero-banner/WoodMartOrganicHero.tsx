import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStorefrontTheme } from '../../engine/ThemeProvider';
import type { HeroVariantProps } from './heroTypes';

interface OrganicSlide {
  image: string;
  alt?: string;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  ctaText?: string;
  ctaLink?: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  bgColor: string;
}

const SLIDE_BG_DEFAULTS = ['#97BC78', '#FCBC54', '#F16A78'];

export const WoodMartOrganicHero: React.FC<HeroVariantProps> = ({
  title,
  subtitle,
  ctaText,
  primaryHref,
  secondaryCtaText,
  secondaryHref,
  backgroundImage,
  slides,
  contentAlign,
}) => {
  const { theme } = useStorefrontTheme();
  const isRtl = theme.direction === 'rtl';
  const isCentered = contentAlign === 'center';

  const resolvedSlides: OrganicSlide[] =
    Array.isArray(slides) && slides.length > 0
      ? slides.map((slide, idx) => ({
          image:
            slide.image ||
            slide.imageUrl ||
            slide.backgroundImage ||
            backgroundImage ||
            '/assets/themes/tpl-064-mazra3a-produce/hero-apple-icecream.jpg',
          alt: slide.alt || slide.title || title,
          title: slide.title || title,
          subtitle: slide.subtitle || subtitle,
          eyebrow: slide.eyebrow,
          ctaText: slide.ctaText || ctaText || (isRtl ? 'تسوّق الآن' : 'SHOP NOW'),
          ctaLink: slide.ctaLink || primaryHref || '/shop',
          secondaryCtaText:
            slide.secondaryCtaText ||
            secondaryCtaText ||
            (isRtl ? 'اعرف المزيد' : 'VIEW MORE'),
          secondaryCtaLink: slide.secondaryCtaLink || secondaryHref || '/collections',
          bgColor:
            (slide as any).bgColor ||
            SLIDE_BG_DEFAULTS[idx % SLIDE_BG_DEFAULTS.length]!,
        }))
      : [
          {
            image:
              backgroundImage ||
              '/assets/themes/tpl-064-mazra3a-produce/hero-apple-icecream.jpg',
            alt: title,
            title,
            subtitle,
            ctaText: ctaText || (isRtl ? 'تسوّق الآن' : 'SHOP NOW'),
            ctaLink: primaryHref || '/shop',
            secondaryCtaText:
              secondaryCtaText || (isRtl ? 'اعرف المزيد' : 'VIEW MORE'),
            secondaryCtaLink: secondaryHref || '/collections',
            bgColor: '#97BC78',
          },
        ];

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = resolvedSlides.length;

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  useEffect(() => {
    if (count < 2 || paused) return undefined;
    const timer = window.setInterval(goNext, 6500);
    return () => window.clearInterval(timer);
  }, [count, paused, goNext]);

  const activeSlide = resolvedSlides[activeIndex % count]!;

  return (
    <section
      dir={theme.direction}
      data-testid="woodmart-organic-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      style={{ backgroundColor: activeSlide.bgColor }}
      className="relative w-full overflow-hidden text-white transition-colors duration-700"
    >
      {/* Full-Width WoodMart Organic Hero Stage (680px desktop height, transparent header overlaps top) */}
      <div className="relative min-h-[540px] w-full sm:min-h-[600px] lg:h-[680px]">
        {/* Full-bleed studio image positioned cleanly */}
        <img
          key={activeSlide.image}
          src={activeSlide.image}
          alt={activeSlide.alt || activeSlide.title}
          loading="eager"
          {...({ fetchpriority: 'high' } as Record<string, string>)}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
            isCentered ? 'object-center' : 'object-left'
          }`}
        />

        {/* Subtle directional legibility wash only over the text side (right in RTL) */}
        {!isCentered ? (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: isRtl
                ? `linear-gradient(270deg, ${activeSlide.bgColor} 0%, ${activeSlide.bgColor}D9 38%, transparent 68%)`
                : `linear-gradient(90deg, ${activeSlide.bgColor} 0%, ${activeSlide.bgColor}D9 38%, transparent 68%)`,
            }}
          />
        ) : null}

        {/* Content Container */}
        <div
          className={`relative z-10 mx-auto flex h-full min-h-[540px] max-w-[1222px] items-center px-6 pb-14 sm:min-h-[600px] md:px-10 lg:min-h-0 ${
            isCentered ? 'justify-center pt-24 text-center lg:pt-10' : 'pt-28 lg:pt-20'
          }`}
        >
          <div className={isCentered ? 'max-w-[860px] text-center' : 'max-w-[560px] text-start'}>
            {activeSlide.eyebrow ? (
              <p className={`mb-3 text-xs font-bold sm:text-sm ${isCentered ? 'text-white/85' : 'text-white/90'}`}>
                {activeSlide.eyebrow}
              </p>
            ) : null}

            <h1
              className={`font-heading text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.08)] ${
                isCentered
                  ? 'mx-auto text-[56px] font-black uppercase leading-[0.95] tracking-[0.05em] sm:text-[80px] lg:text-[112px]'
                  : 'text-4xl font-extrabold leading-[1.18] sm:text-5xl lg:text-[56px]'
              }`}
            >
              {activeSlide.title}
            </h1>

            {activeSlide.subtitle ? (
              <p
                className={`mt-4 font-medium text-white/95 ${
                  isCentered ? 'mx-auto max-w-xl text-sm leading-7 sm:text-base' : 'max-w-lg text-sm leading-7 sm:text-base'
                }`}
              >
                {activeSlide.subtitle}
              </p>
            ) : null}

            {/* Dual WoodMart Pill Buttons (Outlined White + Filled #83AC2B) */}
            <div className={`mt-8 flex flex-wrap items-center gap-3.5 ${isCentered ? 'justify-center' : ''}`}>
              <Link
                to={activeSlide.ctaLink || '/shop'}
                className={
                  isCentered
                    ? 'inline-flex h-11 items-center justify-center rounded-[2px] bg-white px-7 text-[13px] font-bold text-[#242424] transition-all duration-200 hover:bg-white/90'
                    : 'inline-flex h-11 items-center justify-center rounded-[35px] border-2 border-white/85 bg-transparent px-7 text-[13px] font-bold text-white transition-all duration-200 hover:border-white hover:bg-white hover:text-[#242424]'
                }
              >
                {activeSlide.ctaText}
              </Link>

              {activeSlide.secondaryCtaText ? (
                <Link
                  to={activeSlide.secondaryCtaLink || '/collections'}
                  className={
                    isCentered
                      ? 'inline-flex h-11 items-center justify-center rounded-[2px] border border-white/85 bg-transparent px-7 text-[13px] font-bold text-white transition-colors duration-200 hover:bg-white hover:text-[#242424]'
                      : 'inline-flex h-11 items-center justify-center rounded-[35px] bg-[#83AC2B] px-7 text-[13px] font-bold text-white shadow-sm transition-colors duration-200 hover:bg-[#779C27]'
                  }
                >
                  {activeSlide.secondaryCtaText}
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        {/* Left / Right Minimal White Chevron Controls at Viewport Edges */}
        {count > 1 ? (
          <>
            <button
              type="button"
              onClick={isRtl ? goNext : goPrev}
              aria-label={isRtl ? 'الشريحة التالية' : 'Previous slide'}
              className="absolute start-3 top-1/2 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center text-white/85 transition-all hover:scale-110 hover:text-white md:start-6"
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={isRtl ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} />
              </svg>
            </button>

            <button
              type="button"
              onClick={isRtl ? goPrev : goNext}
              aria-label={isRtl ? 'الشريحة السابقة' : 'Next slide'}
              className="absolute end-3 top-1/2 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center text-white/85 transition-all hover:scale-110 hover:text-white md:end-6"
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={isRtl ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
              </svg>
            </button>

            {/* Subtle Mobile-Friendly Slide Indicators */}
            <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 lg:opacity-75">
              {resolvedSlides.map((slide, idx) => (
                <button
                  key={`${slide.title}-${idx}`}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`${isRtl ? 'شريحة' : 'Slide'} ${idx + 1}`}
                  className="flex h-6 w-6 items-center justify-center"
                >
                  <span
                    className={`block h-2 rounded-full transition-all duration-300 ${
                      idx === activeIndex
                        ? 'w-7 bg-white'
                        : 'w-2 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
};
