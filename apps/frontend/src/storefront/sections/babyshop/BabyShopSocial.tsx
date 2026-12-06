import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { BABY_BRANDS, BABY_SHOP_ASSETS, BABY_TESTIMONIALS } from './babyShopData';
import { useBabyShopLink } from './useBabyShopLink';

export const BabyShopMarquee: React.FC = () => {
  const link = useBabyShopLink();
  const marqueeText = 'مجموعة جديدة • عرض ساخن للصغار • SMARTBABY • خصومات تصل إلى 80% • ';

  return (
    <section className="relative w-full overflow-hidden bg-white py-0">
      <div className="mx-auto flex w-full max-w-[1440px] items-stretch">
        <Link
          to={link('/sale')}
          className="relative flex min-h-[8.5rem] w-[46%] shrink-0 items-center overflow-hidden px-6 text-white md:w-[30%] md:px-10"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[var(--baby-purple)] bg-cover bg-center opacity-90"
            style={{ backgroundImage: `url('${BABY_SHOP_ASSETS}/slide-4.jpg')` }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundColor: 'var(--baby-purple)', opacity: 0.55 }}
          />
          <span className="relative z-10 block">
            <span className="baby-shop-display block text-[clamp(1.3rem,3vw,2rem)] uppercase leading-tight">
              عرض ساخن
            </span>
            <span className="mt-1 block text-[11px] font-semibold uppercase tracking-[0.2em] text-white/90">
              للصغار
            </span>
          </span>
        </Link>

        <div className="relative flex min-w-0 flex-1 items-center overflow-hidden">
          <div className="baby-shop-marquee items-center">
            {[0, 1].map((copy) => (
              <div key={`baby-marquee-${copy}`} className="flex shrink-0 items-center">
                {[0, 1, 2, 3].map((item) => (
                  <span
                    key={`baby-marquee-item-${copy}-${item}`}
                    className="baby-shop-display whitespace-nowrap px-4 text-[clamp(1.35rem,3.6vw,2.5rem)] uppercase tracking-[0.02em] text-[var(--baby-ink)]"
                  >
                    {marqueeText}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export const BabyShopTestimonials: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const active = BABY_TESTIMONIALS[activeIndex] ?? BABY_TESTIMONIALS[0]!;
  const move = (direction: -1 | 1) => {
    setActiveIndex((current) => {
      const next = current + direction;
      if (next < 0) return BABY_TESTIMONIALS.length - 1;
      if (next >= BABY_TESTIMONIALS.length) return 0;
      return next;
    });
  };

  return (
    <section className="baby-shop-confetti-testimonials relative w-full overflow-hidden bg-white py-14 md:py-16">
      <div className="relative z-10 mx-auto w-full max-w-[1080px] px-5 text-center md:px-8">
        <div>
          <img
            src={`${BABY_SHOP_ASSETS}/services-title-img.png`}
            alt=""
            aria-hidden="true"
            className="baby-shop-section-title__deco"
          />
          <h2 className="baby-shop-section-title">آراء الأمهات</h2>
        </div>

        <div className="mx-auto mt-8 max-w-2xl" aria-live="polite">
          <img
            src={active.avatar}
            alt={active.name}
            loading="lazy"
            className="baby-shop-testimonial-avatar mx-auto"
          />
          <h3 className="baby-shop-display mt-4 text-[15px] uppercase tracking-[0.12em] text-[var(--baby-ink)]">
            {active.name}
          </h3>
          <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-[var(--baby-muted)]">
            {active.role}
          </p>
          <p className="mt-4 text-[13px] leading-7 text-[var(--baby-muted)] md:text-sm">
            “{active.quote}”
          </p>
        </div>

        <div className="mt-7 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => move(-1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--baby-ink)] shadow-[0_13px_17px_-12px_rgba(0,0,0,0.35)] transition-transform hover:-translate-x-0.5"
            aria-label="الرأي السابق"
          >
            <span aria-hidden="true">→</span>
          </button>
          <div className="flex items-center gap-1.5">
            {BABY_TESTIMONIALS.map((testimonial, index) => (
              <button
                key={testimonial.name}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`عرض رأي ${testimonial.name}`}
                aria-current={index === activeIndex}
                className={`h-2 rounded-full transition-all ${
                  index === activeIndex
                    ? 'w-6 bg-[var(--baby-mint-deep)]'
                    : 'w-2 bg-[var(--baby-line)]'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => move(1)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--baby-ink)] shadow-[0_13px_17px_-12px_rgba(0,0,0,0.35)] transition-transform hover:translate-x-0.5"
            aria-label="الرأي التالي"
          >
            <span aria-hidden="true">←</span>
          </button>
        </div>
      </div>
    </section>
  );
};

export const BabyShopBrands: React.FC = () => (
  <section className="w-full bg-white py-8 md:py-10">
    <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-center gap-x-10 gap-y-6 px-5 md:justify-between md:px-8">
      {BABY_BRANDS.map((logo, index) => (
        <img
          key={logo}
          src={logo}
          alt={`براند ${index + 1}`}
          loading="lazy"
          className="h-10 w-auto max-w-[110px] object-contain opacity-90 transition-opacity hover:opacity-100 md:h-11"
        />
      ))}
    </div>
  </section>
);
