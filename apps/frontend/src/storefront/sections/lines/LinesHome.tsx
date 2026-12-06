import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useProducts, type Product } from '../../hooks/useProducts';
import { useCategories } from '../../hooks/useCategories';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  LINES_DEMO_CATEGORIES,
  LINES_DEMO_HERO_ROWS,
  LINES_DEMO_PRODUCTS,
  LINES_DEMO_REVIEWS,
  LINES_FEATURES,
  LINES_MARQUEE_ITEMS,
  LINES_STORY,
  linesAsset,
  type LinesDemoProduct,
} from './linesData';
import './lines.css';

interface LinesCard {
  id: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  badge?: string;
  discountPercent?: number;
  swatches: string[];
  href: string;
  product?: Product;
}

const IMAGE_FALLBACK = linesAsset('1790172422424470891.webp');
const HERO_ROW_ONE = LINES_DEMO_HERO_ROWS[0] ?? [];
const HERO_ROW_TWO = LINES_DEMO_HERO_ROWS[1] ?? LINES_DEMO_HERO_ROWS[0] ?? [];

const resolveProductSwatches = (product: Product): string[] => {
  const variants = product.variants || product.productVariants || [];
  const sizes = new Set<string>();

  variants.forEach((variant) => {
    const attributes = variant.attributes && typeof variant.attributes === 'object'
      ? Object.entries(variant.attributes)
      : [];
    attributes.forEach(([key, value]) => {
      if (/size|مقاس/i.test(key) && value) {
        sizes.add(String(value));
      }
    });

    const rawValues = variant.attributeValues;
    if (rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues)) {
      Object.entries(rawValues).forEach(([key, value]) => {
        if (/size|مقاس/i.test(key) && value) {
          sizes.add(String(value));
        }
      });
    }

    if (sizes.size === 0 && variant.name && /^(s|m|l|xl|xxl|xs)\b/i.test(variant.name.trim())) {
      sizes.add(variant.name.trim());
    }
  });

  return Array.from(sizes).slice(0, 4);
};

const toDemoCard = (product: LinesDemoProduct, isPreview: boolean, previewHref: (route: string) => string): LinesCard => ({
  id: product.id,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  badge: product.badge,
  discountPercent: product.discountPercent,
  swatches: product.swatches || [],
  href: isPreview ? previewHref('/shop') : previewHref(`/product/${product.slug}`),
});

const toLiveCard = (product: Product, previewHref: (route: string) => string): LinesCard => {
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || undefined;
  const discountPercent =
    comparePrice && comparePrice > price
      ? Math.round(100 - (price / comparePrice) * 100)
      : undefined;
  const image = getPrimaryProductImage(product) || IMAGE_FALLBACK;

  return {
    id: product.id,
    name: product.name,
    price,
    comparePrice,
    image,
    hoverImage: image,
    badge: discountPercent ? `-${discountPercent}%` : undefined,
    discountPercent,
    swatches: resolveProductSwatches(product),
    href: previewHref(`/product/${product.slug}`),
    product,
  };
};

const LinesHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const { products: liveProducts } = useProducts(
    { limit: 12 },
    null,
    { enabled: !isPreview },
  );
  const { categories: liveCategories } = useCategories(null, { enabled: !isPreview });

  const formatPrice = React.useCallback(
    (value: number) =>
      isPreview
        ? `${Math.round(value).toLocaleString('en-US')} EGP`
        : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const cards = useMemo<LinesCard[]>(() => {
    if (isPreview) {
      return LINES_DEMO_PRODUCTS.map((product) => toDemoCard(product, true, previewHref));
    }

    return liveProducts.map((product) => toLiveCard(product, previewHref));
  }, [isPreview, liveProducts, previewHref]);

  const bestSelling = cards.slice(0, 8);
  const limitedStock = cards.slice(7, 8).length ? cards.slice(7, 8) : cards.slice(0, 1);
  const popularPicks = cards.slice(0, 8);

  const categories = useMemo(() => {
    if (isPreview) {
      return LINES_DEMO_CATEGORIES.map((category) => ({
        id: category.id,
        label: category.label,
        image: category.image,
        href: previewHref('/shop'),
      }));
    }

    return liveCategories.slice(0, 6).map((category, index) => ({
      id: category.id,
      label: category.nameEn || category.name,
      image:
        category.image ||
        LINES_DEMO_CATEGORIES[index % LINES_DEMO_CATEGORIES.length]?.image ||
        IMAGE_FALLBACK,
      href: previewHref(`/shop?category=${encodeURIComponent(category.slug)}`),
    }));
  }, [isPreview, liveCategories, previewHref]);

  const isWishlisted = (cardId: string) =>
    wishlistItems.some((item) => item.productId === cardId);

  const handleAddToCart = (event: React.MouseEvent, card: LinesCard) => {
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

  const handleWishlist = (event: React.MouseEvent, card: LinesCard) => {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist(card.id);
  };

  const reviews = isPreview
    ? LINES_DEMO_REVIEWS
    : LINES_DEMO_REVIEWS.map((review, index) => {
        const liveProduct = liveProducts[index];
        if (!liveProduct) {
          return review;
        }

        return {
          ...review,
          product: {
            name: liveProduct.name,
            price: Number(liveProduct.price) || review.product.price,
            comparePrice: Number(liveProduct.comparePrice) || undefined,
            image: getPrimaryProductImage(liveProduct) || review.product.image,
          },
        };
      });

  return (
    <div className="lines-theme storefront-lines-home" dir="ltr" lang="en">
      <main className="lines-main">
        <div className="lines-container">
          <DoubleBanner cards={HERO_ROW_ONE} />
        </div>

        <div className="lines-marquee-bleed">
          <MarqueeStrip items={LINES_MARQUEE_ITEMS} />
        </div>

        <div className="lines-container">
          <CategoryCircles categories={categories} />
        </div>
        <div className="lines-container">
          <ProductList
            title="Best Selling"
            cards={bestSelling}
            viewAllHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onAddToCart={handleAddToCart}
            onWishlist={handleWishlist}
          />
        </div>

        <div className="lines-container">
          <DoubleBanner cards={HERO_ROW_TWO} />
        </div>

        <div className="lines-container">
          <ProductList
            title="🔥 Limited Stock"
            cards={limitedStock}
            viewAllHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onAddToCart={handleAddToCart}
            onWishlist={handleWishlist}
          />
        </div>

        <div className="lines-container">
          <StoryBanner />
        </div>

        <div className="lines-container">
          <ProductList
            title="Popular Picks"
            cards={popularPicks}
            viewAllHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onAddToCart={handleAddToCart}
            onWishlist={handleWishlist}
          />
        </div>

        <div className="lines-container">
          <CustomerSay reviews={reviews} formatPrice={formatPrice} />
        </div>

        <div className="lines-container">
          <IconFeatures />
        </div>
      </main>
    </div>
  );
};

const DoubleBanner: React.FC<{ cards: (typeof LINES_DEMO_HERO_ROWS)[number] }> = ({ cards }) => (
  <section
    className="eo-home-section custom-double-banner ab-anim-init ab-anim-visible"
    data-section-anim="fade-up"
    style={
      {
        '--promo-h-dt': '40svh',
        '--promo-h-mb': '45svh',
      } as React.CSSProperties
    }
  >
    {cards.map((card) => (
      <div
        key={`${card.image}-${card.title}`}
        className="custom-double-banner-inner"
        style={
          {
            '--promo-bg-image-dt': `url('${card.image}')`,
            '--promo-bg-image-mb': `url('${card.image}')`,
            '--promo-h-color': '#FFFFFF',
            '--promo-h-size': '40px',
            '--promo-d-color': '#FFFFFF',
            '--promo-d-size': '12px',
            '--promo-btn-bg': '#FFFFFF',
            '--promo-btn-color': '#111',
            '--promo-btn-hover': '#435135',
            '--promo-pos-x-mb': '30%',
            '--promo-pos-y-mb': '65%',
            '--promo-pos-x-dt': '30%',
            '--promo-pos-y-dt': '75%',
          } as React.CSSProperties
        }
      >
        <div className="custom-double-banner-content custom-double-banner-content--text-left">
          <h3 className="ab-anim-el">{card.eyebrow}</h3>
          <h2 className="ab-anim-el">{card.title}</h2>
          <Link className="custom-double-banner-btn ab-anim-el" to={card.href}>
            {card.cta}
          </Link>
        </div>
      </div>
    ))}
  </section>
);

const MarqueeStrip: React.FC<{ items: string[] }> = ({ items }) => {
  const repeated = Array.from({ length: 4 }).flatMap(() => items);

  return (
    <section
      className="ab-marquee-section"
      style={
        {
          '--mq-bg': '#fff',
          '--mq-color': '#111',
          '--mq-font-size-dt': '15px',
          '--mq-font-size-mb': '15px',
          '--mq-lh-dt': '68px',
          '--mq-lh-mb': '48px',
          '--mq-weight': '600',
          '--mq-letter-spacing': '2px',
          '--mq-speed-dt': '70s',
          '--mq-speed-mb': '70s',
          '--mq-tilt': '0deg',
        } as React.CSSProperties
      }
    >
      <div className="ab-marquee-clip">
        <div className="ab-marquee-band">
          <div className="ab-marquee-wrapper">
            <div className="ab-marquee-track">
              {[0, 1].map((copy) => (
                <div
                  key={copy}
                  className="ab-marquee-content"
                  aria-hidden={copy === 1 ? true : undefined}
                >
                  {repeated.map((item, index) => (
                    <span key={`${copy}-${index}-${item}`} className="ab-marquee-item">
                      {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

const CategoryCircles: React.FC<{
  categories: Array<{ id: string; label: string; image: string; href: string }>;
}> = ({ categories }) => {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const pageCount = Math.max(1, categories.length - 2);

  const scrollToPage = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="ab-categories">
      <div className="ab-categories-header">
        <h2 className="ab-categories-title" />
      </div>
      <div className="ab-cat-slider-wrap">
        <div
          ref={trackRef}
          className="ab-categories-track ab-cat-slider ab-cat-track--center"
          style={{ '--cat-cols': 5 } as React.CSSProperties}
        >
          {categories.map((category, index) => (
            <Link
              key={category.id}
              to={category.href}
              className="ab-cat-card ab-reveal ab-observed ab-visible"
              style={{ animationDelay: `${0.04 * (index + 1)}s` }}
            >
              <div className="ab-cat-media">
                <img src={category.image} alt={category.label} loading="lazy" />
              </div>
              <div className="ab-cat-content">
                <span className="ab-cat-label">{category.label}</span>
              </div>
            </Link>
          ))}
        </div>
        <div className="ab-cat-dots">
          {Array.from({ length: pageCount }).map((_, index) => (
            <button
              key={`cat-dot-${index}`}
              type="button"
              className={`ab-cat-dot${index === 0 ? ' is-active' : ''}`}
              aria-label={`Categories page ${index + 1}`}
              onClick={() => scrollToPage(index)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

const ProductList: React.FC<{
  title: string;
  cards: LinesCard[];
  viewAllHref: string;
  formatPrice: (value: number) => string;
  isWishlisted: (id: string) => boolean;
  onAddToCart: (event: React.MouseEvent, card: LinesCard) => void;
  onWishlist: (event: React.MouseEvent, card: LinesCard) => void;
}> = ({ title, cards, viewAllHref, formatPrice, isWishlisted, onAddToCart, onWishlist }) => {
  if (cards.length === 0) {
    return null;
  }

  return (
    <section className="ab-plist">
      <div className="ab-plist-header">
        <h2 className="ab-plist-title ab-reveal ab-observed ab-visible">{title}</h2>
        <div className="ab-plist-actions">
          <Link className="ab-plist-viewall-btn ab-reveal ab-observed ab-visible" to={viewAllHref}>
            View All
          </Link>
        </div>
      </div>

      <div className="ab-plist-slider">
        <div className="ab-plist-track">
          {cards.map((card, index) => (
            <Link
              key={card.id}
              to={card.href}
              className="ab-plist-card ab-reveal ab-observed ab-visible"
              style={{ animationDelay: `${0.04 * (index + 1)}s` }}
            >
              <div className="ab-plist-media">
                {card.badge ? (
                  <div className="ab-plist-badge-stack">
                    <span className="ab-plist-badge ab-sale-badge">{card.badge}</span>
                  </div>
                ) : null}

                <img
                  className="ab-plist-img-primary"
                  src={card.image}
                  alt={card.name}
                  loading={index < 4 ? 'eager' : 'lazy'}
                />
                {card.hoverImage && card.hoverImage !== card.image ? (
                  <img
                    className="ab-plist-img-hover"
                    src={card.hoverImage}
                    alt={card.name}
                    loading="lazy"
                  />
                ) : null}

                <div className="ab-card-actions">
                  <button
                    type="button"
                    className={`ab-wishlist-btn${isWishlisted(card.id) ? ' is-active' : ''}`}
                    aria-label="Add to wishlist"
                    onClick={(event) => onWishlist(event, card)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="ab-plist-add-btn ab-plist-add-btn--icon"
                    aria-label="Add to Cart"
                    onClick={(event) => onAddToCart(event, card)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                      <path d="M3 6h18" />
                      <path d="M16 10a4 4 0 0 1-8 0" />
                    </svg>
                  </button>
                </div>

                {card.discountPercent ? (
                  <div className="ab-plist-sale-marquee" dir="ltr" aria-hidden="true">
                    <div className="ab-plist-sale-marquee__track">
                      {[0, 1].map((copy) => (
                        <div
                          key={copy}
                          className="ab-plist-sale-marquee__content"
                          aria-hidden={copy === 1 ? true : undefined}
                        >
                          {Array.from({ length: 8 }).map((_, itemIndex) => (
                            <span
                              key={`${copy}-${itemIndex}`}
                              className="ab-plist-sale-marquee__item"
                            >
                              HOT SALE {card.discountPercent}% OFF
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="ab-plist-info">
                <p className="ab-plist-name">{card.name}</p>
                <div className="ab-plist-price-row">
                  {card.comparePrice ? (
                    <span className="ab-price-old">{formatPrice(card.comparePrice)}</span>
                  ) : null}
                  <span className={`ab-plist-price${card.comparePrice ? ' ab-price-sale' : ''}`}>
                    {formatPrice(card.price)}
                  </span>
                </div>

                {card.swatches.length > 0 ? (
                  <div className="ab-plist-swatches">
                    {card.swatches.map((swatch) => (
                      <span
                        key={swatch}
                        className="ab-plist-swatch ab-plist-swatch--button"
                        title={swatch}
                      >
                        {swatch}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      </div>
      <div className="ab-plist-dots" hidden />
    </section>
  );
};

const StoryBanner: React.FC = () => (
  <section
    className="eo-home-section custom-static-banner ab-anim-init ab-anim-visible"
    data-section-anim="fade-up"
    style={
      {
        '--promo-h-color': '#FFFFFF',
        '--promo-h-size': '48px',
        '--promo-d-color': '#FFFFFF',
        '--promo-d-size': '12px',
        '--promo-btn-bg': '#FFFFFF',
        '--promo-btn-color': '#111',
        '--promo-h-dt': '80svh',
        '--promo-h-mb': '65svh',
        '--promo-btn-hover': '#435135',
        '--promo-pos-x-mb': '50%',
        '--promo-pos-y-mb': '70%',
        '--promo-pos-x-dt': '50%',
        '--promo-pos-y-dt': '50%',
      } as React.CSSProperties
    }
  >
    <div className="custom-static-banner-inner">
      {(['mb', 'dt'] as const).map((kind) => (
        <div
          key={kind}
          className={`custom-static-banner-media custom-static-banner-media--${kind}`}
          aria-hidden="true"
        >
          <video
            src={LINES_STORY.video}
            poster={linesAsset('story-poster.jpg')}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
          />
        </div>
      ))}

      <div className="custom-static-banner-content custom-static-banner-content--text-center">
        <h3 className="ab-anim-el">{LINES_STORY.eyebrow}</h3>
        <h2 className="ab-anim-el">{LINES_STORY.title}</h2>
        <Link className="custom-static-banner-btn ab-anim-el" to={LINES_STORY.href}>
          {LINES_STORY.cta}
        </Link>
      </div>
    </div>
  </section>
);

const CustomerSay: React.FC<{
  reviews: typeof LINES_DEMO_REVIEWS;
  formatPrice: (value: number) => string;
}> = ({ reviews, formatPrice }) => (
  <section className="eo-home-section gz-reviews-slider">
    <div className="gz-rv__head ab-anim-el">
      <h2 className="gz-rv__heading">Customer Say!</h2>
      <p className="gz-rv__subheading">
        Customers love our products and we always strive to please them all.
      </p>
    </div>

    <div className="gz-rv__wrap">
      <div className="gz-rv__viewport">
        <div className="gz-rv__track">
          {reviews.map((review) => (
            <div key={review.id} className="gz-rv__card">
              <div className="gz-rv__card-img" aria-hidden="true">
                <img src={review.image} alt="" loading="lazy" />
              </div>

              <div className="gz-rv__card-body">
                <div className="gz-rv__card-meta">
                  <div className="gz-rv__stars" aria-label="5 out of 5 stars">
                    {[0, 1, 2, 3, 4].map((star) => (
                      <svg
                        key={star}
                        className="gz-rv__star gz-rv__star--on"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                      </svg>
                    ))}
                  </div>
                  <div className="gz-rv__reviewer">
                    <span className="gz-rv__name">{review.name}</span>
                    <span className="gz-rv__verified">
                      <svg className="gz-rv__check" viewBox="0 0 10 8" fill="none" aria-hidden="true">
                        <path
                          d="M1 4l3 3 5-6"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <em>Verified Buyer</em>
                    </span>
                  </div>
                </div>

                <p className="gz-rv__text">{review.text}</p>

                <div className="gz-rv__product-mount">
                  <div className="gz-rv__product">
                    <div className="gz-rv__product-thumb">
                      <img
                        src={review.product.image}
                        alt={review.product.name}
                        loading="lazy"
                        width={60}
                        height={60}
                      />
                    </div>
                    <div className="gz-rv__product-info">
                      <span className="gz-rv__product-name">{review.product.name}</span>
                      <span className="gz-rv__product-price">
                        {review.product.comparePrice ? (
                          <del>{formatPrice(review.product.comparePrice)}</del>
                        ) : null}{' '}
                        {formatPrice(review.product.price)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);

const IconFeatures: React.FC = () => (
  <section
    className="eo-home-section gz-icon-features ab-anim-init ab-anim-visible"
    data-section-anim="fade-up"
    style={
      {
        '--gz-if-bg': '#ffffff',
        '--gz-if-border': 'rgba(0,0,0,0.07)',
        '--gz-if-icon-bg': 'transparent',
        '--gz-if-icon-size': '47px',
        '--gz-if-icon-radius': '15px',
        '--gz-if-title-color': '#111111',
        '--gz-if-title-size': '16px',
        '--gz-if-desc-color': '#616161',
        '--gz-if-desc-size': '15px',
        '--gz-if-cols': '3',
      } as React.CSSProperties
    }
  >
    <div className="gz-if__slider-wrap">
      <div className="gz-if__inner">
        {LINES_FEATURES.map((feature) => (
          <div key={feature.title} className="gz-if__item ab-anim-el">
            <div className="gz-if__icon-wrap" aria-hidden="true">
              <img
                src={feature.icon}
                alt=""
                className="gz-if__icon-img"
                width={28}
                height={28}
                loading="lazy"
              />
            </div>
            <div className="gz-if__body">
              <h3 className="gz-if__title">{feature.title}</h3>
              <p className="gz-if__desc">{feature.description}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="ab-cat-dots gz-if__dots" hidden />
    </div>
  </section>
);

export default LinesHome;
