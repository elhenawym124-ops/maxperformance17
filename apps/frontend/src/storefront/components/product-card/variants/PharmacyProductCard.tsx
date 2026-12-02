import React from 'react';
import { ShoppingCart, Heart, Eye, ShieldCheck, Truck } from 'lucide-react';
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
  const rawDescription = String(rawProduct?.['description'] || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const description = rawDescription || 'متوفر للطلب — الدفع عند الاستلام.';

  return (
    <CardShell className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-white p-0 shadow-sm transition-all duration-300 hover:border-primary/40 hover:shadow-[0_12px_30px_-15px_hsl(var(--primary)/0.18)]">
      {/* Image & Badges Container */}
      <div className="relative overflow-hidden bg-muted/30">
        <div className="aspect-[220/286] w-full">
          <StorefrontProductImage
            candidates={imageCandidates}
            alt={name}
            loading="lazy"
            className="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-105"
            fallback={renderImageFallback()}
          />
        </div>

        {/* Badges */}
        <div className="absolute start-2 top-2 flex flex-col gap-1 items-start">
          {discountPercentage ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-[10.5px] font-bold text-white shadow-sm">
              -{discountPercentage}%
            </span>
          ) : null}
          <span className="rounded-full bg-secondary border border-secondary px-1.5 py-0.5 text-[9.5px] font-semibold text-secondary-foreground">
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
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-muted-foreground shadow-md hover:bg-primary hover:text-white transition-colors"
          >
            <Eye size={13} />
          </button>
          {features?.wishlistEnabled ? (
            <button
              type="button"
              onClick={handleWishlist}
              aria-label={finalWishlistLabel}
              title={finalWishlistLabel}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-md hover:bg-primary hover:text-white transition-colors ${
                isWishlisted ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              <Heart size={13} className={isWishlisted ? 'fill-current' : ''} />
            </button>
          ) : null}
        </div>

        {/* Shofy-style hover add-to-cart */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 hidden translate-y-2 opacity-0 transition-all duration-200 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 md:block">
          <button
            type="button"
            onClick={handleAddToCart}
            aria-label={actionLabel}
            title={actionLabel}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-xs font-black text-white shadow-lg transition-colors hover:bg-primary/90 active:scale-[0.99]"
          >
            <ShoppingCart size={15} />
            <span>{hasVariantChoices ? 'اختيار' : 'إضافة للسلة'}</span>
          </button>
        </div>
      </div>

      {/* Info Container */}
      <div className="flex min-w-0 flex-1 flex-col p-3 text-start">
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-primary">
          <span className="truncate">{brandName || 'صيدلية معتمدة'}</span>
          {dosage ? <span className="shrink-0 text-muted-foreground">{dosage}</span> : null}
        </div>

        <h3 className="line-clamp-2 text-[14px] font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
          {name}
        </h3>

        <p className="mt-1 line-clamp-2 text-[10.5px] leading-5 text-muted-foreground">
          {description}
        </p>

        {rating > 0 ? (
          <div className="mt-1 flex items-center gap-0.5">
            {Array.from({ length: 5 }).map((_, index) => (
              <span
                key={index}
                className={`text-[11px] leading-none ${index < Math.round(rating) ? 'text-amber-400' : 'text-border'}`}
              >
                ★
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-2 flex items-center gap-2 text-[10px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Truck size={12} className="text-primary" aria-hidden="true" />
            توصيل ٢٤ ساعة
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck size={12} className="text-primary" aria-hidden="true" />
            دفع عند الاستلام
          </span>
        </div>

        {/* Price & CTA Row */}
        <div className="mt-auto pt-3 border-t border-border flex items-center justify-between gap-2">
          <div>
            {formattedComparePrice ? (
              <span className="block text-[11.5px] font-medium text-muted-foreground line-through">
                {formattedComparePrice}
              </span>
            ) : null}
            <span className="text-[15px] font-extrabold text-primary">
              {formattedPrice}
            </span>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            aria-label={actionLabel}
            title={actionLabel}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-primary/90 active:scale-95 md:hidden"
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
