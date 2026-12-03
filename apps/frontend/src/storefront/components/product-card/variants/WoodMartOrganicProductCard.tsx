import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import StorefrontProductImage from '../../StorefrontProductImage';
import { useCartStore } from '../../../store/useCartStore';
import { getPrimaryProductImage } from '../../../utils/productImages';
import type { ProductCardController } from '../productCardTypes';

/**
 * 1:1 WoodMart Organic product card matching the live reference screenshot:
 * - Clean 1:1 square image stage
 * - On hover: vertical white floating action bar (Compare, Quick View, Wishlist)
 *   at the top-end corner of the image + full-width sharp #83AC2B "ADD TO CART" bar
 *   flush at the bottom edge of the image
 * - Below image: centered Title, Category label, and #83AC2B Price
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
  const [compared, setCompared] = useState(false);
  const isMultiDepartment =
    ctrl.theme?.id === 'tpl-002-marketplace-multi-women-fashion';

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
      className="group relative flex h-full flex-col bg-white"
    >
      {/* 1:1 Square Product Image Stage with Hover Overlays */}
      <div className={`relative w-full overflow-hidden rounded-none bg-[#FAFAFA] ${isMultiDepartment ? 'aspect-[7/8]' : 'aspect-square'}`}>
        <Link
          to={productPath}
          reloadDocument={shouldForceDocumentNavigation}
          className="block h-full w-full"
        >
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
            fallback={renderImageFallback('bg-[#FAFAFA]')}
          />
        </Link>

        {/* Vertical White Floating Action Bar (Compare, Quick View, Wishlist) at Top-End */}
        <div className="absolute end-2.5 top-2.5 z-20 flex flex-col divide-y divide-[#F0F0F0] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.08)] opacity-100 transition-all duration-200 md:translate-y-1 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100 md:group-focus-within:translate-y-0 md:group-focus-within:opacity-100">
          <button
            type="button"
            onClick={handleCompareClick}
            aria-label={isRtl ? 'مقارنة المنتج' : 'Compare product'}
            title={isRtl ? 'مقارنة' : 'Compare'}
            className={`inline-flex h-9 w-9 items-center justify-center transition-colors ${
              compared ? 'text-[#83AC2B]' : 'text-[#333333] hover:text-[#83AC2B]'
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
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

          <button
            type="button"
            onClick={handleQuickView}
            aria-label={isRtl ? 'نظرة سريعة' : 'Quick view'}
            title={isRtl ? 'نظرة سريعة' : 'Quick view'}
            className="inline-flex h-9 w-9 items-center justify-center text-[#333333] transition-colors hover:text-[#83AC2B]"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>

          <button
            type="button"
            onClick={handleWishlist}
            aria-label={isRtl ? 'أضف للمفضلة' : 'Add to wishlist'}
            title={isRtl ? 'المفضلة' : 'Wishlist'}
            className={`inline-flex h-9 w-9 items-center justify-center transition-colors ${
              isWishlisted ? 'text-[#83AC2B]' : 'text-[#333333] hover:text-[#83AC2B]'
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill={isWishlisted ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </button>
        </div>

        {/* Full-Width Sharp Green #83AC2B "ADD TO CART" Bar Flush at Bottom of Image */}
        <button
          type="button"
          onClick={handleCardAddToCart}
          disabled={isStrictlyOutOfStock}
          className="absolute inset-x-0 bottom-0 z-20 flex h-10 w-full items-center justify-center rounded-none bg-[#83AC2B] text-[12px] font-bold tracking-wide text-white transition-all duration-200 hover:bg-[#779C27] disabled:cursor-not-allowed disabled:opacity-50 md:translate-y-full md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100 md:group-focus-within:translate-y-0 md:group-focus-within:opacity-100"
        >
          {isStrictlyOutOfStock
            ? isRtl
              ? 'نفدت الكمية'
              : 'Out of stock'
            : isRtl
              ? 'أضف للسلة'
              : 'ADD TO CART'}
        </button>
      </div>

      {/* Clean Metadata Below Image: Title + Category + Green Price */}
      <div className={`mt-3.5 flex flex-1 flex-col px-1 ${isMultiDepartment ? 'items-start text-start' : 'items-center text-center'}`}>
        <Link
          to={productPath}
          reloadDocument={shouldForceDocumentNavigation}
          className="inline-flex min-h-[24px] items-center"
        >
          <h3 className="line-clamp-2 font-heading text-[14px] font-semibold leading-snug text-[#333333] transition-colors hover:text-[#83AC2B]">
            {name}
          </h3>
        </Link>

        <p className="mt-1 text-[12px] text-[#767676]">
          {categoryLabel || (isRtl ? 'أورجانيك' : 'Organic')}
        </p>

        <div className={`mt-1 flex items-baseline gap-2 text-[14px] font-bold tabular-nums ${isMultiDepartment ? 'justify-start' : 'justify-center'}`}>
          <span className="text-[#83AC2B]">{formattedPrice}</span>
          {formattedComparePrice ? (
            <span className="text-[12px] font-normal text-[#A5A5A5] line-through">
              {formattedComparePrice}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
};
