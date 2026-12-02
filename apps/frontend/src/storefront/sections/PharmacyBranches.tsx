import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clock, MapPin, Navigation, Phone } from 'lucide-react';
import { buildStorefrontPath } from '../utils/paths';

interface BranchItem {
  name?: string;
  area?: string;
  address?: string;
  hours?: string;
  phone?: string;
  mapUrl?: string;
}

interface PharmacyBranchesProps {
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    branches?: unknown;
    ctaText?: string;
    ctaLink?: string;
  };
}

const isBranchItem = (value: unknown): value is BranchItem =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  typeof (value as BranchItem).name === 'string' &&
  typeof (value as BranchItem).address === 'string';

const parseBranches = (value: unknown): BranchItem[] => {
  if (Array.isArray(value)) {
    return value.filter(isBranchItem);
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n/)
      .map((line) => line.split('|').map((part) => part.trim()))
      .filter((parts) => parts.some(Boolean))
      .map(([name, area, address, hours, phone, mapUrl]) => ({
        name,
        area,
        address,
        hours,
        phone,
        mapUrl,
      }))
      .filter((branch) => branch.name && branch.address);
  }

  return [];
};

const isExternalHref = (href: string) => /^(https?:\/\/|mailto:|tel:)/i.test(href);

const PharmacyBranches: React.FC<PharmacyBranchesProps> = ({ settings }) => {
  const location = useLocation();
  const branches = parseBranches(settings?.branches);

  if (branches.length === 0) {
    return null;
  }

  const title = settings?.title?.trim() || 'فروع الصيدلية';
  const subtitle = settings?.subtitle?.trim() || '';
  const badge = settings?.badge?.trim() || '';
  const ctaText = settings?.ctaText?.trim() || '';
  const ctaLink = settings?.ctaLink?.trim() || '';
  const resolvedCtaLink = ctaLink
    ? isExternalHref(ctaLink)
      ? ctaLink
      : buildStorefrontPath(
          location.pathname,
          ctaLink.startsWith('/') ? ctaLink : `/${ctaLink}`,
          location.search,
        )
    : '';

  return (
    <section className="w-full border-t border-border bg-muted/30 py-12 md:py-16">
      <div className="container px-4 md:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 max-w-2xl text-start">
            {badge ? (
              <span className="inline-flex rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 text-xs font-black text-primary">
                {badge}
              </span>
            ) : null}
            <h2 className="mt-3 font-heading text-3xl font-black tracking-tight text-foreground md:text-4xl">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-2 text-sm leading-7 text-muted-foreground md:text-base">
                {subtitle}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {branches.map((branch, index) => {
              const phoneHref = branch.phone
                ? `tel:${branch.phone.replace(/[^\d+]/g, '')}`
                : '';

              return (
                <article
                  key={`${branch.name}-${index}`}
                  className="flex flex-col justify-between rounded-3xl border border-border bg-card p-6 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        {branch.area ? (
                          <p className="text-xs font-bold text-primary">{branch.area}</p>
                        ) : null}
                        <h3 className="mt-1 font-heading text-xl font-bold text-foreground">
                          {branch.name}
                        </h3>
                      </div>
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <MapPin className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>

                    <p className="mt-3 text-sm leading-7 text-muted-foreground">
                      {branch.address}
                    </p>

                    <div className="mt-4 space-y-2 text-sm">
                      {branch.hours ? (
                        <p className="flex items-center gap-2 text-muted-foreground">
                          <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                          <span>{branch.hours}</span>
                        </p>
                      ) : null}
                      {branch.phone ? (
                        <a
                          href={phoneHref}
                          className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-primary"
                        >
                          <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                          <bdi dir="ltr">{branch.phone}</bdi>
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {branch.mapUrl ? (
                    <a
                      href={branch.mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline"
                    >
                      <Navigation className="h-4 w-4" aria-hidden="true" />
                      الاتجاهات على الخريطة
                    </a>
                  ) : null}
                </article>
              );
            })}
          </div>

          {ctaText && resolvedCtaLink ? (
            <div className="mt-8 text-center">
              {isExternalHref(resolvedCtaLink) ? (
                <a
                  href={resolvedCtaLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-7 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {ctaText}
                </a>
              ) : (
                <Link
                  to={resolvedCtaLink}
                  className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-7 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  {ctaText}
                </Link>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default PharmacyBranches;
