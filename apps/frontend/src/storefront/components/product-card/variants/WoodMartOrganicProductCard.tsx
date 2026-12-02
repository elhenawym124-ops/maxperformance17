import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import StorefrontProductImage from '../../StorefrontProductImage';
import { useCartStore } from '../../../store/useCartStore';
import { getPrimaryProductImage } from '../../../utils/productImages';
import type { ProductCardController } from '../productCardTypes';

/**
 * 1:1 WoodMart Organic (`wd-hover-base`) product card:
 * - Sharp 0px corners, 1:1 square image on soft #F8F8F8 backdrop
 * - Centered title (2-line clamp, never broken 1-line truncate), category label, #83AC2B green price
 * - Hover reveals elevated floating white card with size/weight swatches, compare icon,
 *   short excerpt, wishlist heart, green pill Add-to-Cart button, and quick-view magnifying glass.
 */
export const WoodMartOrganicProductCard: React.FC<{ ctrl: ProductCardController }> = ({
  ctrl,
}) => {
  const {
    product,
    name,
    productPath,
    shouldForceDocumentNavigation,
    imageCandidates,
    resolvedImageLoading,
    resolvedImageFetchPriority,
    renderImageFallback,
    categoryLabel,
    formattedPrice,
    formattedComparePrice,
    numericPrice,
    numericComparePrice,
    isRtl,
    isWishlisted,
    isStrictlyOutOfStock,
    handlePrefetch,
    handleQuickView,
    handleWishlist,
  } = ctrl;

  const addItem = useCartStore((s) => s.addItem);

  const sizeOptions = useMemo(() => {
    const fromVariants = (product.productVariants || [])
      .map((v) => String(v.name || v.sku || '').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (fromVariants.length > 0) return fromVariants;

    const lower = `${name} ${categoryLabel}`.toLowerCase();
    if (lower.includes('عصير') || lower.includes('مشروب') || lower.includes('مل') || lower.includes('juice')) {
      return isRtl ? ['1000مل', '700مل', '300مل'] : ['1000ml', '700ml', '300ml'];
    }
    if (lower.includes('شاي') || lower.includes('بودرة') || lower.includes('مربى') || lower.includes('آيس كريم')) {
      return isRtl ? ['500جم', '350جم', '200جم'] : ['500g', '350g', '200g'];
    }
    return isRtl ? ['2 كجم', '1 كجم', '500جم'] : ['2kg', '1kg', '500g'];
  }, [product.productVariants, name, categoryLabel, isRtl]);

  const [selectedSize, setSelectedSize] = useState<string>(sizeOptions[0] || '');
  const [compared, setCompared] = useState(false);

  const cleanExcerpt = useMemo(() => {
    const raw = String(product.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (raw) return raw;
    return isRtl
      ? 'منتج عضوي طبيعي 100% منتقى بعناية من مزارع معتمدة بدون أي مواد حافظة.'
      : '100% certified organic product carefully harvested with no artificial preservatives.';
  }, [product.description, isRtl]);

  const handleCardAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isStrictlyOutOfStock) {
      toast.error(isRtl ? 'عذراً، هذا المنتج غير متوفر حالياً.' : 'Out of stock');
      return;
    }

    addItem(
      {
        productId: product.id,
        name,
        price: numericPrice,
        basePrice: numericPrice,
        comparePrice:
          typeof numericComparePrice === 'number' ? numericComparePrice : undefined,
        quantity: 1,
        imageUrl: getPrimaryProductImage(product),
        attributes: selectedSize
          ? { [isRtl ? 'الحجم' : 'Size']: selectedSize }
          : undefined,
      },
      { openCart: true },
    );
  };

  const handleCompareClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !compared;
    setCompared(next);
    toast.success(
      next
        ? isRtl
          ? `تمت إضافة "${name}" للمقارنة`
          : `Added "${name}" to compare`
        : isRtl
          ? 'تمت الإزالة من المقارنة'
          : 'Removed from compare',
    );
  };

  return (
    <article
      dir={isRtl ? 'rtl' : 'ltr'}
      onMouseEnter={handlePrefetch}
      className="group relative flex h-full flex-col bg-white transition-all duration-300 hover:z-20"
    >
      {/* Elevated White Card Wrapper (expands subtly on hover like WoodMart wd-hover-base) */}
      <div className="flex h-full flex-col bg-white p-2 transition-shadow duration-300 group-hover:shadow-[0_0_20px_rgba(0,0,0,0.12)]">
        {/* 1:1 Square Product Image */}
        <Link
          to={productPath}
          reloadDocument={shouldForceDocumentNavigation}
          className="relative block aspect-square w-full overflow-hidden rounded-none bg-[#F8F8F8]"
        >
          <StorefrontProductImage
            candidates={imageCandidates}
            alt={name}
            loading={resolvedImageLoading}
            fetchpriority={resolvedImageFetchPriority}
            requestedWidth={480}
            responsiveWidths={[240, 360, 480]}
            responsiveSizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, 25vw"
            imageQuality={85}
            width="400"
            height="400"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            fallback={renderImageFallback('bg-[#F8F8F8]')}
          />
        </Link>

        {/* Hover Top Strip: Variant Size Swatches + Compare Button */}
        <div className="mt-2 flex items-center justify-between gap-2 border-b border-[#F2F2F2] pb-2 opacity-90 transition-opacity duration-200 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {sizeOptions.map((opt) => {
              const active = selectedSize === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedSize(opt);
                  }}
                  className={`px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-b-2 border-[#83AC2B] text-[#242424]'
                      : 'text-[#767676] hover:text-[#242424]'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCompareClick}
            aria-label={isRtl ? 'مقارنة المنتج' : 'Compare product'}
            title={isRtl ? 'مقارنة' : 'Compare'}
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center transition-colors ${
              compared ? 'text-[#83AC2B]' : 'text-[#555555] hover:text-[#83AC2B]'
            }`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 3h5v5" />
              <path d="M4 20 21 3" />
              <path d="M21 16v5h-5" />
              <path d="m15 15 6 6" />
              <path d="m4 4 5 5" />
            </svg>
          </button>
        </div>

        {/* Resting Centered Info: Title + Category + WoodMart Green Price */}
        <div className="mt-2.5 flex flex-1 flex-col items-center text-center">
          <Link
            to={productPath}
            reloadDocument={shouldForceDocumentNavigation}
            className="block"
          >
            <h3 className="line-clamp-2 font-heading text-[15px] font-semibold leading-snug text-[#333333] transition-colors hover:text-[#83AC2B]">
              {name}
            </h3>
          </Link>

          <p className="mt-1 text-[12px] text-[#767676]">
            {categoryLabel || (isRtl ? 'أورجانيك' : 'Organic')}
          </p>

          <div className="mt-1.5 flex items-baseline justify-center gap-2 text-[14px] font-bold tabular-nums">
            <span className="text-[#83AC2B]">{formattedPrice}</span>
            {formattedComparePrice ? (
              <span className="text-[12px] font-normal text-[#A5A5A5] line-through">
                {formattedComparePrice}
              </span>
            ) : null}
          </div>

          {/* Short Description Excerpt (shown smoothly on hover) */}
          <p className="mt-2 line-clamp-2 px-1 text-[12px] leading-5 text-[#767676] opacity-100 transition-opacity duration-200 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            {cleanExcerpt}
          </p>
        </div>

        {/* Bottom Action Row: Wishlist + Green Pill CTA + Quick View */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F0F0F0] pt-3 opacity-100 transition-opacity duration-200 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          {/* Wishlist */}
          <button
            type="button"
            onClick={handleWishlist}
            aria-label={isRtl ? 'أضف للمفضلة' : 'Add to wishlist'}
            title={isRtl ? 'المفضلة' : 'Wishlist'}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center transition-colors ${
              isWishlisted ? 'text-[#83AC2B]' : 'text-[#444444] hover:text-[#83AC2B]'
            }`}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill={isWishlisted ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </button>

          {/* Center WoodMart Green Pill CTA */}
          <button
            type="button"
            onClick={handleCardAddToCart}
            disabled={isStrictlyOutOfStock}
            className="inline-flex flex-1 items-center justify-center rounded-[35px] bg-[#83AC2B] px-3.5 py-2 text-[11px] font-bold text-white transition-colors hover:bg-[#779C27] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStrictlyOutOfStock
              ? isRtl
                ? 'نفدت الكمية'
                : 'Out of stock'
              : isRtl
                ? 'أضف للسلة'
                : 'ADD TO CART'}
          </button>

          {/* Quick View Magnifier */}
          <button
            type="button"
            onClick={handleQuickView}
            aria-label={isRtl ? 'نظرة سريعة' : 'Quick view'}
            title={isRtl ? 'نظرة سريعة' : 'Quick view'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[#444444] transition-colors hover:text-[#83AC2B]"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  );
};
