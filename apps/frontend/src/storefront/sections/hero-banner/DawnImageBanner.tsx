import React from "react";
import { HeroVariantProps } from "./heroTypes";

/**
 * Shopify Dawn image-banner replica:
 * full-bleed image, 40% dark overlay, content anchored bottom-center,
 * large heading and one outlined (secondary) button.
 */
export const DawnImageBanner: React.FC<HeroVariantProps> = (props) => {
  const image = props.backgroundImage || props.slides?.[0]?.image || "";

  if (props.heroStyle === "oceanwp") {
    return (
      <section className="relative flex min-h-[700px] items-center justify-center overflow-hidden bg-neutral-900 text-white md:min-h-[700px]">
        {image ? (
          <img
            src={image}
            alt={props.title || ""}
            loading="eager"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-black/50" />

        <div className="relative z-10 mx-auto w-full max-w-4xl px-6 py-20 text-center">
          {props.title ? (
            <h1 className="font-heading text-[54px] leading-none tracking-[0.04em] text-white md:text-[80px]">
              {props.title}
            </h1>
          ) : null}
          {props.subtitle ? (
            <p className="mt-6 font-body text-[22px] leading-tight text-white md:text-[34px]">
              {props.subtitle}
            </p>
          ) : null}
          {props.description ? (
            <p className="mx-auto mt-7 max-w-2xl font-body text-sm leading-7 text-white/85 md:text-base">
              {props.description}
            </p>
          ) : null}
          {props.ctaText ? (
            <a
              href={props.primaryHref || "/contact"}
              className="mt-8 inline-flex h-[42px] items-center justify-center border border-white px-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-white hover:text-foreground"
            >
              {props.ctaText}
            </a>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section className="relative flex min-h-[70vh] items-end justify-center overflow-hidden bg-neutral-900 text-white md:min-h-[85vh]">
      {image ? (
        <img
          src={image}
          alt={props.title || ""}
          loading="eager"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
      <div className="absolute inset-0 bg-black/40" />

      <div className="relative z-10 w-full px-6 pb-14 text-center md:pb-20">
        {props.eyebrow ? (
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-white/80">
            {props.eyebrow}
          </p>
        ) : null}
        {props.title ? (
          <h1 className="font-heading text-4xl font-semibold leading-tight tracking-tight md:text-6xl">
            {props.title}
          </h1>
        ) : null}
        {props.subtitle ? (
          <p className="mx-auto mt-4 max-w-xl text-sm text-white/85 md:text-base">{props.subtitle}</p>
        ) : null}
        {props.ctaText ? (
          <a
            href={props.primaryHref || "/shop"}
            className="mt-7 inline-flex items-center justify-center border border-white/80 px-9 py-3 text-sm font-medium transition hover:bg-white hover:text-neutral-900"
          >
            {props.ctaText}
          </a>
        ) : null}
      </div>
    </section>
  );
};
