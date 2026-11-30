import React from "react";
import type { HeroVariantProps } from "./heroTypes";
import { renderHeroAction } from "./heroActions";
import { useStorefrontTheme } from "../../engine/ThemeProvider";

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

export function ButcherAtelierHero(props: HeroVariantProps) {
  const { theme } = useStorefrontTheme();
  const isLight = Boolean(
    theme.tokens?.colors?.background &&
    (theme.tokens.colors.background.includes('100%') ||
     theme.tokens.colors.background.includes('98%') ||
     theme.tokens.colors.background.includes('97%'))
  );
  const heroImage = props.backgroundImage || props.panel.image;

  if (isLight) {
    return (
      <section className="relative min-h-[65vh] md:min-h-[75vh] overflow-hidden bg-[#242b22]">
        <div className="absolute inset-0 z-0">
          {heroImage && (
            <img
              src={heroImage}
              className="h-full w-full object-cover opacity-80 transition-transform duration-[10s] hover:scale-105"
              alt={props.title}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        </div>

        <div className="container mx-auto relative z-10 flex min-h-[65vh] md:min-h-[75vh] flex-col justify-center px-4 py-12 md:px-6 md:py-16">
          <div className="max-w-2xl space-y-5">
            <div className="flex items-center gap-3">
              <span className="inline-flex rounded-sm bg-[#3e4f3a] px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-white shadow-md">
                {props.eyebrow || "CERTIFIED ORGANIC MEAT"}
              </span>
            </div>

            <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl font-black leading-[1.12] tracking-tight text-white">
              {props.title}
            </h1>

            <p className="max-w-lg text-sm sm:text-base leading-relaxed text-white/85">
              {props.subtitle}
            </p>

            <div className="flex flex-wrap gap-3.5 pt-3">
              {renderHeroAction(
                props.primaryHref,
                props.ctaText,
                "group relative overflow-hidden rounded-sm bg-[#3e4f3a] px-8 py-3.5 text-xs font-black uppercase tracking-wider text-white transition-all hover:bg-[#4a5b44] shadow-lg"
              )}
              {props.secondaryCtaText &&
                renderHeroAction(
                  props.secondaryHref,
                  props.secondaryCtaText,
                  "group relative overflow-hidden rounded-sm border-2 border-white bg-transparent px-8 py-3.5 text-xs font-black uppercase tracking-wider text-white transition-all hover:bg-white hover:text-[#1c1c1c]"
                )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative min-h-[75vh] md:min-h-[82vh] overflow-hidden bg-[#121212]">
      <div className="absolute inset-0 z-0">
        {heroImage && (
          <img
            src={heroImage}
            className="h-full w-full object-cover opacity-60 transition-transform duration-[10s] hover:scale-110"
            alt={props.title}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#000] via-black/50 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#000] via-transparent to-[#000]/40" />
      </div>

      <div className="container relative z-10 flex min-h-[75vh] md:min-h-[82vh] flex-col justify-center px-4 py-14 md:px-6 md:py-20">
        <div className="max-w-3xl space-y-6">
          <div className="flex items-center gap-4">
            <div className="h-px w-12 bg-[#c5a059]" />
            <span className="text-[11px] font-black uppercase tracking-[0.4em] text-[#c5a059]">
              {props.eyebrow || "ARTISAN ATELIER"}
            </span>
          </div>

          <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-black leading-[1.08] tracking-tight text-white">
            {props.title}
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-white/70 md:text-lg">
            {props.subtitle}
          </p>

          <div className="flex flex-wrap gap-4 pt-4">
            {renderHeroAction(
              props.primaryHref,
              props.ctaText,
              "group relative overflow-hidden rounded-full bg-[#c5a059] px-10 py-4 text-xs font-black uppercase tracking-[0.2em] text-black transition-all hover:bg-[#d4b57e] hover:shadow-[0_0_40px_rgba(197,160,89,0.3)]"
            )}
            {props.secondaryCtaText &&
              renderHeroAction(
                props.secondaryHref,
                props.secondaryCtaText,
                "group relative overflow-hidden rounded-full border border-white/20 bg-white/5 px-10 py-4 text-xs font-black uppercase tracking-[0.2em] text-white backdrop-blur-xl transition-all hover:bg-white/10"
              )}
          </div>
        </div>
      </div>

      <div className="pointer-events-none select-none absolute bottom-20 end-0 hidden translate-x-1/2 rotate-90 md:block">
        <span className="text-[10px] font-black uppercase tracking-[1em] text-[#c5a059]/40">
          PREMIUM SELECTION
        </span>
      </div>
    </section>
  );
}
