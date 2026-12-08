import React from 'react';
import StorefrontProductImage from '../../StorefrontProductImage';
import { ProductCardController } from '../productCardTypes';

/**
 * Sense-style product tile: a soft square image, a quiet centered title and a
 * single price row. No add-to-cart chrome — the whole card is the link, exactly
 * like the reference editorial grid.
 */
export const SenseProductCard: React.FC<{ ctrl: ProductCardController }> = ({ ctrl }) => {
  const {
    variant,
    CardShell,
    imageCandidates,
    name,
    resolvedImageLoading,
    resolvedImageFetchPriority,
    renderImageFallback,
    formattedPrice,
    formattedComparePrice,
    hasDiscount,
  } = ctrl;

  const isFeature = variant === 'sense-feature';

  return (
    <CardShell
      className={`sense-card${isFeature ? ' sense-card--feature' : ''}`}
    >
      <div className="sense-card__media">
        <StorefrontProductImage
          candidates={imageCandidates}
          alt={name}
          loading={resolvedImageLoading}
          fetchpriority={resolvedImageFetchPriority}
          width={isFeature ? '900' : '500'}
          height={isFeature ? '1100' : '500'}
          className="sense-card__image"
          fallback={renderImageFallback('sense-card__fallback')}
        />
        {hasDiscount ? (
          <span className="sense-card__badge">Sale</span>
        ) : null}
      </div>
      <div className="sense-card__body">
        <h3 className="sense-card__title">{name}</h3>
        <div className="sense-card__price" dir="ltr">
          <span className="sense-card__price-current">{formattedPrice}</span>
          {formattedComparePrice ? (
            <s className="sense-card__price-compare">{formattedComparePrice}</s>
          ) : null}
        </div>
      </div>
    </CardShell>
  );
};
