import React, { useState } from 'react';
import { useStorefrontTheme } from '../engine/ThemeProvider';

interface ReviewItem {
  name?: string;
  role?: string;
  quote?: string;
  avatar?: string;
  rating?: number | string;
}

interface ReviewsProps {
  section?: { variant?: string };
  settings?: {
    title?: string;
    subtitle?: string;
    intro?: string;
    reviews?: ReviewItem[] | string;
  };
}

const REVIEW_VARIANTS = new Set(['standard', 'circle', 'cards', 'farmison-reviews']);

const normalizeVariant = (value: unknown): string => {
  const normalizedValue = String(value || '').trim().toLowerCase();
  return REVIEW_VARIANTS.has(normalizedValue) ? normalizedValue : 'circle';
};

const parseReviews = (value: ReviewsProps['settings'] extends undefined ? never : unknown): ReviewItem[] => {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return [];
  }
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name = '', role = '', quote = '', avatar = '', rating = ''] = line
        .split('|')
        .map((part) => part.trim());
      return { name, role, quote, avatar, rating };
    });
};

const DEFAULT_REVIEWS: ReviewItem[] = [
  { name: 'Mackle Johnathan', role: 'Manager', quote: 'The quality and fit are outstanding — every piece feels curated and premium.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle_45444.png', rating: 5 },
  { name: 'Noah Anderson', role: 'Stylist', quote: 'From the fabric to the stitching, everything reads intentional and timeless.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle93_3.png', rating: 5 },
  { name: 'Ava Thompson', role: 'Buyer', quote: 'Effortless to style and always gets compliments — my go-to wardrobe edit.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle45440.png', rating: 4 },
  { name: 'James Richardson', role: 'Director', quote: 'Professional, polished, and a seamless shopping experience start to finish.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle33_7.png', rating: 5 },
  { name: 'Olivia Bennett', role: 'Creator', quote: 'The color and size options made the decision effortless and exact.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--88396e42bdc4fabeb247862b7d9c51cef76aa494.jpg', rating: 5 },
  { name: 'Emma Wilson', role: 'Client', quote: 'Refined pieces that move beautifully from the office to the evening.', avatar: '/assets/themes/soft-graceful/soft-graceful--defaults--Rectangle96_7.png', rating: 4 },
];

const renderStars = (rating: number | string | undefined, isDark = false) => {
  const value = Number(rating) || 5;
  return (
    <div className={`flex justify-center gap-1 ${isDark ? 'text-[#d7b674]' : 'text-[#e16244]'}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg key={star} viewBox="0 0 24 24" className={`h-4 w-4 ${star <= value ? 'fill-current' : isDark ? 'fill-white/10' : 'fill-black/10'}`}>
          <path d="M12 2l2.9 6.26 6.6.63-5 4.4 1.5 6.5L12 16.9 5.99 19.79 7.5 13.29 2.5 8.89l6.6-.63L12 2z" />
        </svg>
      ))}
    </div>
  );
};

const Reviews: React.FC<ReviewsProps> = ({ section, settings }) => {
  const { theme } = useStorefrontTheme();
  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
      bgToken.includes('98%') ||
      bgToken.includes('95%') ||
      bgToken === '0 0% 100%',
  );
  const isDark =
    !isLight &&
    Boolean(
      theme?.id?.startsWith('tpl-06') ||
        theme?.id?.includes('noir') ||
        theme?.id?.includes('butcher') ||
        bgToken.includes('24 10%') ||
        bgToken.includes('0 0% 0%'),
    );
  const variant = normalizeVariant(section?.variant);
  const title = settings?.title || 'The Best Reviews From Clients';
  const intro =
    settings?.intro ||
    'Explore curated styles designed to bring effortless elegance and everyday confidence to every look.';
  const reviews = parseReviews(settings?.reviews);
  const resolvedReviews = reviews.length > 0 ? reviews : DEFAULT_REVIEWS;
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const activeReview =
    resolvedReviews[Math.min(active, resolvedReviews.length - 1)] ??
    resolvedReviews[0] ?? { name: '', role: '', quote: '' };

  if (variant === 'farmison-reviews') {
    const isRtl = theme?.direction === 'rtl';
    const scrollByStep = (direction: number) => {
      const track = trackRef.current;
      if (!track) return;
      const step = Math.max(track.clientWidth * 0.5, 280);
      track.scrollBy({ left: direction * step, behavior: 'smooth' });
    };

    return (
      <section
        dir={theme?.direction}
        className="w-full bg-[#F1EFE9] py-12 text-[#1C2B45]"
        aria-label={title}
      >
        <div className="mx-auto max-w-[1360px] px-5 md:px-10">
          <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[220px_1fr]">
            <div className="flex flex-col items-center justify-center gap-2.5 bg-[#1C2B45] px-5 py-7 text-center text-[#F9F9F8]">
              <span className="font-heading text-xl font-bold">
                {isRtl ? 'ممتاز' : 'Excellent'}
              </span>
              <div className="flex gap-1 text-[#F9F9F8]" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((star) => (
                  <svg key={star} viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                    <path d="M12 2l2.9 6.26 6.6.63-5 4.4 1.5 6.5L12 16.9 5.99 19.79 7.5 13.29 2.5 8.89l6.6-.63L12 2z" />
                  </svg>
                ))}
              </div>
              <span className="font-sans text-xs text-[#F9F9F8]/85">
                {intro || (isRtl ? 'متوسط ٤.٨ · ٣,٤٢٠ تقييم' : '4.8 average · 3,420 reviews')}
              </span>
            </div>

            <div className="flex min-w-0 flex-col justify-between">
              <div
                ref={trackRef}
                className="grid auto-cols-[85%] grid-flow-col gap-4 overflow-x-auto scroll-smooth sm:auto-cols-[calc(50%-8px)] xl:auto-cols-[calc(25%-12px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {resolvedReviews.map((review, index) => (
                  <article
                    key={`${review.name}-${index}`}
                    className="flex min-h-[200px] flex-col justify-between rounded-none bg-white p-5 text-[#1C2B45]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-heading text-sm font-bold text-[#1C2B45]">
                          {review.name}
                        </span>
                        <span className="font-sans text-[11px] text-[#465368]">
                          ✓ {isRtl ? 'عميل موثق' : 'Verified'}
                        </span>
                      </div>
                      <div className="flex gap-1 text-[#945D5E]" aria-hidden="true">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <svg key={star} viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
                            <path d="M12 2l2.9 6.26 6.6.63-5 4.4 1.5 6.5L12 16.9 5.99 19.79 7.5 13.29 2.5 8.89l6.6-.63L12 2z" />
                          </svg>
                        ))}
                      </div>
                      <p className="text-[15px] leading-relaxed text-[#1C2B45]">
                        “{review.quote}”
                      </p>
                    </div>
                    {review.role ? (
                      <span className="pt-3 font-sans text-xs text-[#465368]">{review.role}</span>
                    ) : null}
                  </article>
                ))}
              </div>

              <div className="mt-3.5 flex items-center justify-between">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => scrollByStep(isRtl ? 1 : -1)}
                    aria-label={isRtl ? 'التقييم السابق' : 'Previous reviews'}
                    className="inline-flex h-8 w-8 items-center justify-center border border-[#E6E2D8] bg-white text-sm text-[#1C2B45] transition-colors hover:bg-[#1C2B45] hover:text-white"
                  >
                    {isRtl ? '›' : '‹'}
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollByStep(isRtl ? -1 : 1)}
                    aria-label={isRtl ? 'التقييم التالي' : 'Next reviews'}
                    className="inline-flex h-8 w-8 items-center justify-center border border-[#E6E2D8] bg-white text-sm text-[#1C2B45] transition-colors hover:bg-[#1C2B45] hover:text-white"
                  >
                    {isRtl ? '‹' : '›'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="border border-[#E6E2D8] bg-white px-3.5 py-1.5 font-sans text-xs text-[#1C2B45] transition-colors hover:border-[#1C2B45]"
                >
                  {paused ? (isRtl ? '▶ تشغيل' : '▶ Play') : isRtl ? '❚❚ إيقاف مؤقت' : '❚❚ Pause'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isCards = variant === 'cards';

  if (isCards) {
    return (
      <section className={`w-full py-14 md:py-16 ${isDark ? 'bg-[#0b0908] border-t border-[#37312c] text-[#f4ead8]' : 'bg-white border-t border-[#e5e1d8] text-[#1c1c1c]'}`}>
        <div className="mx-auto max-w-[1440px] px-6 md:px-10">
          <div className="mb-10 text-center">
            <span className={`inline-block border-b pb-2 text-[11px] font-bold uppercase tracking-[0.26em] ${isDark ? 'border-[#8b6b3e] text-[#d7b674]' : 'border-[#4a5338] text-[#8d683b]'}`}>
              {theme?.direction === 'rtl' ? 'آراء العملاء · Trustpilot 4.6/5' : 'TRUSTED REVIEWS'}
            </span>
            <h2 className={`mt-3 font-heading text-3xl font-bold md:text-4xl ${isDark ? 'text-[#fff7e8]' : 'text-[#1c1c1c]'}`}>{title}</h2>
            {intro && <p className={`mx-auto mt-3 max-w-2xl text-sm leading-7 md:text-base ${isDark ? 'text-[#b7ab9c]' : 'text-[#524e48]'}`}>{intro}</p>}
          </div>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {resolvedReviews.map((review, index) => (
              <div
                key={`${review.name}-${index}`}
                className={`border p-6 transition-shadow duration-300 ${
                  isDark
                    ? 'rounded-[15px] border-[#37312c] bg-[#15110f] shadow-lg hover:border-[#8b6b3e]'
                    : 'rounded-none border-[#e6e1d6] bg-[#faf8f5] hover:shadow-sm'
                }`}
              >
                {isDark ? (
                  renderStars(review.rating, isDark)
                ) : (
                  <div className="flex items-center justify-center gap-[2px]" aria-label="5 stars">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <span
                        key={star}
                        className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[1px] bg-[#b5a25b] text-[11px] leading-none text-white"
                      >
                        ★
                      </span>
                    ))}
                  </div>
                )}
                <p className={`mt-4 text-sm leading-7 ${isDark ? 'text-[#e8decb]' : 'text-[#2b2a27]'}`}>“{review.quote}”</p>
                <div className="mt-5 flex items-center gap-3">
                  {review.avatar && <img src={review.avatar} alt={review.name || 'reviewer'} loading="lazy" className={`h-11 w-11 rounded-full object-cover border ${isDark ? 'border-[#8b6b3e]/40' : 'border-[#d5d1c7]'}`} />}
                  <div className="text-start">
                    <p className={`text-sm font-bold ${isDark ? 'text-[#fff7e8]' : 'text-[#1c1c1c]'}`}>{review.name}</p>
                    <p className={`text-xs ${isDark ? 'text-[#d7b674]' : 'text-[#6e6a64]'}`}>{review.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={`w-full overflow-hidden py-14 md:py-24 ${isDark ? 'bg-[#0b0908] border-t border-[#37312c] text-[#f4ead8]' : 'bg-white text-[#171717]'}`}>
      <div className="container mx-auto max-w-[176rem] px-5 md:px-10">
        <div className="mb-6 text-center">
          <span className={`inline-block border-b pb-2 text-[11px] font-semibold uppercase tracking-[0.3em] ${isDark ? 'border-[#8b6b3e] text-[#d7b674]' : 'border-[#e16244] text-[#e16244]'}`}>
            Reviews
          </span>
          <h2 className={`mt-3 font-heading text-3xl font-semibold md:text-4xl ${isDark ? 'text-[#fff7e8]' : 'text-[#171717]'}`}>{title}</h2>
          {intro && <p className={`mx-auto mt-3 max-w-2xl text-sm leading-7 md:text-base ${isDark ? 'text-[#b7ab9c]' : 'text-[#575757]'}`}>{intro}</p>}
        </div>

        {/* Orbit: avatars on an ellipse around the active quote */}
        <div className="relative mx-auto flex h-[430px] max-w-[900px] items-center justify-center md:h-[480px]">
          {resolvedReviews.map((review, index) => {
            const total = resolvedReviews.length;
            // The active reviewer always sits at the top of the ellipse;
            // the rest rotate around it, like the Texture original.
            const position = (index - active + total) % total;
            const angle = (position / total) * Math.PI * 2 - Math.PI / 2;
            const rx = 46; // % of container width
            const ry = 44; // % of container height
            const x = 50 + rx * Math.cos(angle);
            const y = 50 + ry * Math.sin(angle);
            const isActive = position === 0;
            return (
              <button
                key={`${review.name}-${index}`}
                type="button"
                onClick={() => setActive(index)}
                aria-label={review.name}
                className={`absolute overflow-hidden rounded-full transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isActive
                    ? isDark
                      ? 'z-10 h-24 w-24 border-[3px] border-[#d7b674] shadow-[0_20px_44px_-20px_rgba(215,182,116,0.35)] md:h-28 md:w-28'
                      : 'z-10 h-24 w-24 border-[3px] border-[#171717] shadow-[0_20px_44px_-20px_rgba(0,0,0,0.45)] md:h-28 md:w-28'
                    : 'h-14 w-14 opacity-70 hover:opacity-100 hover:shadow-[0_14px_30px_-16px_rgba(0,0,0,0.4)] md:h-20 md:w-20'
                }`}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                {review.avatar && (
                  <img src={review.avatar} alt={review.name || 'reviewer'} loading="lazy" className="h-full w-full object-cover" />
                )}
              </button>
            );
          })}

          {/* Center quote */}
          <div className="relative z-[5] mx-6 max-w-md text-center md:mx-16">
            <span className={`pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 select-none font-heading text-[5rem] leading-none ${isDark ? 'text-white/[0.08]' : 'text-black/[0.07]'}`}>
              “
            </span>
            <div className="relative">
              {renderStars(activeReview.rating, isDark)}
              <p className={`mt-4 text-sm leading-7 md:text-[15px] ${isDark ? 'text-[#e8decb]' : 'text-[#3a3a3a]'}`}>“{activeReview.quote}”</p>
              <p className={`mt-4 font-heading text-xl font-medium ${isDark ? 'text-[#fff7e8]' : 'text-[#2c2426]'}`}>{activeReview.name}</p>
              <p className={`mt-0.5 text-xs uppercase tracking-[0.18em] ${isDark ? 'text-[#d7b674]' : 'text-[#8a8a8a]'}`}>{activeReview.role}</p>
            </div>
          </div>
        </div>
      </div>

      <AutoRotate active={active} count={resolvedReviews.length} onSelect={setActive} />
    </section>
  );
};

const AutoRotate: React.FC<{
  active: number;
  count: number;
  onSelect: (index: number) => void;
}> = ({ active, count, onSelect }) => {
  React.useEffect(() => {
    if (count < 2) return undefined;
    const timer = setInterval(() => {
      onSelect((active + 1) % count);
    }, 5000);
    return () => clearInterval(timer);
  }, [active, count, onSelect]);
  return null;
};

export default Reviews;
