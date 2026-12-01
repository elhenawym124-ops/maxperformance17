import React from 'react';
import StorefrontProductImage from '../../StorefrontProductImage';
import type { ProductCardController } from '../productCardTypes';

/**
 * Minimal Farmison & Co product card:
 * sharp 0px corners, 1:1 square meat photography, clean 2-line title & price.
 */
export const FarmisonProductCard: React.FC<{ ctrl: ProductCardController }> = ({ ctrl }) => {
  const {
    CardShell,
    imageCandidates,
    name,
    resolvedImageLoading,
    resolvedImageFetchPriority,
    renderImageFallback,
    formattedPrice,
    formattedComparePrice,
    isRtl,
  } = ctrl;

  return (
    <CardShell
      className="group flex h-full flex-col rounded-none bg-transparent text-[#1C2B45]"
      style={{ borderRadius: '0px', boxShadow: 'none' }}
    >
      <div className="aspect-square w-full overflow-hidden rounded-none bg-[#F1EFE9]">
        <StorefrontProductImage
          candidates={imageCandidates}
          alt={name}
          loading={resolvedImageLoading}
          fetchpriority={resolvedImageFetchPriority}
          requestedWidth={480}
          responsiveWidths={[240, 360, 480]}
          responsiveSizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 20vw"
          imageQuality={85}
          width="400"
          height="400"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          fallback={renderImageFallback('bg-[#F1EFE9]')}
        />
      </div>

      <div dir={isRtl ? 'rtl' : 'ltr'} className="mt-2.5 space-y-1 text-start">
        <h3 className="line-clamp-2 text-[15px] font-normal leading-snug text-[#1C2B45] transition-colors group-hover:text-[#945D5E]">
          {name}
        </h3>
        <div className="flex flex-wrap items-baseline gap-2 text-sm text-[#465368]">
          <span className="tabular-nums">{formattedPrice}</span>
          {formattedComparePrice ? (
            <span className="text-xs text-[#7E8898] line-through tabular-nums">
              {formattedComparePrice}
            </span>
          ) : null}
        </div>
      </div>
    </CardShell>
  );
};
