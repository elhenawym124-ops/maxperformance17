import React from 'react';
import { Link } from 'react-router-dom';
import { BABY_CATEGORIES, BABY_SHOP_ASSETS, BABY_SERVICES } from './babyShopData';
import { useBabyShopLink } from './useBabyShopLink';

const RAINBOW = [
  'var(--baby-mint-deep)',
  'var(--baby-sky)',
  'var(--baby-pink)',
  'var(--baby-yellow)',
  'var(--baby-purple)',
  'var(--baby-coral)',
];

const RainbowWord: React.FC<{ word: string; className?: string }> = ({ word, className = '' }) => (
  <span dir="ltr" className={`inline-flex ${className}`}>
    {word.split('').map((letter, index) => (
      <span key={`${letter}-${index}`} style={{ color: RAINBOW[index % RAINBOW.length] }}>
        {letter === ' ' ? '\u00A0' : letter}
      </span>
    ))}
  </span>
);

export const BabyShopHero: React.FC = () => {
  const link = useBabyShopLink();
  return (
    <section className="w-full bg-white">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="grid grid-cols-1 gap-[3px] md:grid-cols-2">
          <div className="baby-shop-hero__big relative flex min-h-[26rem] items-center justify-center overflow-hidden px-6 py-14 text-center md:min-h-[36rem] md:justify-end lg:min-h-[46rem]">
            <img
              src={`${BABY_SHOP_ASSETS}/hero-slide-1.jpg`}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full scale-x-[-1] object-cover object-center"
            />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.15),rgba(255,255,255,0.38)_45%,rgba(255,255,255,0.2))]" aria-hidden="true" />
            <div className="relative z-10 flex w-full max-w-xl flex-col items-center md:max-w-[58%] lg:max-w-[54%]">
              <span className="baby-shop-display text-[clamp(1rem,2.2vw,1.4rem)] uppercase tracking-[0.24em] text-[var(--baby-mint-deep)]">
                عالم البيبي
              </span>
              <span className="baby-shop-display mt-2 text-[clamp(1.4rem,3.2vw,2rem)] uppercase tracking-[0.14em] text-[var(--baby-heading-soft)]">
                SMARTBABY
              </span>
              <RainbowWord word="BIG SALE" className="baby-shop-display mt-4 text-[clamp(2.2rem,5.4vw,4.2rem)] leading-none" />
              <p className="baby-shop-display mt-2 text-[clamp(1.7rem,4.8vw,3.4rem)] leading-none text-[var(--baby-ink)]">
                خصم <span className="text-[var(--baby-pink)]">80%</span>
              </p>
              <p className="mt-3 max-w-md text-sm font-semibold leading-7 text-[var(--baby-body)] md:text-base">
                على مختارات مستلزمات البيبي — لفترة محدودة ولحد نفاد الكمية.
              </p>
              <Link
                to={link('/shop')}
                className="baby-shop-hero__cta mt-7 inline-flex min-h-12 items-center justify-center rounded-full px-9 text-xs"
              >
                تسوق الآن
              </Link>
            </div>
          </div>

          <div className="grid grid-rows-2 gap-[3px]">
            <div className="baby-shop-hero__pink relative flex min-h-[17rem] items-center overflow-hidden px-6 py-10 md:min-h-[22.8rem]">
              <img
                src={`${BABY_SHOP_ASSETS}/slide-2.jpg`}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full scale-x-[-1] object-cover"
              />
              <div className="relative z-10 w-full max-w-[58%] text-start text-white lg:max-w-[54%]">
                <span className="inline-flex border-2 border-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em]">
                  عرض ساخن
                </span>
                <p className="baby-shop-display mt-2 text-[clamp(2.5rem,6vw,4.4rem)] leading-none">20%</p>
                <p className="baby-shop-display mt-1 text-[clamp(0.95rem,2.1vw,1.3rem)] uppercase tracking-[0.16em]">
                  مجموعة جديدة
                </p>
                <Link
                  to={link('/shop?sort=new')}
                  className="baby-shop-hero__cta baby-shop-hero__cta--white mt-4 inline-flex min-h-10 items-center justify-center rounded-full px-7 text-[11px]"
                >
                  اشتري الآن
                </Link>
              </div>
            </div>

            <div className="baby-shop-hero__cyan relative flex min-h-[17rem] items-center overflow-hidden px-6 py-10 md:min-h-[22.8rem]">
              <div className="relative z-10 w-full max-w-[58%] text-start text-white lg:max-w-[54%]">
                <RainbowWord word="SALE" className="baby-shop-display text-[clamp(2.4rem,5.8vw,4rem)] leading-none" />
                <p className="baby-shop-display mt-2 text-[clamp(0.95rem,2vw,1.25rem)] uppercase tracking-[0.16em]">
                  مجموعة جديدة
                </p>
                <Link
                  to={link('/sale')}
                  className="baby-shop-hero__cta baby-shop-hero__cta--white mt-4 inline-flex min-h-10 items-center justify-center rounded-full px-7 text-[11px]"
                >
                  اشتري الآن
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export const BabyShopServices: React.FC = () => (
  <section className="baby-shop-pattern-sides relative w-full overflow-hidden bg-white py-14 md:py-16">
    <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 md:px-8">
      <div className="text-center">
        <img
          src={`${BABY_SHOP_ASSETS}/services-title-img.png`}
          alt=""
          aria-hidden="true"
          className="baby-shop-section-title__deco"
        />
        <h2 className="baby-shop-section-title">خدماتنا</h2>
      </div>

      <div className="mt-9 grid grid-cols-2 gap-x-5 gap-y-9 md:grid-cols-5 md:gap-x-7">
        {BABY_SERVICES.map((service) => (
          <div key={service.title} className="flex flex-col items-center text-center">
            <img
              src={service.icon}
              alt=""
              loading="lazy"
              className="h-12 w-12 object-contain transition-transform duration-500 hover:scale-110"
            />
            <h3 className={`baby-shop-display mt-4 text-[15px] uppercase tracking-[0.06em] md:text-[17px] ${service.tone}`}>
              {service.title}
            </h3>
            <p className="mt-2 max-w-[11.5rem] text-[11.5px] leading-5 text-[var(--baby-muted)]">
              {service.description}
            </p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export const BabyShopCategories: React.FC = () => {
  const link = useBabyShopLink();
  const columns = [
    BABY_CATEGORIES.slice(0, 2),
    BABY_CATEGORIES.slice(2, 4),
    BABY_CATEGORIES.slice(4, 6),
  ];

  return (
    <section className="relative w-full overflow-hidden bg-white pb-12 pt-8 md:pb-16">
      <div className="baby-shop-confetti-categories pointer-events-none absolute inset-y-0 start-0 w-16 md:w-28" aria-hidden="true" />
      <div className="baby-shop-confetti-categories pointer-events-none absolute inset-y-0 end-0 w-16 md:w-28" aria-hidden="true" />

      <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 md:px-8">
        <div className="text-center">
          <img
            src={`${BABY_SHOP_ASSETS}/services-title-img.png`}
            alt=""
            aria-hidden="true"
            className="baby-shop-section-title__deco"
          />
          <h2 className="baby-shop-section-title">الأقسام</h2>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-[3px] md:grid-cols-3">
          {columns.map((column, columnIndex) => (
            <div key={`baby-cat-col-${columnIndex}`} className="contents md:flex md:flex-col md:gap-[3px]">
              {column.map((category) => (
                <Link
                  key={category.title}
                  to={link(category.link)}
                  className={`baby-shop-cat-tile ${category.tone} ${category.heightClass}`}
                >
                  <span className="relative z-10 block">
                    <span className="baby-shop-display block text-[clamp(1.35rem,2.8vw,2.15rem)] leading-tight text-white drop-shadow-sm">
                      {category.title}
                    </span>
                    <span className="mt-2 block text-[11px] font-semibold tracking-wide text-white/90">
                      {category.countLabel}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
