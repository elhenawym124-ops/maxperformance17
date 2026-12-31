import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  LayoutGrid,
  Minus,
  Plus,
  Shuffle,
  TrendingDown,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ProductInfoController } from '../productInfoTypes';
import { getVariantAttributes } from '../../../utils/variants';
import { buildStorefrontPath } from '../../../utils/paths';
import { useWishlistStore } from '../../../store/useWishlistStore';
import { STOREFRONT_BUYBOX_ID } from '../productInfoHelpers';
import { getPrimaryProductImage } from '../../../utils/productImages';

export interface WoodMartOrganicBuyboxProps {
  ctrl: ProductInfoController;
}

export const WoodMartOrganicBuybox: React.FC<WoodMartOrganicBuyboxProps> = ({ ctrl }) => {
  const location = useLocation();
  const {
    product,
    prefersArabicCopy,
    displayPrice,
    originalPrice,
    selectedVariant,
    selectedAttributes,
    setSelectedAttributes,
    quantity,
    minQuantity,
    maxQuantity,
    setQuantity,
    handleAddToCart,
    addToCartText,
    isStrictlyOutOfStock,
    safeDescription,
    descriptionPreviewText,
    externalOnlyProduct,
    showExternalAffiliateCta,
    renderExternalPurchaseCta,
  } = ctrl;

  const toggleWishlist = useWishlistStore((state) => state.toggleItem);
  const hasWishlistItem = useWishlistStore((state) => state.hasItem);
  const [compared, setCompared] = useState(false);

  const optionGroups = useMemo(() => {
    const variants = product?.productVariants || [];
    const groups = new Map<string, string[]>();
    variants.forEach((variantOption: any) => {
      const attrs = getVariantAttributes(variantOption);
      Object.entries(attrs).forEach(([key, value]) => {
        if (!key || !value) return;
        const current = groups.get(key) || [];
        if (!current.includes(value)) {
          current.push(value);
        }
        groups.set(key, current);
      });
    });
    return Array.from(groups.entries()).map(([name, values]) => ({
      name,
      values,
    }));
  }, [product?.productVariants]);

  if (!product) return null;

  const homePath = buildStorefrontPath(location.pathname, '/', location.search);
  const shopPath = buildStorefrontPath(location.pathname, '/shop', location.search);
  const categoryName =
    product?.category?.name || (prefersArabicCopy ? 'أورجانيك' : 'Organic');
  const isWishlisted = hasWishlistItem(String(product.id));

  const cleanPreview =
    descriptionPreviewText &&
    descriptionPreviewText !== 'لا يوجد وصف متاح لهذا المنتج حالياً.' &&
    descriptionPreviewText !== 'No description available.'
      ? descriptionPreviewText
      : '';

  const bodyCopy =
    safeDescription?.trim() ||
    cleanPreview ||
    (prefersArabicCopy
      ? 'منتج عضوي طازج مختار بعناية من مزارعنا المعتمدة، يتم تعبئته وتجهيزه يومياً للحفاظ على النكهة الطبيعية والقيمة الغذائية الكاملة.'
      : 'Freshly harvested organic produce carefully packed daily to preserve natural flavor and full nutritional value.');

  const handleToggleWishlist = () => {
    const primaryImage = getPrimaryProductImage(product);
    const added = toggleWishlist({
      id: String(product.id),
      name: product.name,
      price: Number(selectedVariant?.price ?? product.price ?? 0),
      image: primaryImage || undefined,
      slug: product.slug || String(product.id),
    });
    toast.success(
      added
        ? prefersArabicCopy
          ? 'تمت إضافة المنتج إلى المفضلة'
          : 'Added to wishlist'
        : prefersArabicCopy
          ? 'تمت إزالة المنتج من المفضلة'
          : 'Removed from wishlist',
    );
  };

  const handleToggleCompare = () => {
    setCompared((prev) => {
      const next = !prev;
      toast.success(
        next
          ? prefersArabicCopy
            ? 'تمت إضافة المنتج لقائمة المقارنة'
            : 'Added to compare'
          : prefersArabicCopy
            ? 'تمت إزالة المنتج من المقارنة'
            : 'Removed from compare',
      );
      return next;
    });
  };

  const handlePriceAlert = () => {
    toast.success(
      prefersArabicCopy
        ? 'تم تفعيل متابعة السعر — سنبلغك عند أي خصم جديد'
        : 'Price alert enabled — we will notify you on price drops',
    );
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const encodedShareUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(product.name || '');

  return (
    <div id={STOREFRONT_BUYBOX_ID} className="flex flex-col text-start">
      {/* Top Breadcrumb & Prev/Grid/Next Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-[#777777]"
        >
          <Link to={homePath} className="transition-colors hover:text-[#242424]">
            {prefersArabicCopy ? 'الرئيسية' : 'Home'}
          </Link>
          <span>/</span>
          <Link to={shopPath} className="transition-colors hover:text-[#242424]">
            {prefersArabicCopy ? 'المتجر' : 'Shop'}
          </Link>
          <span>/</span>
          <Link to={shopPath} className="transition-colors hover:text-[#242424]">
            {categoryName}
          </Link>
          <span>/</span>
          <span className="font-medium text-[#242424]">{product.name}</span>
        </nav>

        <div className="flex items-center gap-2 text-[#777777]">
          <Link
            to={shopPath}
            aria-label={prefersArabicCopy ? 'المنتج السابق' : 'Previous product'}
            className="flex h-6 w-6 items-center justify-center transition-colors hover:text-[#242424]"
          >
            <ChevronRight className="h-4 w-4 ltr:rotate-180 rtl:rotate-0" />
          </Link>
          <Link
            to={shopPath}
            aria-label={prefersArabicCopy ? 'جميع المنتجات' : 'Back to products'}
            className="flex h-6 w-6 items-center justify-center transition-colors hover:text-[#242424]"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </Link>
          <Link
            to={shopPath}
            aria-label={prefersArabicCopy ? 'المنتج التالي' : 'Next product'}
            className="flex h-6 w-6 items-center justify-center transition-colors hover:text-[#242424]"
          >
            <ChevronLeft className="h-4 w-4 ltr:rotate-180 rtl:rotate-0" />
          </Link>
        </div>
      </div>

      {/* Title */}
      <h1 className="mb-3 text-[28px] font-bold leading-tight text-[#242424] sm:text-[32px]">
        {product.name}
      </h1>

      {/* Price */}
      <div className="mb-5 flex items-baseline gap-3">
        <span className="text-[22px] font-bold text-[#83AC2B]">{displayPrice}</span>
        {originalPrice && (
          <span className="text-[16px] text-[#A5A5A5] line-through">
            {originalPrice}
          </span>
        )}
      </div>

      {/* Description */}
      <p className="mb-6 text-[14px] leading-[1.75] text-[#767676]">{bodyCopy}</p>

      {/* Variant Options (if available) */}
      {optionGroups.length > 0 && (
        <div className="mb-6 space-y-3">
          {optionGroups.map((group) => (
            <div key={group.name} className="space-y-2">
              <div className="text-[13px] font-semibold text-[#242424]">
                {group.name}:
                <span className="ms-1.5 font-normal text-[#767676]">
                  {selectedAttributes[group.name] || ''}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {group.values.map((val) => {
                  const isActive = selectedAttributes[group.name] === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        setSelectedAttributes((prev) => ({
                          ...prev,
                          [group.name]: val,
                        }))
                      }
                      className={`rounded-[35px] border px-4 py-1.5 text-[12px] font-medium transition-colors ${
                        isActive
                          ? 'border-[#83AC2B] bg-[#83AC2B] text-white'
                          : 'border-[#E6E6E6] bg-white text-[#333333] hover:border-[#83AC2B]'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quantity Pill Stepper + Green Pill Add to Cart CTA */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {showExternalAffiliateCta && externalOnlyProduct ? (
          renderExternalPurchaseCta()
        ) : (
          <>
            <div className="inline-flex h-[42px] items-center overflow-hidden rounded-[35px] border border-[#E6E6E6] bg-white">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(minQuantity, q - 1))}
                disabled={quantity <= minQuantity || isStrictlyOutOfStock}
                aria-label={prefersArabicCopy ? 'إنقاص الكمية' : 'Decrease quantity'}
                className="flex h-full items-center justify-center px-3.5 text-[#777777] transition-colors hover:bg-[#F7F7F7] hover:text-[#242424] disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-9 text-center text-[14px] font-medium text-[#242424]">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                disabled={quantity >= maxQuantity || isStrictlyOutOfStock}
                aria-label={prefersArabicCopy ? 'زيادة الكمية' : 'Increase quantity'}
                className="flex h-full items-center justify-center px-3.5 text-[#777777] transition-colors hover:bg-[#F7F7F7] hover:text-[#242424] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={isStrictlyOutOfStock}
              className="inline-flex h-[42px] cursor-pointer items-center justify-center rounded-[35px] bg-[#83AC2B] px-7 text-[13px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-[#729723] disabled:cursor-not-allowed disabled:bg-[#CCCCCC]"
            >
              {isStrictlyOutOfStock
                ? prefersArabicCopy
                  ? 'غير متوفر'
                  : 'OUT OF STOCK'
                : addToCartText || (prefersArabicCopy ? 'أضف للسلة' : 'ADD TO CART')}
            </button>
          </>
        )}
      </div>

      {/* Utility Actions Row: Compare / Wishlist / Track Price */}
      <div className="mb-5 flex flex-wrap items-center gap-5 border-b border-[#EFEFEF] pb-5 text-[13px] font-medium text-[#333333]">
        <button
          type="button"
          onClick={handleToggleCompare}
          className={`inline-flex cursor-pointer items-center gap-1.5 transition-colors hover:text-[#83AC2B] ${
            compared ? 'text-[#83AC2B]' : ''
          }`}
        >
          <Shuffle className="h-4 w-4" />
          <span>{prefersArabicCopy ? 'مقارنة' : 'Compare'}</span>
        </button>

        <button
          type="button"
          onClick={handleToggleWishlist}
          className={`inline-flex cursor-pointer items-center gap-1.5 transition-colors hover:text-[#83AC2B] ${
            isWishlisted ? 'text-[#83AC2B]' : ''
          }`}
        >
          <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-[#83AC2B]' : ''}`} />
          <span>
            {isWishlisted
              ? prefersArabicCopy
                ? 'في المفضلة'
                : 'In wishlist'
              : prefersArabicCopy
                ? 'أضف للمفضلة'
                : 'Add to wishlist'}
          </span>
        </button>

        <button
          type="button"
          onClick={handlePriceAlert}
          className="inline-flex cursor-pointer items-center gap-1.5 transition-colors hover:text-[#83AC2B]"
        >
          <TrendingDown className="h-4 w-4" />
          <span>{prefersArabicCopy ? 'متابعة السعر' : 'Track price'}</span>
        </button>
      </div>

      {/* Meta: Category + Share */}
      <div className="space-y-2.5 text-[13px]">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#242424]">
            {prefersArabicCopy ? 'التصنيف:' : 'Category:'}
          </span>
          <Link
            to={shopPath}
            className="text-[#767676] transition-colors hover:text-[#83AC2B]"
          >
            {categoryName}
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-semibold text-[#242424]">
            {prefersArabicCopy ? 'مشاركة:' : 'Share:'}
          </span>
          <div className="flex items-center gap-3 text-[#767676]">
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Facebook"
              className="transition-colors hover:text-[#242424]"
            >
              <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3z" />
              </svg>
            </a>
            <a
              href={`https://twitter.com/intent/tweet?url=${encodedShareUrl}&text=${encodedTitle}`}
              target="_blank"
              rel="noreferrer"
              aria-label="X"
              className="transition-colors hover:text-[#242424]"
            >
              <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L1.1 2h6.4l4.4 5.9L18.9 2zm-1.1 18h1.7L6.6 3.9H4.8L17.8 20z" />
              </svg>
            </a>
            <a
              href={`https://pinterest.com/pin/create/button/?url=${encodedShareUrl}&description=${encodedTitle}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Pinterest"
              className="transition-colors hover:text-[#242424]"
            >
              <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M12 2C6.5 2 2 6.5 2 12c0 4.2 2.6 7.8 6.4 9.3-.1-.8-.2-2 0-2.9l1.3-5.5s-.3-.7-.3-1.7c0-1.6.9-2.8 2.1-2.8 1 0 1.5.7 1.5 1.6 0 1-.6 2.5-.9 3.8-.3 1.2.6 2.1 1.7 2.1 2.1 0 3.7-2.2 3.7-5.4 0-2.8-2-4.8-4.9-4.8-3.3 0-5.3 2.5-5.3 5.1 0 1 .4 2.1.9 2.7.1.1.1.2.1.3l-.3 1.4c-.1.2-.2.3-.4.2-1.4-.6-2.3-2.6-2.3-4.2 0-3.4 2.5-6.6 7.2-6.6 3.8 0 6.7 2.7 6.7 6.3 0 3.8-2.4 6.8-5.7 6.8-1.1 0-2.2-.6-2.5-1.3l-.7 2.6c-.2.9-.9 2.1-1.3 2.8 1 .3 2 .5 3.1.5 5.5 0 10-4.5 10-10S17.5 2 12 2z" />
              </svg>
            </a>
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedShareUrl}`}
              target="_blank"
              rel="noreferrer"
              aria-label="LinkedIn"
              className="transition-colors hover:text-[#242424]"
            >
              <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M6.9 8.5H3.6V19h3.3V8.5zM5.2 3.5c-1.1 0-1.9.8-1.9 1.9 0 1 .8 1.8 1.9 1.8s1.9-.8 1.9-1.8c0-1.1-.8-1.9-1.9-1.9zM20.4 13c0-3-1.6-4.7-4-4.7-1.8 0-2.7 1-3.1 1.7V8.5H10V19h3.3v-5.6c0-1.5.3-2.9 2.1-2.9 1.8 0 1.8 1.7 1.8 3V19h3.3v-6z" />
              </svg>
            </a>
            <a
              href={`https://t.me/share/url?url=${encodedShareUrl}&text=${encodedTitle}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Telegram"
              className="transition-colors hover:text-[#242424]"
            >
              <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M9.7 14.9l-.4 5.2c.6 0 .8-.2 1.1-.5l2.6-2.5 5.4 3.9c1 .5 1.7.3 1.9-.9l3.5-16.3c.3-1.4-.5-2-1.5-1.6L2 10c-1.4.5-1.4 1.3-.2 1.7l5.2 1.6L19.1 5.7c.6-.4 1.1-.2.7.2L9.7 14.9z" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
