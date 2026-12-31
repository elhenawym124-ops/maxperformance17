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
        <div className="relative overflow-hidden rounded-lg bg-primary">
          <div className="grid min-h-[340px] md:min-h-[430px] md:grid-cols-[1.1fr_0.9fr]">
            <div className="relative z-10 flex flex-col justify-center bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--primary)/0.9))] px-6 py-8 text-start text-primary-foreground md:px-10">
              <div className="max-w-[30rem]">
                {eyebrow ? (
                  <span className="inline-flex rounded-full bg-accent px-3.5 py-1 text-[11px] font-black text-accent-foreground">
                    {eyebrow}
                  </span>
                ) : null}
                <h1 className="mt-3 font-heading text-3xl font-black leading-[1.15] tracking-tight md:text-[2.6rem]">
                  {title}
                </h1>
                {subtitle ? (
                  <p className="mt-2.5 max-w-[28rem] text-sm leading-7 text-primary-foreground/80 md:text-[15px]">
                    {subtitle}
                  </p>
                ) : null}

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {renderHeroAction(
                    ctaHref,
                    ctaText,
                    'inline-flex min-h-[44px] items-center justify-center rounded-[0.45rem] bg-accent px-6 py-2.5 text-sm font-black text-accent-foreground transition-colors hover:bg-accent/90',
                  )}
                  {renderHeroAction(
                    secondaryHref,
                    secondaryCtaText,
                    'inline-flex min-h-[44px] items-center justify-center rounded-[0.45rem] border border-primary-foreground/50 px-6 py-2.5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary-foreground hover:text-primary',
                  )}
                </div>
              </div>

              {total > 1 ? (
                <div className="mt-5 flex items-center gap-1.5">
                  {slides.map((item, index) => (
                    <button
                      key={`${item.title || 'slide'}-${index}`}
                      type="button"
                      onClick={() => goTo(index)}
                      aria-label={`الشريحة ${index + 1}`}
                      aria-current={index === active}
                      className={`h-1.5 rounded-full transition-all ${
                        index === active ? 'w-5 bg-primary-foreground' : 'w-1.5 bg-primary-foreground/50 hover:bg-primary-foreground/75'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div className="relative order-first min-h-[220px] overflow-hidden md:order-none md:min-h-[430px]">
              {slide.image ? (
                <img
                  src={slide.image}
                  alt={title || ''}
                  className="h-full w-full object-cover"
                  loading="eager"
                />
              ) : null}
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
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default ShofyBannerHero;
