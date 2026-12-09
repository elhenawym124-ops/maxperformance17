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
import { ProductRail } from './LinesBeautyHome';
import { BEAUTY_IMAGE_FALLBACK, toBeautyDemoCard, toBeautyLiveCard, type BeautyCard } from './linesBeautyCards';
import {
  BEAUTY_DEMO_PRODUCTS,
  BEAUTY_PDP_POLICIES,
  beautyAsset,
  type BeautyDemoProduct,
} from './linesBeautyData';
import { resolveProductSwatches } from '../lines/linesCards';
import '../lines/lines.css';
import './linesBeautySections.css';
import './linesBeauty.css';

const DEFAULT_SIZES = ['41', '42', '43'];
const TOTAL_SECONDS = 59 * 60 + 56;

const formatCountdownPart = (value: number) => String(Math.max(0, value)).padStart(2, '0');

const preferredSize = (list: string[]) => (list.includes('43') ? '43' : list[0] || '41');

const Star: React.FC<{ filled: boolean; size?: number; color?: string }> = ({
  filled,
  size = 14,
  color = '#f5a623',
}) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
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

const demoProductBySlug = (slug: string | undefined): BeautyDemoProduct | undefined =>
  BEAUTY_DEMO_PRODUCTS.find((item) => item.slug === slug || item.id === slug);

const LinesBeautyProductPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const isPreview = resolvePreviewSource(location.search) === 'marketplace';
  const demoProduct = isPreview ? demoProductBySlug(id) : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 8 }, null, { enabled: !isPreview });

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const name = demoProduct?.name || product?.name || 'منتج تجميل';
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct ? demoProduct.comparePrice : Number(product?.comparePrice) || undefined;
  const description =
    demoProduct?.description ||
    product?.description ||
    'سواء كانت منتجات عضوية أو طبيعية أو مناسبة للبشرة الحساسة، فكل سيروم أو مرطب أو علاج فعّال سريريًا لروتين جمال نظيف.';

  const gallery = useMemo(() => {
    if (demoProduct?.gallery?.length) return demoProduct.gallery;
    if (product?.images?.length) return product.images;
    if (product) return [getPrimaryProductImage(product) || BEAUTY_IMAGE_FALLBACK];
    return [BEAUTY_IMAGE_FALLBACK];
  }, [demoProduct?.gallery, product]);

  const sizes = useMemo(() => {
    if (demoProduct?.sizes?.length) return demoProduct.sizes;
    if (product) {
      const liveSizes = resolveProductSwatches(product);
      if (liveSizes.length > 0) return liveSizes;
    }
    return DEFAULT_SIZES;
  }, [demoProduct?.sizes, product]);

  const colors = demoProduct?.colors || [
    { name: 'أسود', value: '#000000' },
    { name: 'أبيض', value: '#FFFFFF' },
    { name: 'بني', value: '#8B4513' },
  ];

  const styles = demoProduct?.styles || [
    { name: 'ستايل 1', image: gallery[0] || BEAUTY_IMAGE_FALLBACK },
    { name: 'ستايل 2', image: gallery[1] || gallery[0] || BEAUTY_IMAGE_FALLBACK },
    { name: 'ستايل 3', image: gallery[2] || gallery[0] || BEAUTY_IMAGE_FALLBACK },
  ];

  const stock =
    demoProduct?.stock ??
    (Number((product as Record<string, unknown> | undefined)?.['inventory']) || 30);
  const watchers = demoProduct?.watchers ?? 46;
  const discountPercent =
    comparePrice && comparePrice > price ? Math.round(100 - (price / comparePrice) * 100) : 0;
  const badge = demoProduct?.badge || (discountPercent ? `-${discountPercent}%` : '');

  const [selectedSize, setSelectedSize] = useState(preferredSize(sizes));
  const [selectedColor, setSelectedColor] = useState(colors[1]?.name || colors[0]?.name || '');
  const [selectedStyle, setSelectedStyle] = useState(styles[2]?.name || styles[0]?.name || '');
  const [quantity, setQuantity] = useState(1);
  const [countdown, setCountdown] = useState(TOTAL_SECONDS);
  const [openSection, setOpenSection] = useState('الوصف');
  const [showFixed, setShowFixed] = useState(false);
  const [activeImage, setActiveImage] = useState(gallery[0] || BEAUTY_IMAGE_FALLBACK);
  const buyBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sizes.includes(selectedSize)) setSelectedSize(preferredSize(sizes));
  }, [selectedSize, sizes]);

  useEffect(() => {
    if (!colors.some((color) => color.name === selectedColor)) {
      setSelectedColor(colors[0]?.name || '');
    }
  }, [colors, selectedColor]);

  useEffect(() => {
    if (!styles.some((style) => style.name === selectedStyle)) {
      setSelectedStyle(styles[0]?.name || '');
    }
  }, [styles, selectedStyle]);

  useEffect(() => {
    setActiveImage(gallery[0] || BEAUTY_IMAGE_FALLBACK);
  }, [gallery]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((current) => (current > 0 ? current - 1 : TOTAL_SECONDS));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const brand = isPreview
      ? 'RITUAL COD'
      : settings?.storefront?.settings?.storeName ||
        settings?.company?.name ||
        'RITUAL COD';
    document.title = `${name} | ${brand}`;
  }, [isPreview, name, settings?.company?.name, settings?.storefront?.settings?.storeName]);

  useEffect(() => {
    const element = buyBoxRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setShowFixed(!entry?.isIntersecting), {
      threshold: 0.15,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const isWishlisted = (productId: string) => wishlistItems.some((item) => item.productId === productId);
  const productKey = demoProduct?.id || product?.id || id || 'beauty-product';
  const wished = isWishlisted(productKey);

  const formatPrice = (value: number) =>
    isPreview ? `${Math.round(value).toLocaleString('en-US')} EGP` : formatStorefrontCurrency(value, currency);

  const buildCartItem = () => ({
    productId: productKey,
    name,
    price,
    comparePrice,
    imageUrl: activeImage,
    quantity,
    attributes: {
      Size: selectedSize,
      Color: selectedColor,
      Style: selectedStyle,
    },
  });

  const addToCart = () => {
    addItem(buildCartItem(), { openCart: true });
  };

  const buyNow = () => {
    addItem(buildCartItem(), { openCart: false });
    navigate(buildStorefrontPath(location.pathname, '/checkout', location.search));
  };

  const days = Math.floor(countdown / 86400);
  const hours = Math.floor((countdown % 86400) / 3600);
  const minutes = Math.floor((countdown % 3600) / 60);
  const seconds = countdown % 60;

  const similarCards = useMemo<BeautyCard[]>(() => {
    if (isPreview) {
      return BEAUTY_DEMO_PRODUCTS.filter(
        (item) => item.slug !== demoProduct?.slug && item.id !== productKey,
      )
        .slice(0, 4)
        .map((item) => toBeautyDemoCard(item, previewHref));
    }

    return liveProducts
      .filter((item) => item.id !== product?.id && item.slug !== id)
      .slice(0, 4)
      .map((item) => toBeautyLiveCard(item, previewHref, 'cream'));
  }, [demoProduct?.slug, id, isPreview, liveProducts, previewHref, product?.id, productKey]);

  const handleCardAddToCart = (event: React.MouseEvent, card: BeautyCard) => {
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

  const handleCardWishlist = (event: React.MouseEvent, card: BeautyCard) => {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist(card.id);
  };

  if (!demoProduct && !product && isLoading) {
    return (
      <div className="lines-theme lines-beauty lines-pdp-page" dir="rtl" lang="ar">
        <main className="lines-main lb-main">
          <div className="content_container lb-content">
            <div className="lines-pdp-shell" style={{ minHeight: '60vh', paddingTop: 40 }}>
              <div className="ab-pd-name">جاري تحميل المنتج…</div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!demoProduct && !product) {
    return (
      <div className="lines-theme lines-beauty lines-pdp-page" dir="rtl" lang="ar">
        <main className="lines-main lb-main">
          <div className="content_container lb-content">
            <div className="lines-pdp-shell" style={{ minHeight: '50vh', paddingTop: 60 }}>
              <div className="ab-pd-name">المنتج غير موجود</div>
              <Link className="ab-plist-viewall-btn" to={previewHref('/shop')}>
                العودة للمتجر
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="lines-theme lines-beauty lines-pdp-page" dir="rtl" lang="ar">
      <main className="lines-main lb-main">
        <div className="content_container lb-content lb-pdp-content">
          <div className="lines-pdp-shell">
            <nav className="ab-breadcrumbs" aria-label="مسار التنقل">
              <ol className="ab-breadcrumbs-list">
                <li className="ab-breadcrumbs-item">
                  <Link to={previewHref('/')}>الرئيسية</Link>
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
                            onClick={() => setActiveImage(image)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p_details_container">
                <div className="lines-pdp-details">
                  <div className="ab-pd">
                    <div className="ab-pd-title-block">
                      {badge ? (
                        <div className="ab-pd-badge-row">
                          <span className="ab-pd-sale-badge">{badge}</span>
                        </div>
                      ) : null}
                      <h1 className="ab-pd-name">{name}</h1>
                    </div>

                    <div className="ab-pd-price-row">
                      <span className="ab-pd-price ab-pd-price-sale">{formatPrice(price)}</span>
                      {comparePrice ? (
                        <span className="ab-pd-price-old">{formatPrice(comparePrice)}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="lines-pdp-size">
                    <h2 className="variation_name">المقاس: {selectedSize}</h2>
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

                  <div className="lb-pdp-colors">
                    <h2 className="variation_name">اللون: {selectedColor}</h2>
                    <div className="lb-color-row">
                      {colors.map((color) => (
                        <button
                          key={color.name}
                          type="button"
                          className={`lb-color-dot${selectedColor === color.name ? ' is-active' : ''}`}
                          style={{ '--dot': color.value } as React.CSSProperties}
                          aria-label={color.name}
                          aria-pressed={selectedColor === color.name}
                          onClick={() => setSelectedColor(color.name)}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="lb-pdp-styles">
                    <h2 className="variation_name">الستايل: {selectedStyle}</h2>
                    <div className="lb-style-row">
                      {styles.map((style) => (
                        <button
                          key={style.name}
                          type="button"
                          className={`lb-style-thumb${selectedStyle === style.name ? ' is-active' : ''}`}
                          aria-label={style.name}
                          aria-pressed={selectedStyle === style.name}
                          onClick={() => {
                            setSelectedStyle(style.name);
                            setActiveImage(style.image);
                          }}
                        >
                          <img src={style.image} alt={style.name} loading="lazy" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ab-fake-counter">
                    <div className="ab-fc-header">
                      <span className="ab-fc-icon" aria-hidden="true">🔥</span>
                      <span className="ab-fc-title">الوقت المتبقي للخصم</span>
                    </div>
                    <div className="ab-fc-digits" dir="ltr">
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(days)}</span>
                        <span className="ab-fc-label">يوم</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(hours)}</span>
                        <span className="ab-fc-label">ساعة</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(minutes)}</span>
                        <span className="ab-fc-label">دقيقة</span>
                      </div>
                      <span className="ab-fc-sep">:</span>
                      <div className="ab-fc-unit">
                        <span className="ab-fc-num">{formatCountdownPart(seconds)}</span>
                        <span className="ab-fc-label">ثانية</span>
                      </div>
                    </div>
                  </div>

                  <div className="ab-fake-stock">
                    <p className="ab-fs-text">متبقي {stock} قطعة فقط</p>
                    <div className="ab-fs-bar">
                      <div className="ab-fs-fill" style={{ '--ab-fs-fill-target': '78%' } as React.CSSProperties} />
                    </div>
                  </div>

                  <div className="ab-fake-visitor">
                    <span className="ab-fv-icon">
                      <span className="ab-fv-eye" aria-hidden="true" />
                    </span>
                    <p className="ab-fv-text">
                      <span className="ab-fv-count">{watchers}</span> يتصفحون المنتج الآن
                    </p>
                  </div>

                  <div ref={buyBoxRef} className="lines-pdp-buy-row">
                    <div className="quantity_btn_container">
                      <button type="button" aria-label="تقليل الكمية" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
                        −
                      </button>
                      <p>{quantity}</p>
                      <button type="button" aria-label="زيادة الكمية" onClick={() => setQuantity((value) => value + 1)}>
                        +
                      </button>
                    </div>
                    <button type="button" className="add_to_cart_btn" onClick={addToCart}>
                      أضيفي للسلة
                    </button>
                    <button
                      type="button"
                      className={`ab-wishlist-btn ab-pd-wishlist-btn${wished ? ' is-active' : ''}`}
                      aria-label="أضيفي للمفضلة"
                      onClick={() => toggleWishlist(productKey)}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                    </button>
                  </div>

                  <button type="button" className="checkout_btn lines-pdp-buy-now" onClick={buyNow}>
                    اطلبي الآن
                  </button>

                  <div className="ab-safe-checkout">
                    <p className="ab-safe-checkout-title">دفع آمن ومضمون:</p>
                    <img
                      className="ab-safe-checkout-img"
                      src={beautyAsset('pdp-payment-methods.png')}
                      alt="طرق الدفع الآمنة"
                      width={676}
                      height={44}
                      loading="lazy"
                    />
                  </div>

                  <div className="lq-desc-accordion">
                    <DescAccordion
                      title="الوصف"
                      open={openSection === 'الوصف'}
                      onToggle={() => setOpenSection((current) => (current === 'الوصف' ? '' : 'الوصف'))}
                    >
                      <div className="product_description">
                        <div className="ql-editor">
                          <p>{description}</p>
                        </div>
                      </div>
                    </DescAccordion>

                    {BEAUTY_PDP_POLICIES.map((policy) => (
                      <DescAccordion
                        key={policy.title}
                        title={policy.title}
                        open={openSection === policy.title}
                        onToggle={() =>
                          setOpenSection((current) => (current === policy.title ? '' : policy.title))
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
                <h2 className="ab-reviews-title">انضمي لعملائنا السعداء</h2>
                <div className="ab-reviews-header-body">
                  <div className="ab-reviews-summary">
                    <div className="ab-reviews-score">
                      <div className="ab-reviews-avg-stars">
                        {[0, 1, 2, 3, 4].map((star) => (
                          <Star key={star} filled={false} size={16} />
                        ))}
                      </div>
                      <span className="ab-reviews-score-text">
                        0.0 <span>من 5</span>
                      </span>
                    </div>
                    <p className="ab-reviews-based">
                      <span>بناءً على 0 تقييم</span>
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
                    شاركي تقييمك
                  </button>
                </div>
              </div>
              <div className="ab-reviews-list" />
              <p className="ab-reviews-empty">لا توجد تقييمات</p>
            </section>
          </div>

          {similarCards.length > 0 ? (
            <div className="lines-pdp-similar-wrap">
              <div className="lines-pdp-similar">
                <ProductRail
                  title="منتجات مشابهة"
                  cards={similarCards}
                  viewAllHref={previewHref('/shop')}
                  formatPrice={formatPrice}
                  isWishlisted={isWishlisted}
                  onWishlist={handleCardWishlist}
                  onAddToCart={handleCardAddToCart}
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
              {comparePrice ? <span className="ab-fixed-buy-price-old">{formatPrice(comparePrice)}</span> : null}
            </div>
          </div>
        </div>
        <div className="ab-fixed-buy-actions">
          <div className="ab-fixed-buy-qty">
            <button type="button" className="ab-fixed-buy-qty-btn" aria-label="تقليل الكمية" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
              −
            </button>
            <span className="ab-fixed-buy-qty-value">{quantity}</span>
            <button type="button" className="ab-fixed-buy-qty-btn" aria-label="زيادة الكمية" onClick={() => setQuantity((value) => value + 1)}>
              +
            </button>
          </div>
          <button type="button" className="ab-fixed-buy-btn" onClick={buyNow}>
            اطلبي الآن
          </button>
        </div>
      </div>
    </div>
  );
};

export default LinesBeautyProductPage;
