import React from "react";
import type { HeroVariantProps } from "./heroTypes";
import { renderHeroAction } from "./heroActions";

export function ButcherCounterHero(props: HeroVariantProps) {
  const leadImage = props.backgroundImage || props.panel.image;
  return (
    <section className="relative overflow-hidden bg-[#3f0c0d] py-16 text-white md:py-24">
      <div className="absolute inset-0 z-0">
        <div className="absolute inset-0 bg-[#000]/40" />
        {leadImage && (
          <img
            src={leadImage}
            className="h-full w-full object-cover opacity-50"
            alt={props.title}
          />
        )}
      </div>
      <div className="container relative z-10 px-4 md:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="space-y-8">
            <span className="inline-flex rounded-full border border-[#c5a059]/30 bg-[#c5a059]/10 px-4 py-1.5 text-xs font-black uppercase tracking-[0.3em] text-[#c5a059]">
              {props.eyebrow || "EST. 1983"}
            </span>
            <h1 className="font-heading text-5xl font-black leading-none tracking-tight md:text-7xl">
              {props.title}
            </h1>
            <p className="max-w-xl text-lg opacity-80 md:text-xl">
              {props.subtitle}
            </p>
            <div className="flex flex-wrap gap-4">
              {renderHeroAction(
                props.primaryHref,
                props.ctaText,
                "bg-[#c5a059] text-black px-10 py-4 rounded-xl font-black uppercase tracking-wider transition-transform hover:scale-105"
              )}
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 rounded-[2rem] border border-[#c5a059]/20" />
            <div className="relative aspect-[4/5] overflow-hidden rounded-[1.5rem] bg-[#2a2a2a] shadow-2xl">
              {leadImage && (
                <img
                  src={leadImage}
                  className="h-full w-full object-cover"
                  alt=""
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Reference layout: The Organic Butchery `phero--full phero--size-compact`.
 * Full-bleed photograph, 0.6 ink scrim, serif display headline, uppercase
 * 2px-radius buttons and a Trustpilot proof line. Kept token-driven so other
 * butcher presets that share this variant inherit their own palette.
 */
export function ButcherAtelierHero(props: HeroVariantProps) {
  const heroImage = props.backgroundImage || props.panel.image;
  const isRtl = props.direction === "rtl" || /[\u0600-\u06FF]/.test(props.title || "");

  return (
    <section className="relative isolate overflow-hidden bg-[#1d1812] py-10 text-neutral-50 md:py-14">
      <div className="container relative z-10 mx-auto px-4 md:px-6">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
          {/* Text & Dual CTA Column */}
          <div className="space-y-5 text-start">
            <h1 className="font-heading text-[34px] font-bold leading-[1.12] tracking-[0.01em] text-white sm:text-[44px] md:text-[52px]">
              {props.title}
            </h1>

            {props.subtitle ? (
              <p className="max-w-[500px] text-base leading-7 text-neutral-200/90 md:text-[17px]">
                {props.subtitle}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {renderHeroAction(
                props.primaryHref,
                props.ctaText,
                "inline-flex min-h-[46px] items-center justify-center rounded-[2px] border border-primary bg-primary px-7 py-3 text-xs font-bold uppercase tracking-[0.09em] text-primary-foreground transition-colors hover:bg-primary/90"
              )}
              {props.secondaryCtaText
                ? renderHeroAction(
                    props.secondaryHref,
                    props.secondaryCtaText,
                    "inline-flex min-h-[46px] items-center justify-center rounded-[2px] border border-[#f5f2eb] bg-[#f5f2eb] px-7 py-3 text-xs font-bold uppercase tracking-[0.09em] text-[#1c1c1c] transition-colors hover:bg-white"
                  )
                : null}
            </div>

            {props.eyebrow ? (
              <p className="flex flex-wrap items-center gap-2 pt-1 text-xs font-medium text-neutral-200/90 sm:text-sm">
                <span className="tracking-[0.14em] text-[#d4a853]" aria-hidden="true">★★★★★</span>
                <span>{props.eyebrow}</span>
              </p>
            ) : null}
          </div>

          {/* Framed Culinary Image + Circular Sale Seal */}
          <div className="relative">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[2px] border border-white/10 bg-[#2a2219] shadow-2xl">
              {heroImage ? (
                <img
                  src={heroImage}
                  className="h-full w-full object-cover object-center"
                  alt={props.title}
                  fetchPriority="high"
                />
              ) : null}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
            </div>

            {/* Circular Offer Badge matching The Organic Butchery */}
            <div className="absolute end-4 top-4 flex h-24 w-24 flex-col items-center justify-center rounded-full border border-white/25 bg-primary/95 p-2 text-center text-white shadow-xl backdrop-blur-sm sm:h-28 sm:w-28">
              <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-secondary/90">
                {isRtl ? "عروض الموسم" : "SEASON SALE"}
              </span>
              <span className="font-heading text-xl font-black leading-tight sm:text-2xl">
                {isRtl ? "خصم ٣٠٪" : "30% OFF"}
              </span>
              <span className="mt-0.5 text-[9px] font-semibold text-white/85">
                {isRtl ? "لفترة محدودة" : "SALE NOW ON"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
