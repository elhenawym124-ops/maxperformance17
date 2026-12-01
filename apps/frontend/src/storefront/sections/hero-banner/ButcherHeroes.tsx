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
 * Reference layout: Farmison & Co (`farmison.com`).
 * Compact full-width editorial meat photography banner, subtle #1C2B45 scrim,
 * centered display headline + serif copy, and a sharp 0px #945D5E CTA button.
 */
export function FarmisonButcherHero(props: HeroVariantProps) {
  const heroImage = props.backgroundImage || props.panel.image;

  return (
    <section className="relative flex min-h-[380px] w-full items-end justify-center overflow-hidden bg-[#1C2B45] px-6 pb-12 pt-16 text-center text-[#F9F9F8] md:min-h-[430px] md:pb-16">
      {heroImage ? (
        <img
          src={heroImage}
          alt={props.title}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : null}
      <div
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(28,43,69,0.34)_0%,rgba(28,43,69,0.62)_100%)]"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto max-w-3xl">
        <h1 className="font-heading text-2xl font-bold leading-snug text-[#F9F9F8] sm:text-3xl md:text-[38px] md:leading-[1.28]">
          {props.title}
        </h1>
        {props.subtitle ? (
          <p className="mx-auto mt-3.5 max-w-2xl text-base leading-7 text-[#F9F9F8]/95 md:text-lg">
            {props.subtitle}
          </p>
        ) : null}
        {props.ctaText ? (
          <div className="mt-6">
            {renderHeroAction(
              props.primaryHref,
              props.ctaText,
              'inline-flex items-center justify-center rounded-none bg-[#945D5E] px-9 py-3 font-heading text-sm font-bold text-[#F9F9F8] transition-colors hover:bg-[#A1696A]'
            )}
          </div>
        ) : null}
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

  return (
    <section className="relative isolate flex min-h-[340px] w-full items-center overflow-hidden bg-[#2b2118] py-10 text-white md:min-h-[410px] md:py-14">
      {/* Full-bleed warm culinary photograph — zero black side margins */}
      <div className="absolute inset-0 -z-10">
        {heroImage ? (
          <img
            src={heroImage}
            className="h-full w-full object-cover object-center"
            alt={props.title}
            fetchPriority="high"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-l from-black/80 via-black/45 to-black/15" />
      </div>

      <div className="mx-auto w-full max-w-[1440px] px-6 md:px-10">
        <div className="max-w-[660px] space-y-5 text-start">
          <h1 className="font-heading text-[36px] font-bold leading-[1.1] tracking-[0.01em] text-white drop-shadow-sm sm:text-[48px] md:text-[58px]">
            {props.title}
          </h1>

          {props.subtitle ? (
            <p className="max-w-[520px] text-base font-medium leading-7 text-white/95 md:text-[18px]">
              {props.subtitle}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            {renderHeroAction(
              props.primaryHref,
              props.ctaText,
              "inline-flex min-h-[46px] items-center justify-center rounded-[2px] border border-[#4a5338] bg-[#4a5338] px-8 py-3 text-xs font-bold uppercase tracking-[0.1em] text-white shadow-md transition-colors hover:bg-[#586344]"
            )}
            {props.secondaryCtaText
              ? renderHeroAction(
                  props.secondaryHref,
                  props.secondaryCtaText,
                  "inline-flex min-h-[46px] items-center justify-center rounded-[2px] border border-white/90 bg-black/45 px-8 py-3 text-xs font-bold uppercase tracking-[0.1em] text-white backdrop-blur-[2px] transition-colors hover:bg-white hover:text-[#1c1c1c]"
                )
              : null}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Reference layout: Farmison & Co (`farmison.com`).
 * Compact full-width editorial meat photography banner, subtle #1C2B45 scrim,
 * centered display headline + serif copy, and a sharp 0px #945D5E CTA button.
 */
export function FarmisonButcherHero(props: HeroVariantProps) {
  const heroImage = props.backgroundImage || props.panel.image;

  return (
    <section className="relative flex min-h-[380px] w-full items-end justify-center overflow-hidden bg-[#1C2B45] px-6 pb-12 pt-16 text-center text-[#F9F9F8] md:min-h-[430px] md:pb-16">
      {heroImage ? (
        <img
          src={heroImage}
          alt={props.title}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : null}
      <div
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(28,43,69,0.34)_0%,rgba(28,43,69,0.62)_100%)]"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto max-w-3xl">
        <h1 className="font-heading text-2xl font-bold leading-snug text-[#F9F9F8] sm:text-3xl md:text-[38px] md:leading-[1.28]">
          {props.title}
        </h1>
        {props.subtitle ? (
          <p className="mx-auto mt-3.5 max-w-2xl text-base leading-7 text-[#F9F9F8]/95 md:text-lg">
            {props.subtitle}
          </p>
        ) : null}
        {props.ctaText ? (
          <div className="mt-6">
            {renderHeroAction(
              props.primaryHref,
              props.ctaText,
              'inline-flex items-center justify-center rounded-none bg-[#945D5E] px-9 py-3 font-heading text-sm font-bold text-[#F9F9F8] transition-colors hover:bg-[#A1696A]'
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
