import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { MotionProductCard, toDemoCard, type MotionCardModel } from './MotionCard';
import { MOTION_PRODUCTS, motionAsset } from './motionData';
import { MotionFooterPromos } from '../../components/footer/storefrontFooter/MotionFooter';
import './motion.css';

const MotionShopPage: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? `€${value.toFixed(2).replace('.', ',')}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });

  const cards = useMemo<MotionCardModel[]>(() => {
    if (isPreview) return MOTION_PRODUCTS.map(toDemoCard);
    return liveProducts.map((product) => ({
      id: product.id,
      slug: product.slug || product.id,
      name: product.name,
      price: Number(product.price) || 0,
      comparePrice: Number(product.comparePrice) || undefined,
      image: getPrimaryProductImage(product) || motionAsset('hero-1.jpg'),
      hoverImage: product.images?.[1] || undefined,
    }));
  }, [isPreview, liveProducts]);

  return (
    <div className="motion-theme m-shop" dir="ltr" lang="en">
      <div className="m-page-width">
        <nav className="m-breadcrumb" aria-label="Breadcrumb">
          <Link to={href('/')}>Home</Link>
          <span>/</span>
          <span>Products</span>
        </nav>

        <div className="m-shop__grid">
          {cards.map((card) => (
            <MotionProductCard
              key={card.id}
              card={card}
              href={href(`/product/${card.slug}`)}
              priceLabel={priceLabel}
              ratio="portrait"
            />
          ))}
        </div>

        <nav className="m-pagination" aria-label="Pagination">
          <button type="button" className="is-active">
            1
          </button>
          <button type="button">2</button>
          <button type="button">3</button>
          <button type="button" aria-label="Next page">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </button>
        </nav>
      </div>

      <MotionFooterPromos />
    </div>
  );
};

export default MotionShopPage;
