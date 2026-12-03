import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';

interface BannerItem {
  image?: string;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  ctaText?: string;
  link?: string;
}

interface ShofyBannersProps {
  settings?: {
    items?: unknown;
    title?: string;
  };
}

const isBannerItem = (value: unknown): value is BannerItem =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const parseItems = (value: unknown): BannerItem[] => {
  if (Array.isArray(value)) {
    return value.filter(isBannerItem);
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n/)
      .map((line) => line.split('|').map((part) => part.trim()))
      .filter((parts) => parts.some(Boolean))
      .map(([image, eyebrow, title, subtitle, ctaText, link]) => ({
        image,
        eyebrow,
        title,
        subtitle,
        ctaText,
        link,
      }))
      .filter((item) => item.image || item.title);
  }

  return [];
};

const ShofyBanners: React.FC<ShofyBannersProps> = ({ settings }) => {
  const location = useLocation();
  const items = parseItems(settings?.items).slice(0, 2);

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="w-full bg-background py-4 md:py-6">
      {settings?.title ? <h1 className="sr-only">{settings.title}</h1> : null}
      <div className="container px-4 md:px-6">
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item, index) => {
            const href = item.link
              ? buildStorefrontPath(
                  location.pathname,
                  item.link.startsWith('/') ? item.link : `/${item.link}`,
                  location.search,
                )
              : '/shop';

            return (
              <Link
                key={`${item.title || 'banner'}-${index}`}
                to={href}
                className="group relative block h-[300px] overflow-hidden rounded-lg bg-muted md:h-[360px]"
              >
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.title || ''}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : null}
                <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(1,15,28,0.82)_0%,rgba(1,15,28,0.12)_70%)]" />
                <div className="absolute inset-x-0 bottom-0 z-10 p-6 text-start text-white md:p-7">
                  {item.eyebrow ? (
                    <span className="inline-flex rounded-full bg-accent px-3 py-1 text-[11px] font-black text-accent-foreground">
                      {item.eyebrow}
                    </span>
                  ) : null}
                  {item.title ? (
                    <h3 className="mt-2 font-heading text-2xl font-black leading-tight md:text-3xl">
                      {item.title}
                    </h3>
                  ) : null}
                  {item.subtitle ? (
                    <p className="mt-1.5 max-w-md text-sm leading-6 text-white/80">
                      {item.subtitle}
                    </p>
                  ) : null}
                  {item.ctaText ? (
                    <span className="mt-4 inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2.5 text-xs font-black text-accent-foreground">
                      {item.ctaText}
                      <span aria-hidden="true">←</span>
                    </span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default ShofyBanners;
