import React from 'react';
import { Link } from 'react-router-dom';
import { Eye, RotateCcw, ShieldCheck, ShoppingCart, Star, Truck, Zap } from 'lucide-react';
import type { ProductInfoController } from '../productInfoTypes';
import VariantSelector from '../../../components/VariantSelector';
import QuantitySelector from '../../../components/QuantitySelector';
import {
  STOREFRONT_BUYBOX_ID,
  isExternalHref,
} from '../productInfoHelpers';

export interface ShofyBuyboxProps {
  ctrl: ProductInfoController;
}

const pad = (value: string | number) => String(value).padStart(2, '0');

export const ShofyBuybox: React.FC<ShofyBuyboxProps> = ({ ctrl }) => {
  const {
    product,
    prefersArabicCopy,
    displayPrice,
    originalPrice,
    discount,
    selectedAttributes,
    setSelectedAttributes,
    variantSettings,
    quantity,
    minQuantity = 1,
    maxQuantity = 99,
    setQuantity,
    addToCartText,
    buyNowText,
    handleAddToCart,
    handleBuyNow,
    shortDescription,
    descriptionPreviewText,
    currentViewerCount,
    stockLevelCount,
    isLowStockNoticeEnabled,
    stockStatusLabel,
    saleCountdown,
    canOpenSizeGuide,
    sizeGuideText,
    rawSizeGuideHref,
    sizeGuideDialog,
    shippingPolicyDialog,
    questionDialog,
    shouldRenderStandaloneBuyBox,
    externalOnlyProduct,
    renderExternalPurchaseCta,
    isStrictlyOutOfStock,
    reviewsAverageRating,
  } = ctrl;

  if (!product) return null;

  const ratingValue =
    typeof product.rating === 'number'
      ? product.rating
      : typeof product.reviewSummary?.averageRating === 'number'
        ? product.reviewSummary.averageRating
        : reviewsAverageRating > 0
          ? reviewsAverageRating
          : 0;
  const reviewCount = product.reviewCount || product.reviewsCount || 0;
  const brand = (product as unknown as Record<string, unknown>)['vendor'] as string
    || (product as unknown as Record<string, unknown>)['brand'] as string
    || (prefersArabicCopy ? 'صيدلية معتمدة' : 'Trusted pharmacy');
  const viewers = currentViewerCount > 0 ? currentViewerCount : 18;
  const stockLeft = stockLevelCount > 0 ? stockLevelCount : 10;
  const description = shortDescription || descriptionPreviewText || '';
  const countdown = saleCountdown || { hours: '12', minutes: '30', seconds: '00' };

  return (
    <>
      {canOpenSizeGuide ? sizeGuideDialog : null}
      {shippingPolicyDialog}
      {questionDialog}

      <section className="w-full bg-background py-2 selection:bg-primary selection:text-primary-foreground">
        <div id={STOREFRONT_BUYBOX_ID} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 font-bold text-foreground">
              {brand}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-secondary px-3 py-1 font-bold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {prefersArabicCopy ? 'أصلي 100%' : '100% authentic'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 font-bold text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              {isStrictlyOutOfStock
                ? (prefersArabicCopy ? 'غير متوفر' : 'Out of stock')
                : (prefersArabicCopy ? 'متوفر' : 'In stock')}
            </span>
          </div>

          <h1 className="font-heading text-2xl font-black leading-snug tracking-tight text-foreground md:text-[2.15rem]">
            {product.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Truck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {prefersArabicCopy ? 'شحن سريع وآمن' : 'Fast secure shipping'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{prefersArabicCopy ? 'استرجاع مجاني خلال 7 أيام' : 'Free returns within 7 days'}</span>
            <span aria-hidden="true">·</span>
            <span>{prefersArabicCopy ? 'جودة مضمونة' : 'Quality guaranteed'}</span>
          </div>

          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="text-3xl font-black tracking-tight text-primary tabular-nums md:text-4xl">
              {displayPrice}
            </span>
            {originalPrice ? (
              <span className="text-base text-muted-foreground line-through tabular-nums">
                {originalPrice}
              </span>
            ) : null}
            {discount && discount > 0 ? (
              <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-black text-primary-foreground">
                {prefersArabicCopy ? `وفر ${discount}%` : `Save ${discount}%`}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
              {prefersArabicCopy
                ? `هناك ${viewers} شخص يشاهدون هذا المنتج الآن`
                : `${viewers} people are viewing this product`}
            </span>
            {ratingValue > 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-500">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Star
                    key={index}
                    className={`h-3.5 w-3.5 ${index < Math.round(ratingValue) ? 'fill-current' : 'opacity-30'}`}
                    aria-hidden="true"
                  />
                ))}
                <span className="ms-1 text-muted-foreground">
                  {ratingValue.toFixed(1)}
                  {reviewCount ? ` (${reviewCount})` : ''}
                </span>
              </span>
            ) : null}
          </div>

          {isLowStockNoticeEnabled ? (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-primary">
                {prefersArabicCopy
                  ? `أسرع! متبقي ${stockLeft} قطع فقط في المخزون`
                  : `Hurry! Only ${stockLeft} left in stock`}
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <span className="block h-full w-[72%] rounded-full bg-primary" />
              </div>
              <p className="text-[11px] text-muted-foreground">{stockStatusLabel}</p>
            </div>
          ) : null}

          <div className="flex items-center gap-2 rounded-lg bg-secondary/70 px-3 py-2.5">
            <span className="text-xs font-bold text-primary">
              {prefersArabicCopy ? 'باقي على انتهاء العرض' : 'Offer ends in'}
            </span>
            <div className="flex items-center gap-1" dir="ltr">
              {[
                { value: countdown.hours, label: prefersArabicCopy ? 'ساعة' : 'Hrs' },
                { value: countdown.minutes, label: prefersArabicCopy ? 'دقيقة' : 'Min' },
                { value: countdown.seconds, label: prefersArabicCopy ? 'ثانية' : 'Sec' },
              ].map((cell) => (
                <span key={cell.label} className="flex min-w-[42px] flex-col items-center rounded bg-primary px-1.5 py-1 text-primary-foreground">
                  <b className="text-sm font-black leading-none tabular-nums">{pad(cell.value)}</b>
                  <span className="mt-0.5 text-[8px] opacity-80">{cell.label}</span>
                </span>
              ))}
            </div>
          </div>

          {description ? (
            <p className="line-clamp-3 text-sm leading-7 text-muted-foreground">
              {description}
            </p>
          ) : null}

          {product.productVariants && product.productVariants.length > 0 ? (
            <VariantSelector
              variants={product.productVariants}
              selectedAttributes={selectedAttributes}
              onChange={setSelectedAttributes}
              variantSettings={variantSettings}
            />
          ) : null}

          {canOpenSizeGuide && rawSizeGuideHref ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5 text-xs">
              <span className="font-bold text-foreground">
                {prefersArabicCopy ? 'اعرف مقاسك' : 'Find your size'}
              </span>
              {isExternalHref(rawSizeGuideHref) ? (
                <a href={rawSizeGuideHref} target="_blank" rel="noreferrer" className="font-bold text-primary hover:underline">
                  {sizeGuideText || (prefersArabicCopy ? 'فتح الدليل' : 'Open guide')}
                </a>
              ) : (
                <Link to={rawSizeGuideHref} className="font-bold text-primary hover:underline">
                  {sizeGuideText || (prefersArabicCopy ? 'فتح الدليل' : 'Open guide')}
                </Link>
              )}
            </div>
          ) : null}

          {externalOnlyProduct ? (
            <div>{renderExternalPurchaseCta('card')}</div>
          ) : shouldRenderStandaloneBuyBox ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <QuantitySelector
                  value={quantity}
                  min={minQuantity}
                  max={maxQuantity}
                  onChange={setQuantity}
                  className="h-11 shrink-0 rounded-md border border-border bg-card"
                />
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={isStrictlyOutOfStock}
                  className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-md border border-primary bg-background px-4 text-sm font-black text-primary transition-colors hover:bg-secondary disabled:opacity-50"
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                  {addToCartText || (prefersArabicCopy ? 'إضافة للسلة' : 'Add to cart')}
                </button>
              </div>
              <button
                type="button"
                onClick={handleBuyNow}
                disabled={isStrictlyOutOfStock}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-black text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                {buyNowText || (prefersArabicCopy ? 'اشتري الآن' : 'Buy now')}
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {prefersArabicCopy ? 'توصيل ٢٤ ساعة' : '24h delivery'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {prefersArabicCopy ? 'دفع عند الاستلام' : 'Cash on delivery'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <RotateCcw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {prefersArabicCopy ? 'استبدال ١٤ يوم' : '14-day returns'}
            </span>
          </div>
        </div>
      </section>
    </>
  );
};

export default ShofyBuybox;
