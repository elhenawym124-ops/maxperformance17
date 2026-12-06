import React from 'react';
import { Link } from 'react-router-dom';
import type { HeroVariantProps } from './heroTypes';

/**
 * Compact inner-page banner for the Baby Shop theme. Mirrors the mint
 * confetti band used by the reference demo above category/shop pages.
 */
export const BabyShopBanner: React.FC<HeroVariantProps> = (props) => (
  <section className="baby-shop-page-banner relative w-full overflow-hidden py-12 text-white md:py-16">
    <div className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-col items-center px-5 text-center md:px-8">
      {props.eyebrow ? (
        <p className="baby-shop-eyebrow text-white/85">{props.eyebrow}</p>
      ) : null}
      <h1 className="baby-shop-display mt-2 text-[clamp(2rem,5vw,3.25rem)] uppercase tracking-[0.04em]">
        {props.title}
      </h1>
      {props.subtitle ? (
        <p className="mt-2 max-w-2xl text-[13px] leading-7 text-white/90">{props.subtitle}</p>
      ) : null}
      {props.ctaText ? (
        <Link
          to={props.primaryHref || '/shop'}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-white px-8 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--baby-mint-deep)] transition-transform hover:-translate-y-0.5"
        >
          {props.ctaText}
        </Link>
      ) : null}
    </div>
  </section>
);

export default BabyShopBanner;
