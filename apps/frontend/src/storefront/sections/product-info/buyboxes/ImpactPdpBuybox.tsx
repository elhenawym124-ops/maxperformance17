import React, { useState } from 'react';
import type { ProductInfoController } from '../productInfoTypes';
import QuantitySelector from '../../../components/QuantitySelector';
import Accordion from '../components/Accordion';
import ProductDescription from '../components/ProductDescription';
import ConfigurableTrustBadges from '../components/ConfigurableTrustBadges';
import { STOREFRONT_BUYBOX_ID } from '../productInfoHelpers';
import { isMarketplaceThemePreview } from '../../../preview/previewContext';

export const ImpactPdpBuybox: React.FC<{ ctrl: ProductInfoController }> = ({ ctrl }) => {
  const {
    product,
    theme,
    displayPrice,
    originalPrice,
    reviewsAverageRating,
    quantity,
    minQuantity = 1,
    maxQuantity = 99,
    setQuantity,
    handleAddToCart,
    handleBuyNow,
    addToCartText,
    buyNowText,
    descriptionTitle,
    safeDescription,
    descriptionPreviewText,
    shippingTitle,
    shippingText,
    commonVariantSelector,
    isStrictlyOutOfStock,
    showTrustBadges,
    guaranteesTitle,
    guaranteesSubtitle,
    guaranteeItems,
    guaranteeStyle,
    sizeGuideDialog,
    shippingPolicyDialog,
    questionDialog,
  } = ctrl;

  if (!product) return null;

  const vendor =
    (product as { vendor?: string }).vendor ||
    product.category?.name ||
    'PLAYGROUND';

  const rating =
    reviewsAverageRating > 0
      ? reviewsAverageRating.toFixed(1)
      : null;

  const productImages = (product.images || []).filter(
    (image): image is string => typeof image === 'string' && Boolean(image),
  );
  const [activeSwatch, setActiveSwatch] = useState(0);
  const isPreview = isMarketplaceThemePreview();
  const showImageSwatches = !commonVariantSelector && productImages.length > 1;
  const showPreviewColorSwatches =
    !commonVariantSelector && !showImageSwatches && isPreview;
  const previewColors = ['#f6f2e9', '#1f2a44', '#b7a58a', '#4f5837'];

  const selectSwatch = (index: number) => {
    setActiveSwatch(index);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('impact-gallery-select', { detail: { index } }),
      );
    }
  };

  const trustItems = Array.isArray(guaranteeItems)
    ? guaranteeItems
        .map((item) => (typeof item === 'string' ? item : item?.title))
        .filter((item): item is string => Boolean(item))
    : [];

  return (
    <section id={STOREFRONT_BUYBOX_ID} className="impact-pdp-info" dir={theme?.direction || 'rtl'}>
      <p className="impact-pdp-vendor">{vendor}</p>
      <h1 className="impact-pdp-title">{product.name}</h1>

      <div className="impact-pdp-meta">
        <div className="impact-pdp-price">
          <span className="impact-pdp-price-current">{displayPrice}</span>
          {originalPrice ? <span className="impact-pdp-price-compare">{originalPrice}</span> : null}
        </div>
        {rating ? (
          <span className="impact-pdp-rating">
            {rating}
            <span className="impact-pdp-star" aria-hidden="true">★</span>
          </span>
        ) : null}
      </div>

      <div className="impact-pdp-divider" />

      {showImageSwatches ? (
        <div className="impact-pdp-colors">
          <p>اللون</p>
          <div className="impact-pdp-swatches">
            {productImages.slice(0, 4).map((image, index) => (
              <button
                key={`${image}-${index}`}
                type="button"
                className={`impact-pdp-swatch ${index === activeSwatch ? 'is-active' : ''}`}
                onClick={() => selectSwatch(index)}
                aria-label={`اختيار اللون ${index + 1}`}
              >
                <img src={image} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showPreviewColorSwatches ? (
        <div className="impact-pdp-colors">
          <p>اللون</p>
          <div className="impact-pdp-swatches">
            {previewColors.map((color, index) => (
              <button
                key={color}
                type="button"
                className={`impact-pdp-swatch is-color ${index === activeSwatch ? 'is-active' : ''}`}
                onClick={() => setActiveSwatch(index)}
                aria-label={`اختيار اللون ${index + 1}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
      ) : null}

      {commonVariantSelector ? (
        <div className="impact-pdp-variants">{commonVariantSelector}</div>
      ) : null}

      <div className="impact-pdp-quantity">
        <p>الكمية</p>
        <QuantitySelector
          value={quantity}
          min={minQuantity}
          max={maxQuantity}
          onChange={setQuantity}
        />
      </div>

      <p className={`impact-pdp-stock ${isStrictlyOutOfStock ? 'is-out' : ''}`}>
        <span className="impact-pdp-stock-icon" aria-hidden="true">
          {isStrictlyOutOfStock ? '×' : '✓'}
        </span>
        {isStrictlyOutOfStock ? 'غير متوفر' : 'متوفر'}
      </p>

      <div className="impact-pdp-actions">
        <button
          type="button"
          className="impact-pdp-add"
          onClick={handleAddToCart}
          disabled={isStrictlyOutOfStock}
        >
          {addToCartText}
        </button>
        <button
          type="button"
          className="impact-pdp-buy"
          onClick={handleBuyNow}
          disabled={isStrictlyOutOfStock}
        >
          {buyNowText}
        </button>
      </div>

      <div className="impact-pdp-shipping">
        <p className="impact-pdp-shipping-title">شحن سريع</p>
        <p className="impact-pdp-shipping-text">
          {shippingText ||
            'اطلبي قبل 12 الظهر ويوصلك في نفس اليوم داخل القاهرة والجيزة.'}
        </p>
      </div>

      <div className="impact-pdp-accordions">
        <Accordion title={descriptionTitle} defaultOpen={false}>
          <ProductDescription
            safeDescription={safeDescription}
            emptyText={descriptionPreviewText}
          />
        </Accordion>
        <Accordion title={shippingTitle} defaultOpen={false}>
          <p className="impact-pdp-accordion-text">{shippingText}</p>
        </Accordion>
      </div>

      {showTrustBadges && trustItems.length > 0 ? (
        <ConfigurableTrustBadges
          title={guaranteesTitle}
          subtitle={guaranteesSubtitle}
          items={trustItems}
          variant={guaranteeStyle}
          className="impact-pdp-trust"
        />
      ) : null}

      {sizeGuideDialog}
      {shippingPolicyDialog}
      {questionDialog}
    </section>
  );
};
