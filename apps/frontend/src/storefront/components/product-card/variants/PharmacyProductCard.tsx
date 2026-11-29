import React from 'react';
import { ShoppingCart, Plus, Minus, Heart, Eye } from 'lucide-react';
import StorefrontProductImage from '../../StorefrontProductImage';
import { ProductCardController } from '../productCardTypes';

/**
 * Pharmacy clinical product card: Clean, high-trust medical card.
 * Features:
 * - 1:1 medical image container with soft subtle border (border-emerald-100)
 * - Trust badge (مرخص / مكمل غذائي / دواء) and discount badge
 * - Clean brand/dosage line
 * - Emerald high-contrast price tag and prominent add-to-cart action
 */
export const PharmacyProductCard: React.FC<{ ctrl: ProductCardController }> = ({ ctrl }) => {
  const {
    CardShell,
    name,
    imageCandidates,
    renderImageFallback,
    formattedPrice,
    formattedComparePrice,
    discountPercentage,
    hasVariantChoices,
    handleAddToCart,
    handleQuickView,
    handleWishlist,
    isWishlisted,
    finalWishlistLabel,
    detailLabel,
    actionLabel,
    features,
    product,
  } = ctrl;

  const rawProduct = product as unknown as Record<string, unknown>;
  const ratingValue = Number(rawProduct?.['rating']);
  const rating = Number.isFinite(ratingValue) && ratingValue > 0 ? Math.min(5, ratingValue) : 0;
  const brandName = (rawProduct?.['brand'] || rawProduct?.['vendor'] || '') as string;
  const dosage = (rawProduct?.['dosage'] || rawProduct?.['subtitle'] || '') as string;

  return (
    <CardShell className="group flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-100/80 bg-white p-3.5 shadow-sm transition-all duration-300 hover:border-emerald-300 hover:shadow-[0_12px_30px_-15px_rgba(5,150,105,0.18)]">
      {/* Image & Badges Container */}
      <div className="relative mb-3 overflow-hidden rounded-xl bg-slate-50/60 p-2">
        <div className="aspect-square w-full">
          <StorefrontProductImage
            candidates={imageCandidates}
            alt={name}
            loading="lazy"
            className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
            fallback={renderImageFallback()}
          />
        </div>

        {/* Badges */}
        <div className="absolute start-2 top-2 flex flex-col gap-1 items-start">
          {discountPercentage ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-bold text-white shadow-sm">
              -{discountPercentage}%
            </span>
          ) : null}
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800">
            أصلي ومضمون
          </span>
        </div>

        {/* Quick action buttons on hover */}
        <div className="absolute end-2 top-2 flex flex-col gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <button
            type="button"
            onClick={handleQuickView}
            aria-label={detailLabel}
            title={detailLabel}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-700 shadow-md hover:bg-emerald-600 hover:text-white transition-colors"
          >
            <Eye size={13} />
          </button>
          {features?.wishlistEnabled ? (
            <button
              type="button"
              onClick={handleWishlist}
              aria-label={finalWishlistLabel}
              title={finalWishlistLabel}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-md hover:bg-emerald-600 hover:text-white transition-colors ${
                isWishlisted ? 'text-rose-600' : 'text-slate-700'
              }`}
            >
              <Heart size={13} className={isWishlisted ? 'fill-current' : ''} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Info Container */}
      <div className="flex min-w-0 flex-1 flex-col text-start">
        {brandName || dosage ? (
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-emerald-700">
            <span>{brandName || 'صيدلية معتمدة'}</span>
            {dosage ? <span className="text-slate-400">{dosage}</span> : null}
          </div>
        ) : null}

        <h3 className="line-clamp-2 text-[14px] font-bold leading-snug text-slate-900 transition-colors group-hover:text-emerald-800">
          {name}
        </h3>

        {rating > 0 ? (
          <div className="mt-1 flex items-center gap-0.5">
            {Array.from({ length: 5 }).map((_, index) => (
              <span
                key={index}
                className={`text-[11px] leading-none ${index < Math.round(rating) ? 'text-amber-400' : 'text-slate-200'}`}
              >
                ★
              </span>
            ))}
          </div>
        ) : null}

        {/* Price & CTA Row */}
        <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div>
            {formattedComparePrice ? (
              <span className="block text-[11.5px] font-medium text-slate-400 line-through">
                {formattedComparePrice}
              </span>
            ) : null}
            <span className="text-[15px] font-extrabold text-emerald-700">
              {formattedPrice}
            </span>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            aria-label={actionLabel}
            title={actionLabel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-95"
          >
            <ShoppingCart size={13} />
            <span>{hasVariantChoices ? 'اختيار' : 'أضف للسلة'}</span>
          </button>
        </div>
      </div>
    </CardShell>
  );
};

export default PharmacyProductCard;
