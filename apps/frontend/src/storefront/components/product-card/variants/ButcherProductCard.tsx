import React from 'react';
import { Sparkles, Scissors, ShieldCheck, Scale } from 'lucide-react';
import StorefrontProductImage from '../../StorefrontProductImage';
import { ProductCardController } from '../productCardTypes';

export const ButcherProductCard: React.FC<{ ctrl: ProductCardController }> = ({ ctrl }) => {
  const {
    product,
    CardShell,
    imageCandidates,
    name,
    resolvedImageLoading,
    resolvedImageFetchPriority,
    renderImageFallback,
    prefersArabicCopy,
    ratingValue,
    reviewCount,
    formattedPrice,
    formattedComparePrice,
    handleAddToCart,
    actionLabel,
    theme,
  } = ctrl;

  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = bgToken.includes('100%') || bgToken.includes('98%') || bgToken.includes('95%');
  const isOrganicButchery = theme?.id === 'tpl-065-qassab-noir';

  const rawWeightOptions = Array.from(
    new Set(
      (product.productVariants || [])
        .map((v) =>
          String(
            v.attributes?.['الوزن'] ||
              v.attributes?.weight ||
              v.attributes?.Weight ||
              v.name ||
              '',
          ).trim(),
        )
        .filter(Boolean),
    ),
  ).slice(0, 4);

  const butcherWeightOptions =
    rawWeightOptions.length > 0
      ? rawWeightOptions
      : prefersArabicCopy
        ? ['0.5 كجم', '1 كجم', '1.5 كجم', '2 كجم']
        : ['0.5 KG', '1 KG', '1.5 KG', '2 KG'];

  const butcherCutType =
    typeof product.category?.name === 'string' && product.category.name.trim()
      ? product.category.name.trim()
      : prefersArabicCopy
      ? 'بلدي طازج يومياً'
      : 'DAILY FRESH';
  const butcherFreshBadge = prefersArabicCopy ? 'عرض الموسم' : 'SEASON SALE';

  if (isLight) {
    const rawDesc =
      typeof (product as any).shortDescription === 'string' && (product as any).shortDescription.trim()
        ? (product as any).shortDescription.trim()
        : typeof product.description === 'string' && product.description.trim()
          ? product.description.replace(/<[^>]+>/g, '').trim()
          : prefersArabicCopy
            ? 'لحم بلدي عضوي طازج من مزارع مفتوحة، يُقطع بالطلب ويُغلف فاكيوم مبرد.'
            : 'Tender, organic pasture-fed meat, cut fresh to order by our master butchers.';

    const discountPercent =
      product.comparePrice && product.price && product.comparePrice > product.price
        ? Math.round(((product.comparePrice - product.price) / product.comparePrice) * 100)
        : 15;

    const sizesCount = butcherWeightOptions.length || 4;

    return (
      <CardShell
        className={`group flex h-full flex-col overflow-hidden rounded-none border border-[#e6e1d6] bg-white text-[#1c1c1c] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-shadow duration-300 hover:shadow-md ${isOrganicButchery ? 'min-h-[622px]' : ''}`}
        style={{ borderRadius: '0px' }}
      >
        {/* Square Sharp Photo with Cream Exclusive Ribbon + Burgundy Sale Tag matching The Organic Butchery */}
        <div className="relative aspect-square overflow-hidden bg-[#f4f1ea]">
          <StorefrontProductImage
            candidates={imageCandidates}
            alt={name}
            loading={resolvedImageLoading}
            fetchpriority={resolvedImageFetchPriority}
            requestedWidth={560}
            responsiveWidths={[240, 320, 480, 640]}
            responsiveSizes="(max-width: 767px) 50vw, (max-width: 1279px) 33vw, 25vw"
            imageQuality={85}
            width="400"
            height="400"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            fallback={renderImageFallback('bg-[#f4f1ea]')}
          />

          <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1.5">
            <span className="border-s-[3px] border-[#6c1e26] bg-[#f8f5ef]/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#5e2328] shadow-sm">
              {prefersArabicCopy ? 'ذبح اليوم حصري' : 'SEASON EXCLUSIVE'}
            </span>
            <span className="bg-[#7c222a] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white shadow-sm">
              {butcherFreshBadge}
            </span>
          </div>
        </div>

        {/* Exact 7-line Organic Butchery Card Anatomy */}
        <div
          dir={prefersArabicCopy ? 'rtl' : 'ltr'}
          className="flex flex-1 flex-col justify-between gap-3 p-4 text-start"
        >
          <div className="space-y-2">
            {/* 1. In stock + Delivery status */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold">
              <span className="text-[#4a5338]">
                ✓ {prefersArabicCopy ? 'متوفر طازج' : 'In stock'}
              </span>
              <span className="text-[#9c7244]">
                {prefersArabicCopy ? 'توصيل مبرد يومياً' : 'Chilled delivery'}
              </span>
            </div>

            {/* 2. Serif Bold Title */}
            <h3 className="font-heading text-base font-bold leading-snug text-[#1c1c1c] transition-colors group-hover:text-[#4a5338] line-clamp-2 sm:text-[17px]">
              {name}
            </h3>

            {/* 3. 2-Line Muted Description */}
            <p className="text-xs leading-relaxed text-[#6e6a64] line-clamp-2">
              {rawDesc}
            </p>

            {/* 4. Boxed Gold Stars + Review Count */}
            {ratingValue || reviewCount ? (
              <div className="flex items-center gap-2 pt-0.5">
                <span
                  className="inline-flex items-center gap-[2px]"
                  aria-label={
                    ratingValue
                      ? prefersArabicCopy
                        ? `${ratingValue} من 5`
                        : `${ratingValue} out of 5 stars`
                      : prefersArabicCopy
                        ? `${reviewCount} تقييم`
                        : `${reviewCount} reviews`
                  }
                >
                  {[0, 1, 2, 3, 4].map((starIdx) => (
                    <span
                      key={starIdx}
                      className={`inline-flex h-[15px] w-[15px] items-center justify-center rounded-[1px] bg-[#b5a25b] text-[10px] leading-none text-white ${
                        ratingValue && starIdx < Math.round(ratingValue) ? '' : 'opacity-35'
                      }`}
                    >
                      ★
                    </span>
                  ))}
                </span>
                {reviewCount ? (
                  <span className="text-[11px] font-medium text-[#524e48]">
                    {prefersArabicCopy ? `${reviewCount} تقييم ▾` : `${reviewCount} reviews ▾`}
                  </span>
                ) : null}
              </div>
            ) : null}

            {/* 5. Sizes Kicker */}
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#6e6a64]">
              {prefersArabicCopy ? `${sizesCount} أوزان متاحة` : `${sizesCount} SIZES`}
            </p>
          </div>

          {/* 6. Hairline Divider + Price Row + 7. Full-Width Olive Button */}
          <div className="space-y-3 border-t border-[#ece8df] pt-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-heading text-[17px] font-bold text-[#1c1c1c] tabular-nums">
                {prefersArabicCopy ? `تبدأ من ${formattedPrice}` : `From ${formattedPrice}`}
              </span>
              {formattedComparePrice ? (
                <span className="text-xs text-[#9a948a] line-through tabular-nums">
                  {formattedComparePrice}
                </span>
              ) : null}
              <span className="text-[11px] font-semibold text-[#524e48]">
                -{discountPercent}%
              </span>
            </div>

            <button
              onClick={handleAddToCart}
              className={`flex w-full items-center justify-center rounded-none bg-[#4a5338] px-4 font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#586344] ${isOrganicButchery ? 'h-12 text-[13px]' : 'h-10 text-xs'}`}
            >
              {prefersArabicCopy ? 'اختر الوزن' : 'CHOOSE'}
            </button>
          </div>
        </div>
      </CardShell>
    );
  }

  return (
    <CardShell
      className={`group flex h-full flex-col overflow-hidden transition-all duration-500 hover:-translate-y-1 ${
        isLight
          ? 'border border-[#e5e3dc] bg-white text-[#1c1c1c] hover:border-[#3e4f3a]/50 hover:shadow-[0_20px_50px_-20px_rgba(62,79,58,0.22)]'
          : 'border border-[#37312c] bg-[#120d0e] hover:border-[#c5a059]/70 hover:shadow-[0_24px_60px_-20px_rgba(197,160,89,0.3)]'
      }`}
      style={{ borderRadius: '1.25rem' }}
    >
      {/* Image */}
      <div className={`relative aspect-[4/3] sm:aspect-[4/5] overflow-hidden ${isLight ? 'bg-[#faf8f5]' : 'bg-[#1a0506]'}`}>
        <StorefrontProductImage
          candidates={imageCandidates}
          alt={name}
          loading={resolvedImageLoading}
          fetchpriority={resolvedImageFetchPriority}
          requestedWidth={560}
          responsiveWidths={[240, 320, 480, 640]}
          responsiveSizes="(max-width: 767px) 50vw, (max-width: 1279px) 33vw, 25vw"
          imageQuality={85}
          width="400"
          height="500"
          className="h-full w-full object-cover opacity-90 transition-all duration-700 group-hover:scale-105 group-hover:opacity-100"
          fallback={renderImageFallback(isLight ? 'bg-[#faf8f5]' : 'bg-[#2a0809]')}
        />
        {/* Gradient Overlay */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            isLight
              ? 'bg-gradient-to-t from-black/55 via-black/10 to-transparent opacity-60'
              : 'bg-gradient-to-t from-[#120d0e] via-[#120d0e]/30 to-transparent opacity-80'
          }`}
        />

        {/* Badges */}
        <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
          <span
            className={`rounded px-2.5 py-1 text-[10px] font-black uppercase tracking-wider shadow-md ${
              isLight
                ? 'bg-[#3e4f3a] text-white border-none'
                : 'border border-[#c5a059]/30 bg-[#8f1d2b] text-[#fff4dc]'
            }`}
          >
            {butcherFreshBadge}
          </span>
          <span
            className={`rounded px-2 py-1 text-[9px] font-bold backdrop-blur-md ${
              isLight
                ? 'border border-[#e5e3dc] bg-white/90 text-[#3e4f3a]'
                : 'border border-[#d7b674]/30 bg-[#0b0908]/85 text-[#d7b674]'
            }`}
          >
            {prefersArabicCopy ? 'فاكيوم مفرغ' : 'Vacuum'}
          </span>
        </div>

        <div className="absolute end-3 top-3">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md ${
              isLight
                ? 'border-black/10 bg-white/80 text-[#3e4f3a]'
                : 'border-white/10 bg-black/50 text-[#c5a059]'
            }`}
          >
            <Sparkles size={14} />
          </div>
        </div>

        {/* Price Floating */}
        <div className="absolute bottom-3 start-3 end-3 flex items-end justify-between">
          <div
            className={`rounded-lg px-3 py-1.5 backdrop-blur-md shadow-xl border ${
              isLight
                ? 'border-[#e5e3dc] bg-white/95 text-[#1c1c1c]'
                : 'border-[#c5a059]/40 bg-[#0b0908]/95 text-[#d7b674]'
            }`}
          >
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-xl font-black tabular-nums font-mono ${
                  isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'
                }`}
              >
                {formattedPrice}
              </span>
              <span className={`text-[10px] font-bold ${isLight ? 'text-[#6e6a64]' : 'text-[#b7ab9c]'}`}>
                / كجم
              </span>
            </div>
            {formattedComparePrice && (
              <p className={`text-[11px] line-through tabular-nums ${isLight ? 'text-black/40' : 'text-[#81756b]'}`}>
                {formattedComparePrice}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Info Section */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-2">
          <div
            className={`flex items-center justify-between text-[10px] font-black uppercase tracking-wider ${
              isLight ? 'text-[#b68a58]' : 'text-[#d7b674]/80'
            }`}
          >
            <span>{butcherCutType}</span>
            <span className={isLight ? 'text-[#6e6a64]' : 'text-[#81756b]'}>
              {prefersArabicCopy ? 'خالي من الهرمونات' : 'Organic/Pure'}
            </span>
          </div>

          <h3
            className={`font-heading text-lg font-black leading-snug transition-colors line-clamp-2 ${
              isLight
                ? 'text-[#1c1c1c] group-hover:text-[#3e4f3a]'
                : 'text-[#fff7e8] group-hover:text-[#d7b674]'
            }`}
          >
            {name}
          </h3>

          {/* Butcher Spec Badges */}
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
                isLight
                  ? 'border-[#e5e3dc] bg-[#faf8f5] text-[#3e4f3a]'
                  : 'border-[#37312c] bg-[#1a1412] text-[#d6cbbb]'
              }`}
            >
              <Scissors size={11} className={`shrink-0 ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`} />
              <span className="truncate">{prefersArabicCopy ? '8 خيارات تقطيع' : '8 Cut Styles'}</span>
            </div>
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
                isLight
                  ? 'border-[#e5e3dc] bg-[#faf8f5] text-[#3e4f3a]'
                  : 'border-[#37312c] bg-[#1a1412] text-[#d6cbbb]'
              }`}
            >
              <ShieldCheck size={11} className={`shrink-0 ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`} />
              <span className="truncate">{prefersArabicCopy ? 'تغليف فاكيوم' : 'Vacuum Sealed'}</span>
            </div>
          </div>

          {/* Weight Chips */}
          <div className="space-y-1 pt-1">
            <div className={`flex items-center gap-1 text-[10px] ${isLight ? 'text-[#6e6a64]' : 'text-[#b7ab9c]'}`}>
              <Scale size={11} className={isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'} />
              <span>{prefersArabicCopy ? 'الأوزان المتاحة:' : 'Available Weights:'}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {butcherWeightOptions.map((w) => (
                <span
                  key={w}
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                    isLight
                      ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#2c2c2c]'
                      : 'border-[#4a4138] bg-[#15110f] text-[#e6dcce]'
                  }`}
                >
                  {w}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* CTA Button */}
        <div className="pt-2">
          <button
            onClick={handleAddToCart}
            className={`group/btn relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
              isLight
                ? 'bg-[#3e4f3a] text-white hover:bg-[#4a5b44] hover:shadow-[0_4px_24px_rgba(62,79,58,0.35)] border-none'
                : 'border border-[#c5a059] bg-[#c5a059] text-[#120d0b] hover:bg-[#d7b674] hover:shadow-[0_4px_24px_rgba(197,160,89,0.35)]'
            }`}
          >
            <span className="relative z-10 flex items-center justify-center gap-1.5">
              <span>{prefersArabicCopy ? 'تخصيص التقطيع والطلب' : 'CUSTOMIZE & ORDER'}</span>
              <span className="text-xs transition-transform group-hover/btn:translate-x-1 rtl:group-hover/btn:-translate-x-1">←</span>
            </span>
            <div className="absolute inset-0 -translate-x-full bg-white/20 transition-transform group-hover/btn:translate-x-0" />
          </button>
        </div>
      </div>
    </CardShell>
  );
};
