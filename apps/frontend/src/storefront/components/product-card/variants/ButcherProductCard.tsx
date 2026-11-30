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
    formattedPrice,
    formattedComparePrice,
    handleAddToCart,
    actionLabel,
  } = ctrl;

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
      : ['0.5 كجم', '1 كجم', '1.5 كجم', '2 كجم'];

  const butcherCutType =
    typeof product.category?.name === 'string' && product.category.name.trim()
      ? product.category.name.trim()
      : prefersArabicCopy
      ? 'بلدي طازج يومياً'
      : 'DAILY FRESH';
  const butcherFreshBadge = prefersArabicCopy ? 'ذبح اليوم طازج' : 'DAILY FRESH';

  return (
    <CardShell
      className="group flex h-full flex-col overflow-hidden border border-[#37312c] bg-[#120d0e] transition-all duration-500 hover:-translate-y-1 hover:border-[#c5a059]/70 hover:shadow-[0_24px_60px_-20px_rgba(197,160,89,0.3)]"
      style={{ borderRadius: '1.25rem' }}
    >
      {/* Image */}
      <div className="relative aspect-[4/3] sm:aspect-[4/5] overflow-hidden bg-[#1a0506]">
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
          fallback={renderImageFallback('bg-[#2a0809]')}
        />
        {/* Gradient Overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120d0e] via-[#120d0e]/30 to-transparent opacity-80" />

        {/* Badges */}
        <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded bg-[#8f1d2b] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#fff4dc] shadow-md border border-[#c5a059]/30">
            {butcherFreshBadge}
          </span>
          <span className="rounded bg-[#0b0908]/85 backdrop-blur-md px-2 py-1 text-[9px] font-bold text-[#d7b674] border border-[#d7b674]/30">
            {prefersArabicCopy ? 'فاكيوم مفرغ' : 'Vacuum'}
          </span>
        </div>

        <div className="absolute end-3 top-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/50 text-[#c5a059] backdrop-blur-md">
            <Sparkles size={14} />
          </div>
        </div>

        {/* Price Floating */}
        <div className="absolute bottom-3 start-3 end-3 flex items-end justify-between">
          <div className="rounded-lg bg-[#0b0908]/95 px-3 py-1.5 backdrop-blur-md border border-[#c5a059]/40 shadow-xl">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black text-[#d7b674] tabular-nums font-mono">{formattedPrice}</span>
              <span className="text-[10px] font-bold text-[#b7ab9c]">/ كجم</span>
            </div>
            {formattedComparePrice && (
              <p className="text-[11px] text-[#81756b] line-through tabular-nums">{formattedComparePrice}</p>
            )}
          </div>
        </div>
      </div>

      {/* Info Section */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#d7b674]/80">
            <span>{butcherCutType}</span>
            <span className="text-[#81756b]">{prefersArabicCopy ? 'خالي من الهرمونات' : 'Organic/Pure'}</span>
          </div>

          <h3 className="font-heading text-lg font-black leading-snug text-[#fff7e8] group-hover:text-[#d7b674] transition-colors line-clamp-2">
            {name}
          </h3>

          {/* Butcher Spec Badges */}
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
            <div className="flex items-center gap-1.5 rounded-lg border border-[#37312c] bg-[#1a1412] px-2 py-1 text-[#d6cbbb]">
              <Scissors size={11} className="text-[#d7b674] shrink-0" />
              <span className="truncate">{prefersArabicCopy ? '8 خيارات تقطيع' : '8 Cut Styles'}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-[#37312c] bg-[#1a1412] px-2 py-1 text-[#d6cbbb]">
              <ShieldCheck size={11} className="text-[#d7b674] shrink-0" />
              <span className="truncate">{prefersArabicCopy ? 'تغليف فاكيوم' : 'Vacuum Sealed'}</span>
            </div>
          </div>

          {/* Weight Chips */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-1 text-[10px] text-[#b7ab9c]">
              <Scale size={11} className="text-[#d7b674]" />
              <span>{prefersArabicCopy ? 'الأوزان المتاحة:' : 'Available Weights:'}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {butcherWeightOptions.map((w) => (
                <span
                  key={w}
                  className="rounded border border-[#4a4138] bg-[#15110f] px-2 py-0.5 text-[10px] font-bold text-[#e6dcce]"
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
            className="group/btn relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[#c5a059] bg-[#c5a059] text-[11px] font-black uppercase tracking-wider text-[#120d0b] transition-all hover:bg-[#d7b674] hover:shadow-[0_4px_24px_rgba(197,160,89,0.35)]"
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
