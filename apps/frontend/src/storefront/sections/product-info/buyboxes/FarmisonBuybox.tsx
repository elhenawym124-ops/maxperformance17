import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import type { ProductInfoController } from '../productInfoTypes';
import { getVariantAttributes } from '../../../utils/variants';
import { STOREFRONT_BUYBOX_ID } from '../productInfoHelpers';

export interface FarmisonBuyboxProps {
  ctrl: ProductInfoController;
}

interface FarmisonQuoteItem {
  quote: string;
  author: string;
}

const DEFAULT_AR_QUOTES: FarmisonQuoteItem[] = [
  {
    quote: '“أفضل لحم بلدي جربته على الإطلاق؛ طراوة ممتازة وطعم واضح في الطبخ بدون أي زفارة.”',
    author: 'أحمد م. — القاهرة',
  },
  {
    quote: '“التقطيع نظيف جدًا والتغليف المفرغ من الهواء حافظ على الطزاجة كأنها من المزرعة للتو.”',
    author: 'سارة ع. — الجيزة',
  },
  {
    quote: '“التسوية سريعة جدًا والطاجن طلع دايب والوزن مضبوط بالجرام.”',
    author: 'طارق ن. — الإسكندرية',
  },
];

const DEFAULT_EN_QUOTES: FarmisonQuoteItem[] = [
  {
    quote: '“Easily the best beef cuts we have ever cooked — tender, rich flavour and cleanly butchered.”',
    author: 'Oliver T. — London',
  },
  {
    quote: '“Arrived chilled and vacuum-packed, trimmed cleanly with generous marbling.”',
    author: 'Claire W. — Yorkshire',
  },
];

export const FarmisonBuybox: React.FC<FarmisonBuyboxProps> = ({ ctrl }) => {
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
    stockStatusLabel,
    safeDescription,
    descriptionPreviewText,
    externalOnlyProduct,
    showExternalAffiliateCta,
    renderExternalPurchaseCta,
    sectionSettings,
  } = ctrl;

  const [quoteIdx, setQuoteIdx] = useState(0);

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

  const quotes = useMemo<FarmisonQuoteItem[]>(() => {
    const rawCustom = Array.isArray(sectionSettings?.reviewQuotes)
      ? sectionSettings.reviewQuotes
      : [];
    const validCustom = rawCustom
      .filter((item: any) => item && typeof item.quote === 'string' && item.quote.trim())
      .map((item: any) => ({
        quote: item.quote.trim(),
        author: String(item.author || '').trim(),
      }));
    if (validCustom.length > 0) return validCustom;

    const productReviews = Array.isArray((product as any)?.reviews)
      ? (product as any).reviews
          .filter((rev: any) => rev && typeof rev.comment === 'string' && rev.comment.trim())
          .map((rev: any) => ({
            quote: `“${rev.comment.trim()}”`,
            author: String(rev.customerName || rev.author || (prefersArabicCopy ? 'عميل موثق' : 'Verified Customer')).trim(),
          }))
      : [];
    if (productReviews.length > 0) return productReviews;

    return prefersArabicCopy ? DEFAULT_AR_QUOTES : DEFAULT_EN_QUOTES;
  }, [product, sectionSettings?.reviewQuotes, prefersArabicCopy]);

  if (!product) {
    return null;
  }

  const safeQuoteIdx = quotes.length > 0 ? quoteIdx % quotes.length : 0;
  const activeQuote = quotes[safeQuoteIdx];

  const singleVariantWeight = useMemoFallbackWeight(
    product,
    selectedVariant,
    prefersArabicCopy,
  );

  return (
    <div
      id={STOREFRONT_BUYBOX_ID}
      className="w-full bg-[#F9F9F8] text-[#1C2B45]"
      style={{ borderRadius: '0px' }}
    >
      {/* Title */}
      <h1 className="font-heading text-[26px] font-bold leading-[1.22] tracking-tight text-[#1C2B45] sm:text-[32px] lg:text-[34px]">
        {product.name}
      </h1>

      {/* Price (Sage Teal #648381 matching Farmison PDP) */}
      <div className="mt-2.5 flex flex-wrap items-baseline gap-3">
        <span className="text-[20px] font-normal tracking-wide text-[#648381] tabular-nums sm:text-[22px]">
          {displayPrice}
        </span>
        {originalPrice ? (
          <span className="text-sm text-[#8B93A1] line-through tabular-nums">
            {originalPrice}
          </span>
        ) : null}
      </div>

      {/* Hairline Stone Divider */}
      <div className="my-4 h-px w-full bg-[#EAE5DC]" />

      {/* Weight readout or sharp 0px variant selector */}
      {optionGroups.length > 0 ? (
        <div className="space-y-3 pb-1">
          {optionGroups.map((group) => {
            const currentValue =
              selectedAttributes?.[group.name] ?? group.values[0] ?? '';
            return (
              <div key={group.name} className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#5E6775]">
                  <span className="font-medium">{group.name}</span>
                  <span className="font-semibold text-[#1C2B45]">{currentValue}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {group.values.map((val) => {
                    const isSelected = currentValue === val;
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
                        className={`min-h-[40px] rounded-none border px-4 py-2 text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'border-[#1C2B45] bg-[#1C2B45] text-white'
                            : 'border-[#B4A893] bg-white text-[#1C2B45] hover:border-[#1C2B45]'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : singleVariantWeight ? (
        <p className="text-[13px] font-medium text-[#5E6775]">
          {singleVariantWeight}
        </p>
      ) : null}

      {/* Stock note only if out of stock */}
      {isStrictlyOutOfStock && stockStatusLabel ? (
        <p className="mt-2 text-xs font-semibold text-[#945D5E]">
          {stockStatusLabel}
        </p>
      ) : null}

      {/* Side-by-side Quantity Box (126px × 52px) + Add to Cart Button (#945D5E, 0px corners) */}
      <div className="mt-5">
        {externalOnlyProduct && showExternalAffiliateCta ? (
          renderExternalPurchaseCta('block')
        ) : (
          <div className="flex flex-row items-stretch gap-3">
            <div
              className="flex h-[52px] w-[126px] shrink-0 items-center justify-between rounded-none border border-[#B4A893] bg-white px-1"
              aria-label={prefersArabicCopy ? 'الكمية' : 'Quantity'}
            >
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(minQuantity, q - 1))}
                disabled={isStrictlyOutOfStock || quantity <= minQuantity}
                className="inline-flex h-full w-9 items-center justify-center rounded-none text-[#1C2B45] transition-colors hover:bg-[#F9F9F8] disabled:opacity-35"
                aria-label={prefersArabicCopy ? 'إنقاص الكمية' : 'Decrease quantity'}
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <span className="min-w-[2ch] text-center text-sm font-semibold text-[#1C2B45] tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                disabled={isStrictlyOutOfStock || quantity >= maxQuantity}
                className="inline-flex h-full w-9 items-center justify-center rounded-none text-[#1C2B45] transition-colors hover:bg-[#F9F9F8] disabled:opacity-35"
                aria-label={prefersArabicCopy ? 'زيادة الكمية' : 'Increase quantity'}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            <button
              type="button"
              disabled={isStrictlyOutOfStock}
              onClick={handleAddToCart}
              className="inline-flex h-[52px] flex-1 items-center justify-center gap-2.5 rounded-none bg-[#945D5E] px-6 text-[15px] font-semibold tracking-wide text-white transition-colors hover:bg-[#A1696A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.75} />
              <span>{addToCartText}</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline Customer Quote Slider (below Add to Cart) */}
      {activeQuote ? (
        <div className="my-7 border-y border-[#EAE5DC] py-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setQuoteIdx((idx) => (idx - 1 + quotes.length) % quotes.length)
              }
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-[#1C2B45]/60 transition-colors hover:text-[#1C2B45]"
              aria-label={prefersArabicCopy ? 'التقييم السابق' : 'Previous quote'}
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
            </button>

            <div className="flex-1 text-center">
              <p className="font-heading text-[15px] font-semibold leading-[1.65] text-[#1C2B45] sm:text-[16px]">
                {activeQuote.quote}
              </p>
              <div
                className="mt-2.5 flex items-center justify-center gap-1"
                aria-label="5 out of 5 stars"
              >
                {Array.from({ length: 5 }).map((_, starIdx) => (
                  <Star
                    key={starIdx}
                    className="h-3.5 w-3.5 fill-[#648381] text-[#648381]"
                  />
                ))}
              </div>
              {activeQuote.author ? (
                <p className="mt-1.5 text-xs text-[#6B7380]">
                  {activeQuote.author}
                </p>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setQuoteIdx((idx) => (idx + 1) % quotes.length)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-[#1C2B45]/60 transition-colors hover:text-[#1C2B45]"
              aria-label={prefersArabicCopy ? 'التقييم التالي' : 'Next quote'}
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Product Editorial Description */}
      {safeDescription ? (
        <div
          className="prose prose-sm max-w-none text-[15px] leading-[1.85] text-[#1C2B45] [&_p]:mb-3 [&_strong]:font-bold [&_strong]:text-[#1C2B45] [&_ul]:list-disc [&_ul]:ps-5"
          dangerouslySetInnerHTML={{ __html: safeDescription }}
        />
      ) : descriptionPreviewText ? (
        <p className="text-[15px] leading-[1.85] text-[#1C2B45]">
          {descriptionPreviewText}
        </p>
      ) : null}
    </div>
  );
};

function useMemoFallbackWeight(
  product: any,
  selectedVariant: any,
  prefersArabicCopy?: boolean,
): string {
  const variantTitle = String(selectedVariant?.title || selectedVariant?.name || '').trim();
  if (variantTitle && variantTitle.toLowerCase() !== 'default title') {
    return variantTitle;
  }
  const weightRaw = product?.weight ?? product?.metadata?.weight;
  if (typeof weightRaw === 'string' && weightRaw.trim()) {
    return weightRaw.trim();
  }
  if (typeof weightRaw === 'number' && Number.isFinite(weightRaw) && weightRaw > 0) {
    return prefersArabicCopy ? `${weightRaw} كجم` : `${weightRaw} kg`;
  }
  return '';
}

export default FarmisonBuybox;
