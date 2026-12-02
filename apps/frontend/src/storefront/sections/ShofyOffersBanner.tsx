import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';

interface ShofyOffersBannerProps {
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    ctaText?: string;
    ctaLink?: string;
    endAt?: string;
  };
}

const pad = (value: number) => String(Math.max(0, value)).padStart(2, '0');

const useRemaining = (endAt?: string) => {
  const target = useMemo(() => {
    const parsed = endAt ? Date.parse(endAt) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : Date.now() + 2 * 24 * 60 * 60 * 1000;
  }, [endAt]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalSeconds = Math.max(0, Math.floor((target - now) / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};

const ShofyOffersBanner: React.FC<ShofyOffersBannerProps> = ({ settings }) => {
  const location = useLocation();
  const remaining = useRemaining(settings?.endAt);
  const badge = settings?.badge?.trim() || 'عروض الأسبوع';
  const title = settings?.title?.trim() || 'خصومات تصل إلى 70%';
  const subtitle = settings?.subtitle?.trim() || '';
  const ctaText = settings?.ctaText?.trim() || 'عرض الكل';
  const ctaLink = settings?.ctaLink?.trim() || '/sale';
  const href = buildStorefrontPath(
    location.pathname,
    ctaLink.startsWith('/') ? ctaLink : `/${ctaLink}`,
    location.search,
  );

  const cells = [
    { value: remaining.days, label: 'يوم' },
    { value: remaining.hours, label: 'ساعة' },
    { value: remaining.minutes, label: 'دقيقة' },
    { value: remaining.seconds, label: 'ثانية' },
  ];

  return (
    <section className="w-full bg-background py-4 md:py-5">
      <div className="container px-4 md:px-6">
        <div className="relative overflow-hidden rounded-2xl bg-primary px-5 py-6 text-primary-foreground md:px-10 md:py-7">
          <div className="pointer-events-none absolute -top-16 start-1/3 h-48 w-48 rounded-full bg-accent/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 end-10 h-44 w-44 rounded-full bg-white/10 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl text-start">
              <span className="inline-flex rounded-full bg-accent px-3 py-1 text-[11px] font-black text-accent-foreground">
                {badge}
              </span>
              <h2 className="mt-2.5 font-heading text-2xl font-black leading-tight md:text-3xl">
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-1.5 text-sm leading-6 text-primary-foreground/80">
                  {subtitle}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col items-start gap-3 md:items-end">
              <div className="flex items-center gap-1.5" dir="rtl">
                {cells.map((cell) => (
                  <span
                    key={cell.label}
                    className="flex h-[54px] min-w-[54px] flex-col items-center justify-center rounded-lg bg-white/12 px-2 backdrop-blur"
                  >
                    <bdi dir="ltr" className="font-heading text-lg font-black leading-none tabular-nums">
                      {pad(cell.value)}
                    </bdi>
                    <span className="mt-1 text-[9px] font-semibold text-primary-foreground/75">
                      {cell.label}
                    </span>
                  </span>
                ))}
              </div>

              <Link
                to={href}
                className="inline-flex min-h-[42px] items-center justify-center rounded-md bg-accent px-7 py-2.5 text-sm font-black text-accent-foreground transition-colors hover:bg-accent/90"
              >
                {ctaText}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ShofyOffersBanner;
