import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';

interface RichTextProps {
  section?: { variant?: string };
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    body?: string;
    align?: string;
    ctaText?: string;
    ctaLink?: string;
    image?: string;
    secondaryImage?: string;
  };
}

const RICHTEXT_VARIANTS = new Set([
  'standard',
  'centered',
  'split',
  'impact-statement',
  'impact-split',
]);

const normalizeVariant = (value: unknown): string => {
  const normalizedValue = String(value || '').trim().toLowerCase();
  return RICHTEXT_VARIANTS.has(normalizedValue) ? normalizedValue : 'standard';
};

const isExternalHref = (href: string) => /^(https?:\/\/|mailto:|tel:)/i.test(href);

const RichText: React.FC<RichTextProps> = ({ section, settings }) => {
  const location = useLocation();
  const variant = normalizeVariant(section?.variant);
  const badge = settings?.badge || 'The Collection';
  const title = settings?.title || 'Inspired by Style, Designed for Everyday Living';
  const subtitle = settings?.subtitle || '';
  const body = settings?.body || '';
  const align = settings?.align || (variant === 'centered' ? 'center' : 'start');
  const ctaText = settings?.ctaText || '';
  const ctaLink = settings?.ctaLink || '';
  const image = settings?.image || '';
  const secondaryImage = settings?.secondaryImage || '';
  const hasSideImages = Boolean(image || secondaryImage);

  const alignClass =
    align === 'center' ? 'text-center mx-auto items-center' : 'text-start items-start';
  const ctaResolved = ctaLink
    ? buildStorefrontPath(location.pathname, ctaLink, location.search)
    : '';

  if (variant === 'impact-statement') {
    return (
      <section className="impact-statement">
        <div className="impact-statement-inner">
          {badge ? <p className="impact-statement-badge">{badge}</p> : null}
          <h2 className="impact-statement-title">{title}</h2>
          {subtitle ? <p className="impact-statement-subtitle">{subtitle}</p> : null}
          {body ? <p className="impact-statement-body">{body}</p> : null}
          {ctaText && ctaResolved ? (
            <Link to={ctaResolved} className="impact-text-link">
              {ctaText}
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  if (variant === 'impact-split') {
    return (
      <section className="impact-split">
        <div className="impact-split-inner">
          <div className="impact-split-media">
            {image ? (
              <div className="impact-split-image is-primary">
                <img src={image} alt={title} loading="lazy" />
              </div>
            ) : null}
            {secondaryImage ? (
              <div className="impact-split-image is-secondary">
                <img src={secondaryImage} alt="" loading="lazy" />
              </div>
            ) : null}
          </div>
          <div className="impact-split-copy">
            {badge ? <p className="impact-statement-badge">{badge}</p> : null}
            <h2 className="impact-split-title">{title}</h2>
            {subtitle ? <p className="impact-split-subtitle">{subtitle}</p> : null}
            {body ? <p className="impact-statement-body">{body}</p> : null}
            {ctaText && ctaResolved ? (
              <Link to={ctaResolved} className="impact-text-link">
                {ctaText}
              </Link>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  const renderTextBlock = () => (
    <div className={`flex flex-col gap-4 ${alignClass}`}>
      {badge && (
        <span className="inline-block w-fit border-b border-[#e16244] pb-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-[#e16244]">
          {badge}
        </span>
      )}
      <h2 className="font-heading text-[2.4rem] font-semibold leading-[1.2] tracking-tight text-[#171717] md:text-[3.2rem]">
        {title}
      </h2>
      {subtitle && (
        <p className="font-heading text-xl font-medium text-[#b06d31] md:text-2xl">{subtitle}</p>
      )}
      {body && <p className="text-base leading-8 text-[#575757] md:text-lg">{body}</p>}
      {ctaText && ctaLink && (
        isExternalHref(ctaLink) ? (
          <a href={ctaLink} target="_blank" rel="noreferrer" className="mt-2 inline-flex w-fit rounded-lg bg-[#171717] px-7 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#e16244]">
            {ctaText}
          </a>
        ) : (
          <Link to={ctaResolved} className="mt-2 inline-flex w-fit rounded-lg bg-[#171717] px-7 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#e16244]">
            {ctaText}
          </Link>
        )
      )}
    </div>
  );

  if (hasSideImages) {
    return (
      <section className="w-full bg-white py-14 md:py-24">
        <div className="container mx-auto grid max-w-[1360px] items-center gap-10 px-5 md:grid-cols-[minmax(0,0.72fr)_minmax(0,1.3fr)_minmax(0,0.72fr)] md:gap-8 md:px-10">
          {image ? (
            <div className="group overflow-hidden rounded-[16px] border border-black/5">
              <img
                src={image}
                alt=""
                loading="lazy"
                className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
              />
            </div>
          ) : (
            <div className="hidden md:block" />
          )}
          {renderTextBlock()}
          {secondaryImage ? (
            <div className="group overflow-hidden rounded-[16px] border border-black/5">
              <img
                src={secondaryImage}
                alt=""
                loading="lazy"
                className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
              />
            </div>
          ) : (
            <div className="hidden md:block" />
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="w-full bg-white py-14 md:py-20">
      <div className="container mx-auto max-w-3xl px-5 md:px-10">
        {renderTextBlock()}
      </div>
    </section>
  );
};

export default RichText;
