import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useProducts } from '../../hooks/useProducts';
import { useCategories } from '../../hooks/useCategories';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  BEAUTY_BANNERS,
  BEAUTY_BRAND_ICONS,
  BEAUTY_COMPARISON,
  BEAUTY_DEMO_CATEGORIES,
  BEAUTY_DEMO_PRODUCTS,
  BEAUTY_HERO,
  BEAUTY_MARQUEE_ITEMS,
  BEAUTY_NEWSLETTER,
  beautyAsset,
} from './linesBeautyData';
import {
  BEAUTY_IMAGE_FALLBACK,
  toBeautyDemoCard,
  toBeautyLiveCard,
  type BeautyCard,
} from './linesBeautyCards';
import '../lines/lines.css';
import './linesBeautySections.css';
import './linesBeauty.css';

export const BeautyCardLink: React.FC<{
  card: BeautyCard;
  formatPrice: (value: number) => string;
  isWishlisted: boolean;
  onWishlist: (event: React.MouseEvent, card: BeautyCard) => void;
  onAddToCart: (event: React.MouseEvent, card: BeautyCard) => void;
  className?: string;
}> = ({ card, formatPrice, isWishlisted, onWishlist, onAddToCart, className = '' }) => (
  <Link to={card.href} className={`ab-plist-card ${className}`.trim()}>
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
        loading="lazy"
      />
      {card.hoverImage && card.hoverImage !== card.image ? (
        <img className="ab-plist-img-hover" src={card.hoverImage} alt={card.name} loading="lazy" />
      ) : null}

      <div className="ab-card-actions">
        <button
          type="button"
          className={`ab-wishlist-btn${isWishlisted ? ' is-active' : ''}`}
          aria-label="أضيفي للمفضلة"
          onClick={(event) => onWishlist(event, card)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
        <button
          type="button"
          className="ab-plist-add-btn ab-plist-add-btn--icon"
          aria-label="أضيفي للسلة"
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
              <div key={copy} className="ab-plist-sale-marquee__content">
                {Array.from({ length: 8 }).map((_, index) => (
                  <span key={`${copy}-${index}`} className="ab-plist-sale-marquee__item">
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
        <span className={`ab-plist-price${card.comparePrice ? ' ab-price-sale' : ''}`}>
          {formatPrice(card.price)}
        </span>
        {card.comparePrice ? <span className="ab-price-old">{formatPrice(card.comparePrice)}</span> : null}
      </div>
      {card.swatches.length > 0 ? (
        <div className="ab-plist-swatches">
          {card.swatches.map((swatch) => (
            <span key={swatch} className="ab-plist-swatch ab-plist-swatch--image">
              <img src={swatch} alt="" loading="lazy" />
            </span>
          ))}
        </div>
      ) : null}
    </div>
  </Link>
);

export const ProductRail: React.FC<{
  title: string;
  cards: BeautyCard[];
  viewAllHref: string;
  formatPrice: (value: number) => string;
  isWishlisted: (id: string) => boolean;
  onWishlist: (event: React.MouseEvent, card: BeautyCard) => void;
  onAddToCart: (event: React.MouseEvent, card: BeautyCard) => void;
}> = ({ title, cards, viewAllHref, formatPrice, isWishlisted, onWishlist, onAddToCart }) => {
  if (cards.length === 0) return null;

  return (
    <section className="ab-plist lb-plist">
      <div className="ab-plist-header">
        <h2 className="ab-plist-title">{title}</h2>
        <div className="ab-plist-actions">
          <Link className="ab-plist-viewall-btn" to={viewAllHref}>
            عرض الكل
          </Link>
        </div>
      </div>
      <div className="ab-plist-slider">
        <div className="ab-plist-track">
          {cards.map((card) => (
            <BeautyCardLink
              key={card.id}
              card={card}
              formatPrice={formatPrice}
              isWishlisted={isWishlisted(card.id)}
              onWishlist={onWishlist}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

const ProductGrid: React.FC<{
  title: string;
  cards: BeautyCard[];
  viewAllHref: string;
  formatPrice: (value: number) => string;
  isWishlisted: (id: string) => boolean;
  onWishlist: (event: React.MouseEvent, card: BeautyCard) => void;
  onAddToCart: (event: React.MouseEvent, card: BeautyCard) => void;
}> = ({ title, cards, viewAllHref, formatPrice, isWishlisted, onWishlist, onAddToCart }) => {
  if (cards.length === 0) return null;

  return (
    <section className="ab-pgrid lb-pgrid">
      <div className="ab-plist-header">
        <h2 className="ab-plist-title">{title}</h2>
        <div className="ab-plist-actions">
          <Link className="ab-plist-viewall-btn" to={viewAllHref}>
            عرض الكل
          </Link>
        </div>
      </div>
      <div className="ab-pgrid-wrap">
        {cards.map((card) => (
          <BeautyCardLink
            key={card.id}
            card={card}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted(card.id)}
            onWishlist={onWishlist}
            onAddToCart={onAddToCart}
          />
        ))}
      </div>
    </section>
  );
};

const CategoryCircles: React.FC<{
  categories: Array<{ id: string; label: string; image: string; href: string }>;
}> = ({ categories }) => (
  <div className="ab-categories lb-categories">
    <div className="lb-cat-grid">
      {categories.map((category) => (
        <Link key={category.id} to={category.href} className="ab-cat-card">
          <div className="ab-cat-media">
            <img src={category.image} alt={category.label} loading="lazy" />
          </div>
          <div className="ab-cat-content">
            <span className="ab-cat-label">{category.label}</span>
          </div>
        </Link>
      ))}
    </div>
  </div>
);

const Marquee: React.FC<{
  items: string[];
  background: string;
  color: string;
  withFlower?: boolean;
}> = ({ items, background, color, withFlower = false }) => {
  const repeated = Array.from({ length: 4 }).flatMap(() => items);

  return (
    <section
      className="ab-marquee-section lb-marquee"
      style={
        {
          '--mq-bg': background,
          '--mq-color': color,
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
                <div key={copy} className="ab-marquee-content" aria-hidden={copy === 1 || undefined}>
                  {repeated.map((item, index) => (
                    <span key={`${copy}-${index}-${item}`} className="ab-marquee-item">
                      {withFlower ? <span className="lb-marquee-flower" aria-hidden="true">✿</span> : null}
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

export const DoubleBanner: React.FC<{ shopHref: string }> = ({ shopHref }) => (
  <section
    className="eo-home-section custom-double-banner lb-double-banner"
    style={{ '--promo-h-dt': '40svh', '--promo-h-mb': '45svh' } as React.CSSProperties}
  >
    {BEAUTY_BANNERS.map((banner) => (
      <div
        key={banner.title}
        className="custom-double-banner-inner"
        style={
          {
            '--promo-bg-image-dt': `url('${banner.image}')`,
            '--promo-bg-image-mb': `url('${banner.image}')`,
            '--promo-h-color': '#000000',
            '--promo-h-size': '40px',
            '--promo-d-color': '#000000',
            '--promo-d-size': '12px',
            '--promo-btn-bg': '#D57D80',
            '--promo-btn-color': '#FFFFFF',
            '--promo-btn-hover': '#C46C70',
            '--promo-pos-x-mb': '25%',
            '--promo-pos-y-mb': '72%',
            '--promo-pos-x-dt': '25%',
            '--promo-pos-y-dt': '75%',
          } as React.CSSProperties
        }
      >
        <div className="custom-double-banner-content custom-double-banner-content--text-left">
          <h3>{banner.eyebrow}</h3>
          <h2>{banner.title}</h2>
          <Link className="custom-double-banner-btn" to={shopHref}>
            {banner.cta}
          </Link>
        </div>
      </div>
    ))}
  </section>
);

const ComparisonSection: React.FC = () => {
  const [position, setPosition] = useState(50);

  return (
    <section
      className="eo-home-section ab-comparison-section ab-comparison--square lb-comparison"
      dir="ltr"
    >
      <div className="ab-comparison-container">
        <div className="ab-comparison-layout">
          <div className="ab-comparison-content">
            <p className="ab-comparison-eyebrow">{BEAUTY_COMPARISON.eyebrow}</p>
            <h2 className="ab-comparison-title">{BEAUTY_COMPARISON.title}</h2>
            <p className="ab-comparison-desc">{BEAUTY_COMPARISON.description}</p>
          </div>
          <div className="ab-comparison-slider-wrap">
            <div className="ab-comparison-slider">
              <div className="ab-comp-image ab-after-image">
                <img src={BEAUTY_COMPARISON.after} alt={BEAUTY_COMPARISON.afterLabel} draggable={false} />
                <span className="ab-comp-image-label ab-comp-image-label--right">{BEAUTY_COMPARISON.afterLabel}</span>
              </div>
              <div
                className="ab-comp-image ab-before-image"
                style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
              >
                <img src={BEAUTY_COMPARISON.before} alt={BEAUTY_COMPARISON.beforeLabel} draggable={false} />
                <span className="ab-comp-image-label ab-comp-image-label--left">{BEAUTY_COMPARISON.beforeLabel}</span>
              </div>
              <div className="ab-comp-handle" style={{ left: `${position}%` }}>
                <div className="ab-comp-handle-circle">
                  <svg width="10" height="12" viewBox="0 0 10 12" fill="none">
                    <rect width="1.5" height="12" rx="1" fill="currentColor" />
                    <rect x="4" width="1.5" height="12" rx="1" fill="currentColor" />
                    <rect x="8" width="1.5" height="12" rx="1" fill="currentColor" />
                  </svg>
                </div>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={position}
                className="ab-comp-range"
                aria-label="مقارنة قبل وبعد"
                onChange={(event) => setPosition(Number(event.target.value))}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

const FeaturedProducts: React.FC<{
  cards: BeautyCard[];
  heroHref: string;
  formatPrice: (value: number) => string;
  isWishlisted: (id: string) => boolean;
  onWishlist: (event: React.MouseEvent, card: BeautyCard) => void;
  onAddToCart: (event: React.MouseEvent, card: BeautyCard) => void;
}> = ({ cards, heroHref, formatPrice, isWishlisted, onWishlist, onAddToCart }) => (
  <section className="ab-featured-products lb-featured">
    <div className="ab-featured-layout">
      <div className="ab-featured-hero-col">
        <Link to={heroHref} className="ab-featured-hero">
          <img src={BEAUTY_DEMO_CATEGORIES[1]?.image || BEAUTY_IMAGE_FALLBACK} alt="ظلال العيون" loading="lazy" />
          <span className="ab-featured-hero-overlay" aria-hidden="true" />
          <div className="ab-featured-hero-content">
            <h2 className="ab-featured-section-title">ظلال العيون</h2>
            <span className="ab-plist-viewall-btn">عرض الكل</span>
          </div>
        </Link>
      </div>
      <div className="ab-featured-grid">
        {cards.map((card) => (
          <Link key={card.id} to={card.href} className="ab-pgrid-card ab-featured-card">
            <div className="ab-pgrid-badge-stack">
              <span className="ab-pgrid-badge ab-sale-badge">{card.badge || '-20%'}</span>
            </div>
            <div className="ab-plist-media">
              <img className="ab-featured-img-primary" src={card.image} alt={card.name} loading="lazy" />
              {card.hoverImage ? (
                <img className="ab-featured-img-hover" src={card.hoverImage} alt={card.name} loading="lazy" />
              ) : null}
              <div className="ab-card-actions">
                <button
                  type="button"
                  className={`ab-wishlist-btn${isWishlisted(card.id) ? ' is-active' : ''}`}
                  aria-label="أضيفي للمفضلة"
                  onClick={(event) => onWishlist(event, card)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="ab-plist-add-btn ab-plist-add-btn--icon"
                  aria-label="أضيفي للسلة"
                  onClick={(event) => onAddToCart(event, card)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                    <path d="M3 6h18" />
                    <path d="M16 10a4 4 0 0 1-8 0" />
                  </svg>
                </button>
              </div>
              <div className="ab-plist-sale-marquee" dir="ltr" aria-hidden="true">
                <div className="ab-plist-sale-marquee__track">
                  {[0, 1].map((copy) => (
                    <div key={copy} className="ab-plist-sale-marquee__content">
                      {Array.from({ length: 8 }).map((_, index) => (
                        <span key={`${copy}-${index}`} className="ab-plist-sale-marquee__item">
                          HOT SALE {card.discountPercent || 20}% OFF
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="ab-featured-info">
              <p className="ab-featured-name">{card.name}</p>
              <div className="ab-featured-price-row">
                <span className="ab-featured-price ab-price-sale">{formatPrice(card.price)}</span>
                {card.comparePrice ? <span className="ab-price-old">{formatPrice(card.comparePrice)}</span> : null}
              </div>
              <div className="ab-featured-bottom-row">
                <div className="ab-plist-swatches">
                  {card.swatches.map((swatch) => (
                    <span key={swatch} className="ab-plist-swatch ab-plist-swatch--image">
                      <img src={swatch} alt="" loading="lazy" />
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  </section>
);

const BrandStrip: React.FC = () => (
  <section className="eo-home-section gz-icon-features lb-brands" style={{ '--gz-if-icon-size': '165px' } as React.CSSProperties}>
    <div className="gz-if__slider-wrap">
      <div className="gz-if__inner">
        {BEAUTY_BRAND_ICONS.map((icon, index) => (
          <div key={icon} className="gz-if__item">
            <div className="gz-if__icon-wrap" aria-hidden="true">
              <img src={icon} alt="" className="gz-if__icon-img" loading="lazy" />
            </div>
            <div className="gz-if__body" />
            <span className="sr-only">Brand {index + 1}</span>
          </div>
        ))}
      </div>
    </div>
  </section>
);

const Newsletter: React.FC = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('أدخلي بريدًا إلكترونيًا صحيحًا');
      setMessage('');
      return;
    }
    setError('');
    setMessage('شكرًا لاشتراكك!');
    setEmail('');
  };

  return (
    <section
      className="eo-home-section newsletter-luxe newsletter-luxe--image lb-newsletter"
      style={
        {
          '--nl-bg-color': '#8f8f8f',
          '--nl-text': '#ffffff',
          '--nl-btn-bg': '#7F2B3B',
          '--nl-btn-text': '#ffffff',
          '--nl-input-border': 'rgba(255,255,255,0.55)',
          '--nl-input-bg': 'rgba(0,0,0,0.18)',
          '--nl-overlay': '0.2',
          '--nl-bg-image': `url('${BEAUTY_NEWSLETTER.image}')`,
          '--nl-bg-image-mb': `url('${BEAUTY_NEWSLETTER.imageMobile}')`,
        } as React.CSSProperties
      }
    >
      <div className="newsletter-luxe__panel">
        <div className="newsletter-luxe__bg" aria-hidden="true" />
        <div className="newsletter-luxe__overlay" aria-hidden="true" />
        <div className="newsletter-luxe__inner">
          <h2 className="newsletter-luxe__title">{BEAUTY_NEWSLETTER.title}</h2>
          <p className="newsletter-luxe__body">{BEAUTY_NEWSLETTER.body}</p>
          <form className="newsletter-luxe__form" noValidate onSubmit={submit}>
            <input
              className="newsletter-luxe__input"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError('');
                setMessage('');
              }}
              aria-label={BEAUTY_NEWSLETTER.placeholder}
              placeholder={BEAUTY_NEWSLETTER.placeholder}
            />
            <button className="newsletter-luxe__submit" type="submit">
              {BEAUTY_NEWSLETTER.button}
            </button>
          </form>
          {error ? <p className="lb-form-note lb-form-note--error">{error}</p> : null}
          {message ? <p className="lb-form-note">{message}</p> : null}
          <p className="newsletter-luxe__fine">{BEAUTY_NEWSLETTER.fine}</p>
        </div>
      </div>
    </section>
  );
};

const LinesBeautyHome: React.FC = () => {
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

  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });
  const { categories: liveCategories } = useCategories(null, { enabled: !isPreview });

  const formatPrice = React.useCallback(
    (value: number) =>
      isPreview
        ? `${Math.round(value).toLocaleString('en-US')} EGP`
        : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const cards = useMemo<BeautyCard[]>(() => {
    if (isPreview) {
      return BEAUTY_DEMO_PRODUCTS.map((item) => toBeautyDemoCard(item, previewHref));
    }

    return liveProducts.map((product, index) =>
      toBeautyLiveCard(
        product,
        previewHref,
        index < 4 ? 'cream' : index < 12 ? 'lip' : 'eye',
      ),
    );
  }, [isPreview, liveProducts, previewHref]);

  const creamCards = (cards.filter((card) => card.group === 'cream').slice(0, 4).length
    ? cards.filter((card) => card.group === 'cream').slice(0, 4)
    : cards.slice(0, 4));
  const lipCards = (cards.filter((card) => card.group === 'lip').slice(0, 8).length
    ? cards.filter((card) => card.group === 'lip').slice(0, 8)
    : cards.slice(0, 8));
  const eyeCards = (cards.filter((card) => card.group === 'eye').slice(0, 4).length
    ? cards.filter((card) => card.group === 'eye').slice(0, 4)
    : cards.slice(0, 4));

  const categories = useMemo(() => {
    if (isPreview) {
      return BEAUTY_DEMO_CATEGORIES.map((category) => ({
        id: category.id,
        label: category.label,
        image: category.image,
        href: previewHref('/shop'),
      }));
    }

    return liveCategories.slice(0, 4).map((category, index) => ({
      id: category.id,
      label: category.name,
      image: category.image || BEAUTY_DEMO_CATEGORIES[index]?.image || BEAUTY_IMAGE_FALLBACK,
      href: previewHref(`/shop?category=${encodeURIComponent(category.slug)}`),
    }));
  }, [isPreview, liveCategories, previewHref]);

  const isWishlisted = (cardId: string) =>
    wishlistItems.some((item) => item.productId === cardId);

  const handleAddToCart = (event: React.MouseEvent, card: BeautyCard) => {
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

  const handleWishlist = (event: React.MouseEvent, card: BeautyCard) => {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist(card.id);
  };

  return (
    <div className="lines-theme lines-beauty storefront-lines-beauty-home" dir="rtl" lang="ar">
      <main className="lines-main lb-main">
        <div className="content_container lb-content">
          <section
            className="eo-home-section custom-static-banner lb-hero"
            style={
              {
                '--promo-h-dt': '74svh',
                '--promo-h-mb': '76svh',
                '--promo-h-size': '40px',
                '--promo-d-size': '12px',
                '--promo-h-color': '#FFFFFF',
                '--promo-d-color': '#FFFFFF',
                '--promo-btn-bg': '#FFFFFF',
                '--promo-btn-color': '#111111',
                '--promo-btn-hover': '#F4F0EF',
                '--promo-pos-x-dt': '50%',
                '--promo-pos-y-dt': '50%',
                '--promo-pos-x-mb': '50%',
                '--promo-pos-y-mb': '70%',
              } as React.CSSProperties
            }
          >
            <div className="custom-static-banner-inner">
              <div className="custom-static-banner-media" aria-hidden="true">
                <video
                  src={BEAUTY_HERO.video}
                  poster={beautyAsset('hero-poster.jpg')}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                />
              </div>
              <div className="custom-static-banner-content custom-static-banner-content--text-center">
                <h3>{BEAUTY_HERO.eyebrow}</h3>
                <h2>{BEAUTY_HERO.title}</h2>
                <Link className="custom-static-banner-btn" to={previewHref('/shop')}>
                  {BEAUTY_HERO.cta}
                </Link>
              </div>
            </div>
          </section>

          <CategoryCircles categories={categories} />
        </div>

        <div className="lb-marquee-bleed">
          <Marquee items={BEAUTY_MARQUEE_ITEMS} background="#ffffff" color="#D57D80" withFlower />
        </div>

        <div className="content_container lb-content">
          <ProductRail
            title="كريمات وزيوت"
            cards={creamCards}
            viewAllHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onWishlist={handleWishlist}
            onAddToCart={handleAddToCart}
          />

          <DoubleBanner shopHref={previewHref('/shop')} />

          <ProductGrid
            title="أحمر الشفاه"
            cards={lipCards}
            viewAllHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onWishlist={handleWishlist}
            onAddToCart={handleAddToCart}
          />

          <ComparisonSection />
        </div>

        <div className="lb-marquee-bleed">
          <Marquee items={['مجموعة إصدار محدود']} background="#7F2B3B" color="#FFFFFF" />
        </div>

        <div className="content_container lb-content">
          <FeaturedProducts
            cards={eyeCards}
            heroHref={previewHref('/shop')}
            formatPrice={formatPrice}
            isWishlisted={isWishlisted}
            onWishlist={handleWishlist}
            onAddToCart={handleAddToCart}
          />

          <BrandStrip />
          <Newsletter />
        </div>
      </main>
    </div>
  );
};

export default LinesBeautyHome;
