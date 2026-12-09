import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { MotionProductCard, toDemoCard, type MotionCardModel } from './MotionCard';
import { MOTION_PRODUCTS, motionAsset, motionProductBySlug } from './motionData';
import { MotionFooterPromos } from '../../components/footer/storefrontFooter/MotionFooter';
import './motion.css';

const Chevron = () => (
  <svg viewBox="0 0 28 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="m1.57 1.59 12.76 12.77L27.1 1.59" />
  </svg>
);

const TruckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M3 7h10v9H3V7Zm10 3h4l3 3v3h-7v-6Z" />
    <circle cx="7" cy="18" r="2" />
    <circle cx="17" cy="18" r="2" />
  </svg>
);

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <circle cx="18" cy="18" r="2.5" />
    <path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" />
  </svg>
);

const MotionProductPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const demoProduct = isPreview ? motionProductBySlug(id) : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 8 }, null, { enabled: !isPreview });

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? `€${value.toFixed(2).replace('.', ',')}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const name = demoProduct?.name || product?.name || 'Motion';
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct
    ? demoProduct.comparePrice
    : Number(product?.comparePrice) || undefined;
  const colors = demoProduct?.colors || [];
  const sizes = useMemo(
    () => (demoProduct?.sizes?.length ? demoProduct.sizes : ['XS', 'S', 'M', 'L', 'XL', '2XL']),
    [demoProduct?.sizes],
  );
  const sizesLabel = demoProduct?.sizesLabel || 'Size';
  const description = demoProduct?.description || product?.description || '';
  const bullets = demoProduct?.bullets || [
    'Made for movement',
    'Machine wash cold',
    'Imported',
  ];

  const gallery = useMemo(() => {
    if (demoProduct?.gallery?.length) return demoProduct.gallery;
    if (product?.images?.length) return product.images;
    if (product) return [getPrimaryProductImage(product) || motionAsset('hero-1.jpg')];
    return [motionAsset('hero-1.jpg')];
  }, [demoProduct?.gallery, product]);

  const related = useMemo<MotionCardModel[]>(() => {
    if (isPreview) {
      return MOTION_PRODUCTS.filter((item) => item.id !== demoProduct?.id).slice(0, 4).map(toDemoCard);
    }
    return liveProducts
      .filter((item) => item.id !== product?.id)
      .slice(0, 4)
      .map((item) => ({
        id: item.id,
        slug: item.slug || item.id,
        name: item.name,
        price: Number(item.price) || 0,
        comparePrice: Number(item.comparePrice) || undefined,
        image: getPrimaryProductImage(item) || motionAsset('hero-1.jpg'),
        hoverImage: item.images?.[1] || undefined,
      }));
  }, [demoProduct?.id, isPreview, liveProducts, product?.id]);

  const [activeImage, setActiveImage] = useState(0);
  const [selectedColor, setSelectedColor] = useState(0);
  const [selectedSize, setSelectedSize] = useState(sizes[0]);
  const [openPanel, setOpenPanel] = useState<string | null>(null);

  useEffect(() => {
    setActiveImage(0);
    setSelectedSize(sizes[0]);
  }, [sizes, demoProduct?.id]);

  const addToCart = (openCart: boolean) => {
    addItem(
      {
        productId: demoProduct?.id || product?.id || String(id),
        name,
        price,
        comparePrice,
        imageUrl: gallery[0],
        quantity: 1,
      },
      { openCart },
    );
  };

  if (isLoading && !demoProduct) {
    return (
      <div className="motion-theme m-pdp m-pdp--loading">
        <div className="m-page-width">Loading…</div>
      </div>
    );
  }

  return (
    <div className="motion-theme m-pdp" dir="ltr" lang="en">
      <div className="m-page-width">
        <nav className="m-breadcrumb" aria-label="Breadcrumb">
          <Link to={href('/')}>Home</Link>
          <span>/</span>
          <span>{name}</span>
        </nav>

        <div className="m-pdp__grid">
          <div className="m-pdp__gallery">
            <div className="m-pdp__thumbs">
              {gallery.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  className={activeImage === index ? 'is-active' : ''}
                  onClick={() => setActiveImage(index)}
                  aria-label={`View image ${index + 1}`}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
            <div className="m-pdp__main-image">
              <img src={gallery[activeImage] || gallery[0]} alt={name} />
            </div>
          </div>

          <div className="m-pdp__info">
            <h1 className="m-pdp__title">{name}</h1>
            <div className="m-pdp__price">
              <span className="m-pdp__price-caption">Regular price</span>
              {comparePrice && comparePrice > price ? <s>{priceLabel(comparePrice)}</s> : null}
              <span>{priceLabel(price)}</span>
            </div>

            {colors.length ? (
              <div className="m-pdp__option">
                <div className="m-pdp__option-label">
                  Color <span>— {colors[selectedColor]?.name}</span>
                </div>
                <div className="m-pdp__swatches">
                  {colors.map((color, index) => (
                    <button
                      key={color.name}
                      type="button"
                      className={selectedColor === index ? 'is-active' : ''}
                      style={{ backgroundColor: color.hex }}
                      aria-label={color.name}
                      title={color.name}
                      onClick={() => setSelectedColor(index)}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <div className="m-pdp__option">
              <div className="m-pdp__option-label">{sizesLabel}</div>
              <div className="m-pdp__sizes">
                {sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={selectedSize === size ? 'is-active' : ''}
                    onClick={() => setSelectedSize(size)}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div className="m-pdp__stock">
              <div>
                <TruckIcon />
                <span>Free worldwide shipping</span>
              </div>
              <div>
                <span className="m-dot" />
                <span>In stock, ready to ship</span>
              </div>
            </div>

            <button type="button" className="m-pdp__add" onClick={() => addToCart(true)}>
              Add to cart
            </button>
            <button type="button" className="m-pdp__buy" onClick={() => { addToCart(false); navigate(href('/checkout')); }}>
              Buy it now
            </button>

            <div className="m-pdp__description">
              <p>
                <strong>{description.split('. ')[0]}.</strong>{' '}
                {description.split('. ').slice(1).join('. ')}
              </p>
              <ul>
                {bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </div>

            <div className="m-accordions">
              {[
                {
                  id: 'size-guide',
                  title: 'Size guide',
                  body: 'Measure around the chest at the fullest point. If you are between sizes, size up for a relaxed fit or stay true to size for a close fit.',
                },
                {
                  id: 'ask',
                  title: 'Ask a question',
                  body: 'Our team is on hand for sizing, fabric and delivery questions. Email hello@motiontheme.com and we will reply the same working day.',
                },
              ].map((panel) => (
                <div key={panel.id} className={`m-accordion${openPanel === panel.id ? ' is-open' : ''}`}>
                  <button type="button" onClick={() => setOpenPanel(openPanel === panel.id ? null : panel.id)}>
                    <span>{panel.title}</span>
                    <Chevron />
                  </button>
                  <div className="m-accordion__body">
                    <p>{panel.body}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="m-pdp__share">
              <ShareIcon />
              <span>Share</span>
              <button type="button">Facebook</button>
              <button type="button">Twitter</button>
              <button type="button">Pinterest</button>
            </div>
          </div>
        </div>

        <section className="m-related">
          <h2>You may also like</h2>
          <div className="m-related__grid">
            {related.map((card) => (
              <MotionProductCard
                key={card.id}
                card={card}
                href={href(`/product/${card.slug}`)}
                priceLabel={priceLabel}
              />
            ))}
          </div>
        </section>
      </div>

      <MotionFooterPromos />
    </div>
  );
};

export default MotionProductPage;
