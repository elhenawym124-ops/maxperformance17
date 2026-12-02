import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';

interface PosterItem {
  image?: string;
  title?: string;
  subtitle?: string;
  link?: string;
}

interface ShofyPosterGridProps {
  settings?: {
    title?: string;
    subtitle?: string;
    items?: unknown;
  };
}

const isPosterItem = (value: unknown): value is PosterItem =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const parseItems = (value: unknown): PosterItem[] => {
  if (Array.isArray(value)) {
    return value.filter(isPosterItem);
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n/)
      .map((line) => line.split('|').map((part) => part.trim()))
      .filter((parts) => parts.some(Boolean))
      .map(([image, title, subtitle, link]) => ({ image, title, subtitle, link }))
      .filter((item) => item.image || item.title);
  }

  return [];
};

const ShofyPosterGrid: React.FC<ShofyPosterGridProps> = ({ settings }) => {
  const location = useLocation();
  const items = parseItems(settings?.items).slice(0, 4);
  const title = settings?.title?.trim() || '';
  const subtitle = settings?.subtitle?.trim() || '';

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="w-full bg-background py-4 md:py-6">
      <div className="container px-4 md:px-6">
        {title || subtitle ? (
          <div className="mb-5 text-center">
            {title ? (
              <h2 className="font-heading text-2xl font-black text-foreground md:text-3xl">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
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
                key={`${item.title || 'poster'}-${index}`}
                to={href}
                className="group relative block aspect-[3/4] overflow-hidden rounded-lg bg-muted"
              >
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.title || ''}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                ) : null}
                <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(1,15,28,0.7)_0%,rgba(1,15,28,0.02)_60%)]" />
                <div className="absolute inset-x-0 bottom-0 z-10 p-4 text-start text-white">
                  {item.title ? (
                    <h3 className="font-heading text-lg font-black leading-tight">
                      {item.title}
                    </h3>
                  ) : null}
                  {item.subtitle ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/80">
                      {item.subtitle}
                    </p>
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

export default ShofyPosterGrid;
