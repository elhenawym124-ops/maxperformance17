import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource } from '../../preview/previewContext';
import { ProductList } from './LinesHome';
import {
  LINES_IMAGE_FALLBACK,
  demoProductBySlug,
  resolveProductSwatches,
  toDemoCard,
  toLiveCard,
  type LinesCard,
} from './linesCards';
import {
  LINES_DEMO_PRODUCTS,
  LINES_PDP_DESCRIPTION_HTML,
  LINES_PDP_POLICIES,
  linesAsset,
} from './linesData';
import './lines.css';

const DEFAULT_SIZES = ['S (Small)', 'M (Medium)', 'L (Large)'];
const TOTAL_SECONDS = 11 * 60 * 60 + 59 * 60 + 56;

const formatCountdownPart = (value: number) => String(Math.max(0, value)).padStart(2, '0');

const Star: React.FC<{ filled: boolean; size?: number; color?: string }> = ({
  filled,
  size = 14,
  color = '#f5a623',
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    aria-hidden="true"
    style={{ display: 'block', flexShrink: 0 }}
  >
    <path
      d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
      fill={filled ? color : '#d9d9d9'}
    />
  </svg>
);

const DescAccordion: React.FC<{
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, open, onToggle, children }) => (
  <div className="lq-desc-item" data-open={open ? 'true' : 'false'}>
    <button className="lq-desc-toggle" type="button" aria-expanded={open} onClick={onToggle}>
      <span className="lq-desc-toggle-label">
        <span>{title}</span>
      </span>
      <span className="lq-desc-chevron" />
    </button>
    <div className="lq-desc-panel">
      <div className="lq-desc-content">{children}</div>
    </div>
  </div>
);

const LinesProductPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const isPreview = resolvePreviewSource(location.search) === 'marketplace';
  const demoProduct = isPreview ? demoProductBySlug(id) : undefined;
  const { product, isLoading } = useProduct(id, {
    enabled: Boolean(id) && !demoProduct,
  });
  const { products: liveProducts } = useProducts(
    { limit: 8 },
    null,
    { enabled: !isPreview },
  );

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const name = demoProduct?.name || product?.name || 'Kids Fashion';
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct
    ? demoProduct.comparePrice
    : Number(product?.comparePrice) || undefined;
  const description =
    demoProduct?.description ||
    product?.description ||
    'The cotton long-sleeved striped t-shirt features a classic crew neckline, easy short sleeves.';
  const gallery = useMemo(() => {
    if (demoProduct?.gallery?.length) return demoProduct.gallery;
    if (product?.images?.length) return product.images;
    if (product) return [getPrimaryProductImage(product) || LINES_IMAGE_FALLBACK];
    return [LINES_IMAGE_FALLBACK];
  }, [demoProduct?.gallery, product]);

  const sizes = useMemo(() => {
    if (demoProduct?.swatches?.length) return demoProduct.swatches;
    if (product) {
      const liveSizes = resolveProductSwatches(product);
      if (liveSizes.length > 0) return liveSizes;
    }
    return DEFAULT_SIZES;
  }, [demoProduct?.swatches, product]);

  const stock = demoProduct?.stock ?? (Number(product?.inventory) || 20);
  const watchers = demoProduct?.watchers ?? 19;
  const discountPercent =
    comparePrice && comparePrice > price
      ? Math.round(100 - (price / comparePrice) * 100)
      : 0;
  const badge = demoProduct?.badge || (discountPercent ? `-${discountPercent}%` : '');
  const descriptionHtml = demoProduct
    ? LINES_PDP_DESCRIPTION_HTML
    : description
      ? `<p>${description}</p>`
      : LINES_PDP_DESCRIPTION_HTML;

  const [selectedSize, setSelectedSize] = useState(sizes[0] || DEFAULT_SIZES[0]);
  const [quantity, setQuantity] = useState(1);
  const [countdown, setCountdown] = useState(TOTAL_SECONDS);
  const [openSection, setOpenSection] = useState('Description');
  const [showFixed, setShowFixed] = useState(false);
  const buyBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sizes.includes(selectedSize)) {
      setSelectedSize(sizes[0] || DEFAULT_SIZES[0]);
    }
  }, [selectedSize, sizes]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((current) => (current > 0 ? current - 1 : TOTAL_SECONDS));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const brand =
      (isPreview
        ? 'Glozin'
        : settings?.storefront?.settings?.storeName || settings?.company?.name) || 'Glozin';
    document.title = `${name} | ${brand}`;
  }, [isPreview, name, settings?.company?.name, settings?.storefront?.settings?.storeName]);

  useEffect(() => {
    const element = buyBoxRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setShowFixed(!entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const isWishlisted = (productId: string) =>
    wishlistItems.some((item) => item.productId === productId);
  const productKey = demoProduct?.id || product?.id || id || 'lines-product';
  const activeImage = gallery[0] || LINES_IMAGE_FALLBACK;
  const wished = isWishlisted(productKey);

  const formatPrice = (value: number) =>
    isPreview
      ? `${Math.round(value).toLocaleString('en-US')} EGP`
      : formatStorefrontCurrency(value, currency);

  const buildCartItem = () => ({
    productId: productKey,
    name,
    price,
    comparePrice,
    imageUrl: activeImage,
    quantity,
    attributes: { Size: selectedSize },
  });

  const addToCart = () => {
    addItem(buildCartItem(), { openCart: true });
  };

  const buyNow = () => {
    addItem(buildCartItem(), { openCart: false });
    navigate(buildStorefrontPath(location.pathname, '/checkout', location.search));
  };

  const handleWishlist = () => {
    toggleWishlist(productKey);
  };

  const days = Math.floor(countdown / 86400);
  const hours = Math.floor((countdown % 86400) / 3600);
  const minutes = Math.floor((countdown % 3600) / 60);
  const seconds = countdown % 60;

  const similarCards = useMemo<LinesCard[]>(() => {
    if (isPreview) {
      return LINES_DEMO_PRODUCTS.filter(
        (item) => item.slug !== demoProduct?.slug && item.id !== productKey,
      )
        .slice(0, 4)
        .map((item) => toDemoCard(item, previewHref));
    }

    return liveProducts
      .filter((item) => item.id !== product?.id && item.slug !== id)
      .slice(0, 4)
      .map((item) => toLiveCard(item, previewHref));
  }, [demoProduct?.slug, id, isPreview, liveProducts, previewHref, product?.id, productKey]);

  const handleCardAddToCart = (event: React.MouseEvent, card: LinesCard) => {
    event.preventDefault();
    event.stopPropagation();
    addItem(
      {
        productId: card.id,
        name: card.name,
        price: card.price,
        comparePrice: card.comparePrice,
        imageUrl: card.image,
        quantity: 1,
      },
      { openCart: true },
    );
  };

  const handleCardWishlist = (event: React.MouseEvent, card: LinesCard) => {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist(card.id);
  };

  if (!demoProduct && !product && isLoading) {
    return (
      <div className="lines-theme lines-pdp-page" dir="ltr" lang="en">
        <main className="lines-main">
          <div className="lines-container">
            <div className="lines-pdp-shell" style={{ minHeight: '70vh', paddingTop: 40 }}>
              <div className="ab-pd-name">Loading product…</div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!demoProduct && !product) {
    return (
      <div className="lines-theme lines-pdp-page" dir="ltr" lang="en">
        <main className="lines-main">
          <div className="lines-container">
            <div className="lines-pdp-shell" style={{ minHeight: '60vh', paddingTop: 60 }}>
              <div className="ab-pd-name">Product not found</div>
              <Link className="ab-plist-viewall-btn" to={previewHref('/shop')}>
                Back to shop
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="lines-theme lines-pdp-page" dir="ltr" lang="en">
      <main className="lines-main">
        <div className="lines-container">
          <div className="lines-pdp-shell">
            <nav className="ab-breadcrumbs" aria-label="Breadcrumb">
              <ol className="ab-breadcrumbs-list">
                <li className="ab-breadcrumbs-item">
                  <Link to={previewHref('/')}>Home</Link>
                  <span className="ab-breadcrumbs-sep" />
                </li>
                <li className="ab-breadcrumbs-item ab-breadcrumbs-current" aria-current="page">
                  {name}
                </li>
              </ol>
            </nav>

            <div className="p_content_container relative">
              <div className="p_gallery_container">
                <div className="ab-gallery">
                  <div className="ab-gallery-stage">
                    <div className="ab-gallery-track">
                      {gallery.map((image, index) => (
                        <div key={`${image}-${index}`} className="ab-gallery-slide">
                          <img
                            src={image}
                            alt={name}
                            className="ab-gallery-media"
                            loading={index === 0 ? 'eager' : 'lazy'}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p_details_container">
                <div className="lines-pdp-details">
                  <div className="ab-pd" style={{ '--ab-sale-badge-bg': '#c94a4a', '--ab-sale-badge-text': '#ffffff' } as React.CSSProperties}>
                    <div className="ab-pd-title-block">
                      {badge ? (
                        <div className="ab-pd-badge-row">
                          <span className="ab-pd-sale-badge">{badge}</span>
                        </div>
                      ) : null}
                      <h1 className="ab-pd-name">{name}</h1>
                    </div>

                    <div className="ab-pd-price-row">
                      <span className="ab-pd-price ab-pd-price-sale">
                        {formatPrice(price)}
                      </span>
                      {comparePrice ? (
                        <span className="ab-pd-price-old">{formatPrice(comparePrice)}</span>
                      ) : null}
                    </div>

                    <div className="ab-pd-divider" />
                    <p className="ab-pd-description">{description}</p>
                  </div>

                  <div className="lines-pdp-size">
                    <h2 className="variation_name">Size: {selectedSize}</h2>
                    <div className="button_variations_container">
                      {sizes.map((size) => (
                        <button
                          key={size}
                          type="button"
                          className={`button_variation${
                            selectedSize === size ? ' button_variation_checked' : ''
                          }`}
                          aria-pressed={selectedSize === size}
                          onClick={() => setSelectedSize(size)}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ab-fake-counter">
                    <div className="ab-fc-header">
                      <span className="ab-fc-icon" aria-hidden="true">🔥</span>
                      <span className="ab-fc-title">Time Left For Discount</span>
                    </div>
                    <div className="ab-fc-digits" dir="ltr">
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(days)}</span>
                        <span className="ab-fc-label">Days</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(hours)}</span>
                        <span className="ab-fc-label">Hours</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(minutes)}</span>
                        <span className="ab-fc-label">Minutes</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(seconds)}</span>
                        <span className="ab-fc-label">Seconds</span>
                      </div>
                    </div>
                  </div>

                  <div className="ab-fake-stock">
                    <p className="ab-fs-text">Only Remaining {stock} Pieces</p>
                    <div className="ab-fs-bar">
                      <div
                        className="ab-fs-fill"
                        style={{ '--ab-fs-fill-target': '78%' } as React.CSSProperties}
                      />
                    </div>
                  </div>

                  <div className="ab-fake-visitor">
                    <span className="ab-fv-icon">
                      <span className="ab-fv-eye" aria-hidden="true" />
                    </span>
                    <p className="ab-fv-text">
                      <span className="ab-fv-count">{watchers}</span> Watching this product Now
                    </p>
                  </div>

                  <div ref={buyBoxRef} className="lines-pdp-buy-row">
                    <div className="quantity_btn_container">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                      >
                        −
                      </button>
                      <p>{quantity}</p>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => setQuantity((value) => value + 1)}
                      >
                        +
                      </button>
                    </div>
                    <button type="button" className="add_to_cart_btn" onClick={addToCart}>
                      Add to cart
                    </button>
                    <button
                      type="button"
                      className={`ab-wishlist-btn ab-pd-wishlist-btn${wished ? ' is-active' : ''}`}
                      aria-label="Add to wishlist"
                      onClick={handleWishlist}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                    </button>
                  </div>

                  <button type="button" className="checkout_btn lines-pdp-buy-now" onClick={buyNow}>
                    Buy now
                  </button>

                  <div className="ab-safe-checkout">
                    <p className="ab-safe-checkout-title">Guarantee Safe Checkout:</p>
                    <img
                      className="ab-safe-checkout-img"
                      src={linesAsset('pdp-payment-methods.png')}
                      alt="Guarantee Safe Checkout:"
                      width={676}
                      height={44}
                      loading="lazy"
                    />
                  </div>

                  <div className="lq-desc-accordion">
                    <DescAccordion
                      title="Description"
                      open={openSection === 'Description'}
                      onToggle={() =>
                        setOpenSection((current) =>
                          current === 'Description' ? '' : 'Description',
                        )
                      }
                    >
                      <div className="product_description">
                        <div
                          className="ql-editor"
                          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                        />
                      </div>
                    </DescAccordion>

                    {LINES_PDP_POLICIES.map((policy) => (
                      <DescAccordion
                        key={policy.title}
                        title={policy.title}
                        open={openSection === policy.title}
                        onToggle={() =>
                          setOpenSection((current) =>
                            current === policy.title ? '' : policy.title,
                          )
                        }
                      >
                        <div dangerouslySetInnerHTML={{ __html: policy.html }} />
                      </DescAccordion>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lines-pdp-reviews-wrap">
            <section className="ab-reviews">
              <div className="ab-reviews-header">
                <h2 className="ab-reviews-title">Join our happy customers</h2>
                <div className="ab-reviews-header-body">
                  <div className="ab-reviews-summary">
                    <div className="ab-reviews-score">
                      <div className="ab-reviews-avg-stars">
                        {[0, 1, 2, 3, 4].map((star) => (
                          <Star key={star} filled={false} size={16} />
                        ))}
                      </div>
                      <span className="ab-reviews-score-text">
                        0.0 <span>out of 5</span>
                      </span>
                    </div>
                    <p className="ab-reviews-based">
                      <span>Based on 0 reviews</span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <circle cx="12" cy="12" r="12" fill="#2f8f63" />
                        <path d="m7 12 3 3 7-7" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </p>
                  </div>

                  <div className="ab-reviews-breakdown">
                    {[5, 4, 3, 2, 1].map((rating) => (
                      <div key={rating} className="ab-reviews-bar-row">
                        <div className="ab-reviews-bar-stars" aria-hidden="true">
                          {Array.from({ length: rating }).map((_, star) => (
                            <Star key={star} filled size={12} />
                          ))}
                        </div>
                        <div className="ab-reviews-bar-track">
                          <span className="ab-reviews-bar-fill" style={{ width: '0%' }} />
                        </div>
                        <span className="ab-reviews-bar-count">0</span>
                      </div>
                    ))}
                  </div>

                  <button type="button" className="ab-reviews-write-btn">
                    Share Your Review
                  </button>
                </div>
              </div>
              <div className="ab-reviews-list" />
              <p className="ab-reviews-empty">No Reviews</p>
            </section>
          </div>

          {similarCards.length > 0 ? (
            <div className="lines-pdp-similar-wrap">
              <div className="lines-pdp-similar">
                <ProductList
                  title="Similar Products"
                  cards={similarCards}
                  viewAllHref={previewHref('/shop')}
                  formatPrice={formatPrice}
                  isWishlisted={isWishlisted}
                  onAddToCart={handleCardAddToCart}
                  onWishlist={handleCardWishlist}
                />
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <div className={`ab-fixed-buy${showFixed ? ' show-btn' : ''}`}>
        <div className="ab-fixed-buy-preview">
          <img src={activeImage} alt={name} className="ab-fixed-buy-thumb" />
          <div className="ab-fixed-buy-info">
            <span className="ab-fixed-buy-name">{name}</span>
            <div className="ab-fixed-buy-price-row">
              <span className="ab-fixed-buy-price ab-fixed-buy-price-sale">{formatPrice(price)}</span>
              {comparePrice ? (
                <span className="ab-fixed-buy-price-old">{formatPrice(comparePrice)}</span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="ab-fixed-buy-actions">
          <div className="ab-fixed-buy-qty">
            <button
              type="button"
              className="ab-fixed-buy-qty-btn"
              aria-label="Decrease quantity"
              onClick={() => setQuantity((value) => Math.max(1, value - 1))}
            >
              −
            </button>
            <span className="ab-fixed-buy-qty-value">{quantity}</span>
            <button
              type="button"
              className="ab-fixed-buy-qty-btn"
              aria-label="Increase quantity"
              onClick={() => setQuantity((value) => value + 1)}
            >
              +
            </button>
          </div>
          <button type="button" className="ab-fixed-buy-btn" onClick={buyNow}>
            Buy now
          </button>
        </div>
      </div>
    </div>
  );
};

export default LinesProductPage;
