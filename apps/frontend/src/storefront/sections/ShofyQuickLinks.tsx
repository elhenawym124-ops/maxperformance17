import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';

interface QuickLinkItem {
  title?: string;
  image?: string;
  link?: string;
}

interface ShofyQuickLinksProps {
  settings?: {
    title?: string;
    subtitle?: string;
    ctaText?: string;
    ctaLink?: string;
    items?: unknown;
  };
}

const isQuickLinkItem = (value: unknown): value is QuickLinkItem =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  typeof (value as QuickLinkItem).title === 'string';

const parseItems = (value: unknown): QuickLinkItem[] => {
  if (Array.isArray(value)) {
    return value.filter(isQuickLinkItem);
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n/)
      .map((line) => line.split('|').map((part) => part.trim()))
      .filter((parts) => parts.some(Boolean))
      .map(([title, image, link]) => ({ title, image, link }))
      .filter((item) => item.title);
  }

  return [];
};

const ShofyQuickLinks: React.FC<ShofyQuickLinksProps> = ({ settings }) => {
  const location = useLocation();
  const items = parseItems(settings?.items);

  if (items.length === 0) {
    return null;
  }

  const title = settings?.title?.trim() || '';
  const subtitle = settings?.subtitle?.trim() || '';
  const ctaText = settings?.ctaText?.trim() || '';
  const ctaLink = settings?.ctaLink?.trim() || '';
  const resolvedCtaLink = ctaLink
    ? buildStorefrontPath(
        location.pathname,
        ctaLink.startsWith('/') ? ctaLink : `/${ctaLink}`,
        location.search,
      )
    : '';

  return (
    <section className="w-full bg-background py-3">
      <div className="container px-4 md:px-6">
        {(title || ctaText) && (
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              {title ? (
                <h2 className="font-heading text-xl font-black text-foreground md:text-2xl">
                  {title}
                </h2>
              ) : null}
              {subtitle ? (
                <p className="mt-1 text-xs text-muted-foreground md:text-sm">{subtitle}</p>
              ) : null}
            </div>
            {ctaText && resolvedCtaLink ? (
              <Link
                to={resolvedCtaLink}
                className="shrink-0 text-xs font-bold text-primary underline-offset-4 hover:underline"
              >
                {ctaText}
              </Link>
            ) : null}
          </div>
        )}

        <div className="flex snap-x gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin] [scrollbar-color:hsl(var(--primary))_transparent] md:grid md:grid-cols-12 md:gap-2 md:overflow-visible">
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
                key={`${item.title}-${index}`}
                to={href}
                className="group flex w-[97px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-lg border border-border/70 bg-card px-1.5 pb-2 pt-1.5 text-center transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm md:w-auto"
              >
                <div className="flex h-[116px] w-full items-center justify-center overflow-hidden rounded-md bg-muted/40 md:h-[135px]">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : null}
                </div>
                <span className="line-clamp-2 min-h-[28px] text-[10px] font-bold leading-4 text-foreground">
                  {item.title}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default ShofyQuickLinks;
