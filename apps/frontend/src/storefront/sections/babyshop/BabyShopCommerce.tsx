import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Product } from '../../hooks/useProducts';
import { BabyShopProductCard } from './BabyShopProductCard';
import { BABY_BLOG_POSTS, BABY_FALLBACK_TABS, BABY_SHOP_ASSETS } from './babyShopData';
import { useBabyShopLink } from './useBabyShopLink';

interface BabyShopTabsProps {
  products: Product[];
  isLoading?: boolean;
  currency: string;
}

export const BabyShopTabs: React.FC<BabyShopTabsProps> = ({ products, isLoading, currency }) => {
  const link = useBabyShopLink();
  const tabs = useMemo(() => {
    const names = Array.from(
      new Set(
        products
          .map((product) => (product.category?.name || '').trim())
          .filter(Boolean),
      ),
    );
    if (names.length >= 2) {
      return products.length >= 5 ? ['كل المنتجات', ...names.slice(0, 4)] : names.slice(0, 4);
    }
    return BABY_FALLBACK_TABS;
  }, [products]);

  const [activeTab, setActiveTab] = useState<string>('');
  const resolvedTab = activeTab && tabs.includes(activeTab) ? activeTab : tabs[0];
  const visibleProducts = useMemo(() => {
    if (!products.length) return [];
    if (resolvedTab === 'كل المنتجات') return products.slice(0, 8);
    const filtered = products.filter(
      (product) => (product.category?.name || '').trim() === resolvedTab,
    );
    return (filtered.length ? filtered : products).slice(0, 8);
  }, [products, resolvedTab]);

  return (
    <section className="relative w-full overflow-hidden bg-white pb-14 pt-6 md:pb-16">
      <div className="baby-shop-confetti-shop pointer-events-none absolute inset-y-0 start-0 w-12 md:w-24" aria-hidden="true" />
      <div className="baby-shop-confetti-shop pointer-events-none absolute inset-y-0 end-0 w-12 md:w-24" aria-hidden="true" />

      <div className="relative z-10 mx-auto w-full max-w-[1280px] px-5 md:px-8">
        <div className="text-center">
          <img
            src={`${BABY_SHOP_ASSETS}/title-img.png`}
            alt=""
            aria-hidden="true"
            className="baby-shop-section-title__deco"
          />
          <h2 className="baby-shop-section-title">المتجر</h2>
        </div>

        <div className="mt-7 flex flex-wrap items-stretch justify-center gap-x-8 gap-y-2 border-b border-[var(--baby-line)]">
          {tabs.map((tab) => {
            const active = tab === resolvedTab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`relative min-h-12 px-6 text-[12px] font-bold uppercase tracking-[0.12em] transition-colors ${
                  active
                    ? 'bg-[var(--baby-mint)] text-white'
                    : 'text-[var(--baby-ink)] hover:text-[var(--baby-mint-deep)]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="mt-10 grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={`baby-skeleton-${index}`} className="animate-pulse">
                <div className="aspect-square rounded-[1.35rem] bg-[var(--baby-mint-soft)]" />
                <div className="mx-auto mt-4 h-2.5 w-20 rounded-full bg-[var(--baby-mint-soft)]" />
                <div className="mx-auto mt-2 h-3 w-32 rounded-full bg-[var(--baby-mint-soft)]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-4 md:gap-x-7">
            {visibleProducts.map((product) => (
              <BabyShopProductCard key={product.id} product={product} currency={currency} />
            ))}
          </div>
        )}

        <div className="mt-10 text-center">
          <Link
            to={link('/shop')}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--baby-mint)] px-8 text-[11px] font-bold uppercase tracking-[0.18em] text-white transition-colors hover:bg-[var(--baby-mint-deep)]"
          >
            عرض كل المنتجات
          </Link>
        </div>
      </div>
    </section>
  );
};

export const BabyShopBlog: React.FC = () => {
  const link = useBabyShopLink();
  return (
    <section className="relative w-full overflow-hidden bg-white py-14 md:py-16">
      <div className="baby-shop-confetti-blog pointer-events-none absolute inset-y-0 start-0 w-20 md:w-40" aria-hidden="true" />
      <div className="baby-shop-confetti-blog pointer-events-none absolute inset-y-0 end-0 w-20 md:w-40" aria-hidden="true" />

      <div className="relative z-10 mx-auto w-full max-w-[1180px] px-5 md:px-8">
        <div className="text-center">
          <h2 className="baby-shop-section-title">المدونة</h2>
        </div>

        <div className="mt-9 space-y-10">
          {BABY_BLOG_POSTS.map((post, index) => (
            <article
              key={post.title}
              className="grid items-center gap-6 md:grid-cols-2 md:gap-10"
            >
              <Link
                to={link('/shop')}
                className={`block overflow-hidden bg-[var(--baby-mint-soft)] ${
                  index % 2 === 1 ? 'md:order-2' : ''
                }`}
              >
                <img
                  src={post.image}
                  alt={post.title}
                  loading="lazy"
                  className="aspect-[600/550] w-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </Link>

              <div className="text-center md:text-start">
                <h3 className="baby-shop-display text-[clamp(1.2rem,2.2vw,1.65rem)] leading-snug text-[var(--baby-ink)]">
                  {post.title}
                </h3>
                <p className="mt-3 text-[12.5px] leading-7 text-[var(--baby-muted)]">
                  {post.excerpt}
                </p>
                <Link
                  to={link('/shop')}
                  className="mt-4 inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--baby-mint-deep)] transition-opacity hover:opacity-75"
                >
                  اقرأ المزيد
                  <span aria-hidden="true">→</span>
                </Link>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[var(--baby-line)] pt-4 text-[11px] text-[var(--baby-muted)] md:justify-start">
                  <span>بواسطة {post.author}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <rect width="18" height="18" x="3" y="4" rx="2" />
                      <path d="M16 2v4M8 2v4M3 10h18" />
                    </svg>
                    {post.date}
                  </span>
                  <span>{post.comments}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export const BabyShopNewsletter: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <section className="relative w-full overflow-hidden bg-[var(--baby-mint)] py-12 text-white md:py-14">
      <div className="baby-shop-confetti-newsletter pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative z-10 mx-auto flex w-full max-w-[1080px] flex-col items-center gap-6 px-5 text-center md:flex-row md:justify-between md:px-8 md:text-start">
        <div>
          <h2 className="baby-shop-display text-[clamp(1.7rem,4vw,2.2rem)] uppercase tracking-[0.08em]">
            النشرة البريدية
          </h2>
          <p className="mt-1 text-[13px] text-white/90">
            اشتركي واحصلي على خصم 15% على أول طلب + هدية صغيرة.
          </p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!email.trim()) return;
            setSubmitted(true);
            setEmail('');
          }}
          className="flex w-full max-w-[430px] items-center gap-2 rounded-full bg-white p-1.5 ps-5"
        >
          <label htmlFor="baby-shop-newsletter-email" className="sr-only">
            البريد الإلكتروني
          </label>
          <input
            id="baby-shop-newsletter-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setSubmitted(false);
            }}
            placeholder="اكتبي بريدك الإلكتروني"
            className="min-w-0 flex-1 border-none bg-transparent py-2 text-[12px] text-[var(--baby-ink)] outline-none placeholder:text-[var(--baby-muted)]"
          />
          <button
            type="submit"
            className="min-h-9 rounded-full bg-[var(--baby-mint)] px-5 text-[11px] font-bold uppercase tracking-[0.12em] text-white ring-1 ring-white/70 transition-colors hover:bg-[var(--baby-mint-deep)]"
          >
            اشتراك
          </button>
        </form>
      </div>
      {submitted ? (
        <p className="relative z-10 mt-3 text-center text-[11px] text-white" role="status">
          تم تسجيل بريدك — استلمي كوبون الخصم على الإيميل.
        </p>
      ) : null}
    </section>
  );
};
