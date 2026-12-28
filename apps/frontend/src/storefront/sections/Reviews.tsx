import React, { useState } from 'react';
import { toast } from 'sonner';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { WoodMartOrganicSectionHeader } from './product-grid/WoodMartOrganicGrid';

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
    /** Small line above the title; an empty string hides it. */
    eyebrow?: string;
    ctaText?: string;
    backgroundImage?: string;
    reviews?: ReviewItem[] | string;
  };
}

const REVIEW_VARIANTS = new Set([
  'standard',
  'circle',
  'cards',
  'farmison-reviews',
  'woodmart-organic-testimonials',
  'oceanwp-testimonials',
]);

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
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRole, setReviewRole] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [localAddedReviews, setLocalAddedReviews] = useState<ReviewItem[]>([]);
  const trackRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!reviewModalOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setReviewModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reviewModalOpen]);
  const activeReview =
    resolvedReviews[Math.min(active, resolvedReviews.length - 1)] ??
    resolvedReviews[0] ?? { name: '', role: '', quote: '' };

  if (variant === 'oceanwp-testimonials') {
    const testimonials = resolvedReviews.slice(0, 3);
    return (
      <section
        id="testimonials"
        dir={theme?.direction}
        className="relative w-full overflow-hidden py-20 text-white md:py-24"
        aria-label={title}
      >
        {settings?.backgroundImage ? (
          <img
            src={settings.backgroundImage}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
            loading="eager"
          />
        ) : null}
        <div className="absolute inset-0 bg-black/60" />
        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 text-center md:px-6">
          <h2 className="font-heading text-[46px] font-normal tracking-tight text-white md:text-[70px]">
            {title}
          </h2>
          <div className="mx-auto mt-4 h-px w-20 bg-white/35" />
          <div className="mt-14 grid grid-cols-1 gap-12 md:grid-cols-3">
            {testimonials.map((review, index) => (
              <div key={`${review.name}-${index}`} className="flex flex-col items-center">
                <div className="h-24 w-24 overflow-hidden rounded-full border-2 border-white/20 bg-white/10">
                  {review.avatar ? (
                    <img
                      src={review.avatar}
                      alt={review.name || 'Guest'}
                      loading="eager"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-heading text-3xl text-white/70">
                      {(review.name || 'G').charAt(0)}
                    </div>
                  )}
                </div>
                <p className="mt-6 max-w-sm font-body text-sm italic leading-7 text-white/85 md:text-base">
                  “{review.quote}”
                </p>
                <p className="mt-5 font-body text-[13px] font-bold uppercase tracking-[0.14em] text-white">
                  {review.name}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'woodmart-organic-testimonials') {
    const isRtl = theme?.direction === 'rtl';
    const allTestimonials = [...localAddedReviews, ...resolvedReviews];
    const ctaText =
      settings?.ctaText || (isRtl ? 'أضف تقييمك' : 'LEAVE A REVIEW');

    const scrollTestimonials = (direction: number) => {
      const track = trackRef.current;
      if (!track) return;
      const step = Math.max(track.clientWidth * 0.6, 300);
      track.scrollBy({ left: direction * step, behavior: 'smooth' });
    };

    const handleSubmitReview = (event: React.FormEvent) => {
      event.preventDefault();
      if (!reviewAuthor.trim() || !reviewComment.trim()) {
        toast.error(
          isRtl ? 'يرجى كتابة الاسم والتقييم أولاً.' : 'Please enter your name and review.',
        );
        return;
      }
      setLocalAddedReviews((prev) => [
        {
          name: reviewAuthor.trim(),
          role: reviewRole.trim() || (isRtl ? 'عميل موثق' : 'Verified Customer'),
          quote: reviewComment.trim(),
          rating: 5,
        },
        ...prev,
      ]);
      setReviewAuthor('');
      setReviewRole('');
      setReviewComment('');
      setReviewModalOpen(false);
      toast.success(
        isRtl ? 'شكراً لك! تم إضافة تقييمك بنجاح.' : 'Thank you! Your review has been added.',
      );
    };

    return (
      <section
        dir={theme?.direction}
        data-testid="woodmart-organic-testimonials"
        className="w-full bg-[#FAFAFA] py-14 text-[#242424] md:py-20"
        aria-label={title}
      >
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <WoodMartOrganicSectionHeader title={title} subtitle={intro} />

          <div className="relative">
            <button
              type="button"
              onClick={() => scrollTestimonials(isRtl ? 1 : -1)}
              aria-label={isRtl ? 'التقييم السابق' : 'Previous testimonials'}
              className="absolute -start-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-[#333333] shadow-sm transition-colors hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white md:inline-flex"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d={isRtl ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} />
              </svg>
            </button>

            <div
              ref={trackRef}
              className="grid auto-cols-[88%] grid-flow-col gap-6 overflow-x-auto pb-3 scroll-smooth sm:auto-cols-[calc(50%-12px)] lg:auto-cols-[calc(33.333%-16px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {allTestimonials.map((review, index) => {
                const initial = (review.name || 'ع').trim().charAt(0);
                return (
                  <article
                    key={`${review.name}-${index}`}
                    className="flex flex-col items-center rounded-none border border-[#EFEFEF] bg-white px-7 py-9 text-center shadow-[0_3px_14px_rgba(0,0,0,0.03)] transition-shadow duration-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.07)]"
                  >
                    {/* Circular Portrait Avatar */}
                    <div className="h-[78px] w-[78px] overflow-hidden rounded-full border-2 border-[#F0F0F0] bg-[#EEF5DF]">
                      {review.avatar ? (
                        <img
                          src={review.avatar}
                          alt={review.name || 'reviewer'}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-heading text-2xl font-bold text-[#83AC2B]">
                          {initial}
                        </div>
                      )}
                    </div>

                    {/* Centered Quote */}
                    <p className="mt-6 flex-1 text-[14px] leading-7 text-[#767676]">
                      “{review.quote}”
                    </p>

                    {/* Bold Author + Company / City */}
                    <p className="mt-5 font-heading text-[14px] font-bold text-[#333333]">
                      {review.name}
                      {review.role ? (
                        <span className="font-normal text-[#767676]">
                          {' '}
                          - {review.role}
                        </span>
                      ) : null}
                    </p>
                  </article>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollTestimonials(isRtl ? -1 : 1)}
              aria-label={isRtl ? 'التقييم التالي' : 'Next testimonials'}
              className="absolute -end-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-[#333333] shadow-sm transition-colors hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white md:inline-flex"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d={isRtl ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
              </svg>
            </button>
          </div>

          {/* Centered WoodMart Green Pill "LEAVE A REVIEW" Button */}
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => setReviewModalOpen(true)}
              className="inline-flex h-11 items-center justify-center rounded-[35px] bg-[#83AC2B] px-8 text-[13px] font-bold text-white transition-colors hover:bg-[#779C27]"
            >
              {ctaText}
            </button>
          </div>
        </div>

        {/* Interactive Arabic Review Modal */}
        {reviewModalOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isRtl ? 'شاركنا تجربتك مع منتجاتنا' : 'Leave a Review'}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setReviewModalOpen(false);
            }}
          >
            <div className="relative w-full max-w-md bg-white p-6 text-start shadow-2xl md:p-7">
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                aria-label={isRtl ? 'إغلاق' : 'Close'}
                className="absolute end-4 top-4 text-xl text-[#767676] hover:text-[#242424]"
              >
                ×
              </button>
              <h3 className="font-heading text-xl font-bold text-[#242424]">
                {isRtl ? 'شاركنا تجربتك مع منتجاتنا' : 'Leave a Review'}
              </h3>
              <p className="mt-1 text-xs text-[#767676]">
                {isRtl
                  ? 'رأيك يساعدنا على تقديم أفضل جودة عضوية كل يوم.'
                  : 'Share your experience with our organic products.'}
              </p>

              <form onSubmit={handleSubmitReview} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#333333]">
                    {isRtl ? 'الاسم' : 'Your Name'}
                  </label>
                  <input
                    type="text"
                    value={reviewAuthor}
                    onChange={(e) => setReviewAuthor(e.target.value)}
                    placeholder={isRtl ? 'مثال: سارة محمود' : 'e.g. Sarah M.'}
                    className="h-10 w-full rounded-[30px] border-2 border-[#E6E6E6] px-4 text-sm text-[#242424] outline-none focus:border-[#83AC2B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#333333]">
                    {isRtl ? 'المدينة / الصفة (اختياري)' : 'City / Role (optional)'}
                  </label>
                  <input
                    type="text"
                    value={reviewRole}
                    onChange={(e) => setReviewRole(e.target.value)}
                    placeholder={isRtl ? 'مثال: القاهرة الجديدة' : 'e.g. Cairo'}
                    className="h-10 w-full rounded-[30px] border-2 border-[#E6E6E6] px-4 text-sm text-[#242424] outline-none focus:border-[#83AC2B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#333333]">
                    {isRtl ? 'تقييمك' : 'Your Review'}
                  </label>
                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={isRtl ? 'اكتب تجربتك مع الطعم والتوصيل...' : 'Write your review...'}
                    className="w-full rounded-2xl border-2 border-[#E6E6E6] p-3 text-sm text-[#242424] outline-none focus:border-[#83AC2B]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-11 w-full items-center justify-center rounded-[35px] bg-[#83AC2B] px-6 text-xs font-bold text-white transition-colors hover:bg-[#779C27]"
                >
                  {isRtl ? 'إرسال التقييم' : 'Submit Review'}
                </button>
              </form>
            </div>
          </div>
        ) : null}
      </section>
    );
  }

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
  const isOrganicButchery = theme?.id === 'tpl-065-qassab-noir';
  const isImpactSound = theme?.id === 'tpl-009-modular-catalog-kids-fashion';

  if (isCards) {
    const eyebrow =
      settings?.eyebrow ??
      (theme?.direction === 'rtl' ? 'آراء العملاء · Trustpilot 4.6/5' : 'TRUSTED REVIEWS');
    return (
      <section className={`${isImpactSound ? 'impact-reviews' : ''} w-full ${isOrganicButchery ? 'py-8' : 'py-14 md:py-16'} ${isDark ? 'bg-[#0b0908] border-t border-[#37312c] text-[#f4ead8]' : 'bg-white border-t border-[#e5e1d8] text-[#1c1c1c]'}`}>
        <div className="mx-auto max-w-[1440px] px-6 md:px-10">
          <div className={`text-center ${isOrganicButchery ? 'mb-8' : 'mb-10'}`}>
            {eyebrow ? (
              <span className={`inline-block border-b pb-2 text-[11px] font-bold uppercase tracking-[0.26em] ${isDark ? 'border-[#8b6b3e] text-[#d7b674]' : 'border-[#4a5338] text-[#8d683b]'}`}>
                {eyebrow}
              </span>
            ) : null}
            <h2 className={`mt-3 font-heading text-3xl ${isOrganicButchery ? 'font-semibold leading-[1.08] md:text-[38px]' : 'font-bold md:text-4xl'} ${isDark ? 'text-[#fff7e8]' : 'text-[#1c1c1c]'}`} style={isOrganicButchery ? { fontWeight: 600 } : undefined}>{title}</h2>
            {intro && <p className={`mx-auto mt-3 max-w-2xl text-sm leading-7 md:text-base ${isDark ? 'text-[#b7ab9c]' : 'text-[#524e48]'}`}>{intro}</p>}
          </div>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {resolvedReviews.map((review, index) => (
              <div
                key={`${review.name}-${index}`}
                className={`${isImpactSound ? 'impact-review-card ' : ''}border p-6 transition-shadow duration-300 ${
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
