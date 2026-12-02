import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { HeroSlide, HeroVariantProps } from './heroTypes';
import { renderHeroAction } from './heroActions';

const resolveSlideHref = (slide: HeroSlide) => slide.ctaLink || '';

export const ShofyBannerHero: React.FC<HeroVariantProps> = (props) => {
  const slides = useMemo(() => {
    const provided = (props.slides || []).filter((slide) => slide && (slide.image || slide.title));
    if (provided.length > 0) {
      return provided;
    }

    return [
      {
        image: props.backgroundImage,
        title: props.title,
        subtitle: props.subtitle,
        eyebrow: props.eyebrow,
        ctaText: props.ctaText,
        ctaLink: props.primaryHref,
      },
    ];
  }, [props.backgroundImage, props.ctaText, props.eyebrow, props.primaryHref, props.slides, props.subtitle, props.title]);

  const [active, setActive] = useState(0);
  const total = slides.length;

  useEffect(() => {
    if (total < 2) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % total);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [total]);

  const goTo = (index: number) => {
    setActive(((index % total) + total) % total);
  };

  const slide = slides[active] || slides[0];
  if (!slide) return null;

  const title = slide.title || props.title;
  const subtitle = slide.subtitle || props.subtitle;
  const eyebrow = slide.eyebrow || props.eyebrow;
  const ctaText = slide.ctaText || props.ctaText;
  const ctaHref = resolveSlideHref(slide) || props.primaryHref;
  const secondaryCtaText = slide.secondaryCtaText || props.secondaryCtaText;
  const secondaryHref = slide.secondaryCtaLink || props.secondaryHref;

  return (
    <section className="w-full bg-background py-4 md:py-6">
      <div className="container px-4 md:px-6">
        <div className="relative overflow-hidden rounded-[0.9rem] bg-foreground">
          <div className="relative min-h-[340px] md:min-h-[430px]">
            {slide.image ? (
              <img
                src={slide.image}
                alt={title || ''}
                className="absolute inset-0 h-full w-full object-cover"
                loading="eager"
              />
            ) : null}

            <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(1,15,28,0.86)_0%,rgba(1,15,28,0.5)_48%,rgba(1,15,28,0.08)_100%)]" />

            <div className="relative z-10 flex min-h-[340px] flex-col justify-center px-6 py-10 text-start text-white md:min-h-[430px] md:px-12 lg:px-16">
              <div className="max-w-[34rem]">
                {eyebrow ? (
                  <span className="inline-flex rounded-full bg-primary px-3.5 py-1 text-[11px] font-black text-primary-foreground">
                    {eyebrow}
                  </span>
                ) : null}
                <h1 className="mt-4 font-heading text-3xl font-black leading-[1.15] tracking-tight text-white md:text-5xl">
                  {title}
                </h1>
                {subtitle ? (
                  <p className="mt-3 max-w-[30rem] text-sm leading-7 text-white/85 md:text-base">
                    {subtitle}
                  </p>
                ) : null}

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {renderHeroAction(
                    ctaHref,
                    ctaText,
                    'inline-flex min-h-[46px] items-center justify-center rounded-[0.55rem] bg-accent px-6 py-3 text-sm font-black text-accent-foreground transition-colors hover:bg-accent/90',
                  )}
                  {renderHeroAction(
                    secondaryHref,
                    secondaryCtaText,
                    'inline-flex min-h-[46px] items-center justify-center rounded-[0.55rem] border border-white/60 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-white hover:text-foreground',
                  )}
                </div>
              </div>
            </div>

            {total > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => goTo(active - 1)}
                  aria-label="الشريحة السابقة"
                  className="absolute end-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-foreground shadow-sm transition-colors hover:bg-white md:flex"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => goTo(active + 1)}
                  aria-label="الشريحة التالية"
                  className="absolute start-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-foreground shadow-sm transition-colors hover:bg-white md:flex"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="absolute inset-x-0 bottom-4 z-20 flex items-center justify-center gap-1.5">
                  {slides.map((item, index) => (
                    <button
                      key={`${item.title || 'slide'}-${index}`}
                      type="button"
                      onClick={() => goTo(index)}
                      aria-label={`الشريحة ${index + 1}`}
                      aria-current={index === active}
                      className={`h-1.5 rounded-full transition-all ${
                        index === active ? 'w-5 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/75'
                      }`}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ShofyBannerHero;
