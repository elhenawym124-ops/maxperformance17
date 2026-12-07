import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  AZIMUTH_ABOUT,
  AZIMUTH_ACTIVE_LIFE,
  AZIMUTH_ARTICLES,
  AZIMUTH_BANNERS,
  AZIMUTH_BESTSELLERS,
  AZIMUTH_COLLECTION_TILES,
  AZIMUTH_FEATURED_SECTIONS,
  AZIMUTH_FLEX_SLIDES,
  AZIMUTH_HERO_SLIDES,
  AZIMUTH_NEWSLETTER,
  AZIMUTH_NEW_ARRIVALS,
  AZIMUTH_PRODUCTS,
  AZIMUTH_SOCIAL,
  AZIMUTH_WIDE_BANNER,
  AZIMUTH_YOGA_SET,
  type AzimuthProduct,
} from './azimuthData';
import './azimuth.css';

const ArrowGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
    <path d="M8 5.5 17 12l-9 6.5V5.5Z" fill="currentColor" />
  </svg>
);

const MenuGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
    <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const InstagramGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
    <rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
  </svg>
);

const PinterestGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M12 3a9 9 0 0 0-3.28 17.38c-.08-.74-.15-1.88.03-2.69l1.13-4.8s-.29-.58-.29-1.44c0-1.35.78-2.36 1.75-2.36.83 0 1.23.62 1.23 1.36 0 .83-.53 2.08-.8 3.24-.23 1 .49 1.8 1.45 1.8 1.74 0 3.08-1.83 3.08-4.48 0-2.34-1.68-3.98-4.09-3.98-2.78 0-4.42 2.09-4.42 4.25 0 .84.32 1.74.73 2.23.08.1.09.19.07.29l-.27 1.1c-.04.18-.14.22-.33.13-1.23-.57-2-2.37-2-3.82 0-3.11 2.26-5.97 6.51-5.97 3.42 0 6.08 2.44 6.08 5.69 0 3.4-2.14 6.13-5.11 6.13-1 0-1.94-.52-2.26-1.13l-.62 2.35c-.22.86-.83 1.94-1.24 2.6A9 9 0 1 0 12 3Z" />
  </svg>
);

const XGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.4L2.3 3h6.4l4.4 5.9L17.7 3Zm-1.1 16.1h1.7L7.4 4.8H5.6l11 14.3Z" />
  </svg>
);

const socialIcon = (label: string) => {
  if (label === 'Instagram') return <InstagramGlyph />;
  if (label === 'Pinterest') return <PinterestGlyph />;
  return <XGlyph />;
};

const formatDemoPrice = (value: number) => `€${value.toFixed(2).replace('.', ',')}`;

export type AzimuthCardModel = {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  colors?: Array<{ name: string; swatch: string }>;
  categoryId?: string;
};

const toCardModel = (product: AzimuthProduct): AzimuthCardModel => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  colors: product.colors,
  categoryId: product.categoryId,
});

export const AzimuthProductCard: React.FC<{
  card: AzimuthCardModel;
  href: string;
  priceLabel: (value: number) => string;
  compact?: boolean;
}> = ({ card, href, priceLabel, compact = false }) => {
  const [activeImage, setActiveImage] = useState<string>(card.image);

  const shownImage = activeImage;
  const hoverImage = activeImage === card.image ? card.hoverImage : undefined;

  return (
    <article className={`azm-card${compact ? ' azm-card--compact' : ''}`}>
      <Link to={href} className="azm-card__media" aria-label={card.name}>
        <img className="azm-card__img azm-card__img--base" src={shownImage} alt={card.name} loading="lazy" />
        {hoverImage ? (
          <img className="azm-card__img azm-card__img--hover" src={hoverImage} alt="" loading="lazy" />
        ) : null}
        {card.comparePrice ? <span className="azm-card__badge">Sale</span> : null}
        <span className="azm-card__quick" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <path d="M8 5.5 17 12l-9 6.5V5.5Z" fill="currentColor" />
          </svg>
        </span>
      </Link>
      <div className="azm-card__info">
        <div className="azm-card__meta">
          <h3 className="azm-card__name">{card.name}</h3>
          <div className="azm-card__price">
            <span>{priceLabel(card.price)}</span>
            {card.comparePrice ? (
              <span className="azm-card__compare">{priceLabel(card.comparePrice)}</span>
            ) : null}
          </div>
        </div>
        {card.colors?.length ? (
          <div className="azm-card__swatches" aria-label="Colours">
            {card.colors.map((color) => (
              <button
                key={color.name}
                type="button"
                className={`azm-card__swatch${activeImage === color.swatch ? ' is-active' : ''}`}
                aria-label={color.name}
                title={color.name}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setActiveImage(color.swatch);
                }}
              >
                <img src={color.swatch} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
};

const AzimuthHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? formatDemoPrice(value) : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const { products: liveProducts } = useProducts({ limit: 24 }, null, {
    enabled: !isPreview,
  });

  const liveCards = useMemo<AzimuthCardModel[]>(
    () =>
      liveProducts.map((product) => ({
        id: product.id,
        slug: product.slug || product.id,
        name: product.name,
        price: Number(product.price) || 0,
        comparePrice: Number(product.comparePrice) || undefined,
        image: getPrimaryProductImage(product) || AZIMUTH_PRODUCTS[0]!.image,
        hoverImage: getPrimaryProductImage(product) || undefined,
        categoryId: product.categoryId || product.category?.id,
      })),
    [liveProducts],
  );

  const demoCards = useMemo(
    () => AZIMUTH_PRODUCTS.map((product) => toCardModel(product)),
    [],
  );

  const cards = isPreview ? demoCards : liveCards.length ? liveCards : demoCards;

  const byId = React.useCallback(
    (id: string) => cards.find((card) => card.id === id || card.slug === id),
    [cards],
  );

  const railFromIds = React.useCallback(
    (ids: string[], fallbackStart: number, fallbackCount: number) => {
      const selected = ids
        .map((id) => byId(id))
        .filter((card): card is AzimuthCardModel => Boolean(card));
      if (selected.length >= fallbackCount) return selected.slice(0, fallbackCount);
      const extra = cards.slice(fallbackStart, fallbackStart + fallbackCount);
      const merged = [...selected];
      for (const card of extra) {
        if (merged.length >= fallbackCount) break;
        if (!merged.some((item) => item.id === card.id)) merged.push(card);
      }
      return merged.slice(0, fallbackCount);
    },
    [byId, cards],
  );

  const [heroIndex, setHeroIndex] = useState(0);
  const [collectionIndex, setCollectionIndex] = useState(1);
  const [activeLifeIndex, setActiveLifeIndex] = useState(0);
  const [splitIndex, setSplitIndex] = useState([0, 0]);
  const [flexIndex, setFlexIndex] = useState(0);
  const [openMarker, setOpenMarker] = useState<number | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % AZIMUTH_HERO_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFlexIndex((current) => (current + 1) % AZIMUTH_FLEX_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCollectionIndex((current) => (current + 1) % AZIMUTH_COLLECTION_TILES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const activeFlex = AZIMUTH_FLEX_SLIDES[flexIndex] ?? AZIMUTH_FLEX_SLIDES[0]!;
  const activeLife = AZIMUTH_ACTIVE_LIFE.tabs[activeLifeIndex] ?? AZIMUTH_ACTIVE_LIFE.tabs[0]!;

  const renderRail = (cardsToRender: AzimuthCardModel[]) => (
    <div className="azm-rail">
      {cardsToRender.map((card) => (
        <AzimuthProductCard
          key={card.id}
          card={card}
          href={previewHref(`/product/${card.slug}`)}
          priceLabel={priceLabel}
        />
      ))}
    </div>
  );

  const yogaProducts = railFromIds(AZIMUTH_YOGA_SET.products, 0, 2);
  const newArrivals = railFromIds(AZIMUTH_NEW_ARRIVALS, 0, 4);
  const bestsellers = railFromIds(AZIMUTH_BESTSELLERS, 4, 3);

  return (
    <div className="azm-root" dir="ltr" lang="en">
      <section className="azm-hero" aria-roledescription="carousel" aria-label="Hero">
        {AZIMUTH_HERO_SLIDES.map((slide, index) => (
          <div
            key={slide.title}
            className={`azm-hero__slide${index === heroIndex ? ' is-active' : ''}`}
            aria-hidden={index !== heroIndex}
          >
            <img
              className="azm-hero__media"
              src={slide.image}
              alt=""
              loading={index === 0 ? 'eager' : 'lazy'}
              style={{ objectPosition: slide.position }}
            />
            <div className="azm-hero__scrim" />
            <div className="azm-hero__content">
              <span className="azm-eyebrow azm-hero__eyebrow">{slide.eyebrow}</span>
              <h2 className="azm-hero__title">{slide.title}</h2>
              <Link className="azm-btn azm-hero__cta" to={previewHref(slide.href)}>
                <span>{slide.cta}</span>
                <ArrowGlyph />
              </Link>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="azm-hero__arrow azm-hero__arrow--prev"
          aria-label="Previous slide"
          onClick={() =>
            setHeroIndex((current) => (current - 1 + AZIMUTH_HERO_SLIDES.length) % AZIMUTH_HERO_SLIDES.length)
          }
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
            <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          type="button"
          className="azm-hero__arrow azm-hero__arrow--next"
          aria-label="Next slide"
          onClick={() => setHeroIndex((current) => (current + 1) % AZIMUTH_HERO_SLIDES.length)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
            <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="azm-hero__pagination" aria-hidden="true">
          {AZIMUTH_HERO_SLIDES.map((slide, index) => (
            <button
              key={slide.title}
              type="button"
              className={`azm-hero__bar${index === heroIndex ? ' is-active' : ''}`}
              onClick={() => setHeroIndex(index)}
              aria-label={`Go to slide ${index + 1}`}
            >
              <span key={`${slide.title}-${heroIndex === index ? 'active' : 'idle'}`} />
            </button>
          ))}
        </div>
      </section>

      <div className="azm-container azm-section-gap">
        <div className="azm-collections">
          <div className="azm-collections__media">
            {AZIMUTH_COLLECTION_TILES.map((tile, index) => (
              <img
                key={tile.label}
                src={tile.image}
                alt={tile.label}
                className={index === collectionIndex ? 'is-active' : ''}
                loading="lazy"
              />
            ))}
          </div>
          <div className="azm-collections__items">
            {AZIMUTH_COLLECTION_TILES.map((tile, index) => (
              <Link
                key={tile.label}
                to={previewHref(tile.href)}
                className={`azm-collections__item${index === collectionIndex ? ' is-active' : ''}`}
                onMouseEnter={() => setCollectionIndex(index)}
                onFocus={() => setCollectionIndex(index)}
              >
                {tile.label}
              </Link>
            ))}
          </div>
          <div className="azm-collections__media">
            {AZIMUTH_COLLECTION_TILES.map((tile, index) => (
              <img
                key={`${tile.label}-hover`}
                src={tile.hoverImage}
                alt=""
                className={index === collectionIndex ? 'is-active' : ''}
                loading="lazy"
              />
            ))}
          </div>
        </div>
      </div>

      <section className="azm-banners" aria-label="Collections">
        {AZIMUTH_BANNERS.map((banner) => (
          <Link key={banner.title} to={previewHref(banner.href)} className="azm-banner">
            <img className="azm-banner__media" src={banner.image} alt={banner.title} loading="lazy" />
            <div className="azm-banner__scrim" />
            <div className="azm-banner__content">
              <span className="azm-eyebrow">{banner.eyebrow}</span>
              <h2 className="azm-title azm-banner__title">{banner.title}</h2>
              <p className="azm-banner__copy">{banner.description}</p>
            </div>
          </Link>
        ))}
      </section>

      <section className="azm-section-gap" aria-label="Summer flow">
        <Link to={previewHref(AZIMUTH_WIDE_BANNER.href)} className="azm-banner azm-banner--wide">
          <img
            className="azm-banner__media"
            src={AZIMUTH_WIDE_BANNER.image}
            alt={AZIMUTH_WIDE_BANNER.title}
            loading="lazy"
          />
          <div className="azm-banner__scrim" />
          <div className="azm-banner__content">
            <span className="azm-eyebrow">{AZIMUTH_WIDE_BANNER.eyebrow}</span>
            <h2 className="azm-title azm-banner__title">{AZIMUTH_WIDE_BANNER.title}</h2>
            <p className="azm-banner__copy">{AZIMUTH_WIDE_BANNER.description}</p>
          </div>
        </Link>
      </section>

      <section className="azm-container azm-section-gap" aria-label="New arrivals">
        <div className="azm-head">
          <h2 className="azm-title azm-head__title">New Arrivals</h2>
          <Link className="azm-btn azm-btn--secondary" to={previewHref('/shop')}>
            <span>Discover All</span>
            <ArrowGlyph />
          </Link>
        </div>
        {renderRail(newArrivals)}
        {newArrivals.length > 3 ? <div className="azm-rail-progress" aria-hidden="true" /> : null}
      </section>

      {AZIMUTH_FEATURED_SECTIONS.map((section, sectionIndex) => {
        const sectionCards = section.products
          .map((id) => byId(id))
          .filter((card): card is AzimuthCardModel => Boolean(card));
        const fallbackCards = cards.slice(sectionIndex * 3, sectionIndex * 3 + 3);
        const productsToRender = sectionCards.length ? sectionCards : fallbackCards;
        const activeProduct = productsToRender[splitIndex[sectionIndex] || 0] || productsToRender[0];

        return (
          <section
            key={section.title}
            className={`azm-split${section.reverse ? ' azm-split--reverse' : ''}`}
            aria-label={section.title}
          >
            <div className="azm-split__promo">
              <img src={section.image} alt={section.title} loading="lazy" />
              <div className="azm-split__promo-content">
                <span className="azm-eyebrow">{section.eyebrow}</span>
                <h2 className="azm-title azm-banner__title">{section.title}</h2>
                <Link className="azm-btn azm-btn--outline" to={previewHref(section.href)}>
                  <span>{section.cta}</span>
                  <ArrowGlyph />
                </Link>
              </div>
            </div>
            <div className="azm-split__products">
              {activeProduct ? (
                <div className="azm-split__card">
                  <AzimuthProductCard
                    card={activeProduct}
                    href={previewHref(`/product/${activeProduct.slug}`)}
                    priceLabel={priceLabel}
                    compact
                  />
                </div>
              ) : null}
              <div className="azm-split__dots">
                {productsToRender.map((product, index) => (
                  <button
                    key={product.id}
                    type="button"
                    className={`azm-split__dot${index === (splitIndex[sectionIndex] || 0) ? ' is-active' : ''}`}
                    aria-label={`Show ${product.name}`}
                    onClick={() =>
                      setSplitIndex((current) => {
                        const next = [...current];
                        next[sectionIndex] = index;
                        return next;
                      })
                    }
                  />
                ))}
              </div>
            </div>
          </section>
        );
      })}

      <section className="azm-container azm-section-gap" aria-label="Bestsellers">
        <div className="azm-head">
          <h2 className="azm-title azm-head__title">Bestsellers</h2>
          <Link className="azm-btn azm-btn--secondary" to={previewHref('/shop')}>
            <span>Discover All</span>
            <ArrowGlyph />
          </Link>
        </div>
        {renderRail(bestsellers)}
        <div className="azm-rail-progress" aria-hidden="true" />
      </section>

      <section className="azm-container azm-section-gap" aria-label={AZIMUTH_YOGA_SET.title}>
        <div className="azm-markers__head">
          <h2 className="azm-title azm-markers__title">{AZIMUTH_YOGA_SET.title}</h2>
          <p className="azm-copy azm-markers__copy">{AZIMUTH_YOGA_SET.description}</p>
        </div>
        <div className="azm-markers__stage">
          <img src={AZIMUTH_YOGA_SET.image} alt={AZIMUTH_YOGA_SET.title} loading="lazy" />
          <button type="button" className="azm-markers__toggle" aria-label="Shop the look">
            <MenuGlyph />
          </button>

          {yogaProducts.map((product, index) => {
            const positions = [
              { left: '33%', top: '47%' },
              { left: '58%', top: '52%' },
            ];
            const position = positions[index] || positions[0]!;
            return (
              <div key={product.id}>
                <button
                  type="button"
                  className="azm-marker"
                  style={position}
                  aria-label={`Show ${product.name}`}
                  onClick={() => setOpenMarker((current) => (current === index ? null : index))}
                >
                  <span className="azm-marker__icon">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </span>
                </button>
                {openMarker === index ? (
                  <Link
                    to={previewHref(`/product/${product.slug}`)}
                    className="azm-marker-card"
                    style={{
                      left: index === 0 ? '24%' : '50%',
                      top: index === 0 ? '55%' : '58%',
                    }}
                  >
                    <img className="azm-marker-card__img" src={product.image} alt={product.name} />
                    <span className="azm-marker-card__body">
                      <span className="azm-marker-card__name">{product.name}</span>
                      <span className="azm-marker-card__price">
                        Regular price {priceLabel(product.price)}
                      </span>
                    </span>
                  </Link>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="azm-container azm-section-gap azm-about" aria-label={AZIMUTH_ABOUT.title}>
        <div className="azm-about__media">
          <img src={AZIMUTH_ABOUT.image} alt="" loading="lazy" />
        </div>
        <h2 className="azm-title azm-about__title">{AZIMUTH_ABOUT.title}</h2>
        <p className="azm-copy azm-about__copy">{AZIMUTH_ABOUT.body}</p>
        <Link className="azm-btn azm-btn--secondary" to={previewHref(AZIMUTH_ABOUT.href)}>
          <span>{AZIMUTH_ABOUT.cta}</span>
          <ArrowGlyph />
        </Link>
      </section>

      <section className="azm-flex" aria-label="Flex and Flow collection">
        {AZIMUTH_FLEX_SLIDES.map((slide, index) => (
          <img
            key={slide.image}
            className={`azm-flex__media${index === flexIndex ? ' is-active' : ''}`}
            src={slide.image}
            alt=""
            loading="lazy"
          />
        ))}
        <div className="azm-flex__scrim" />
        <div className="azm-container azm-flex__inner">
          <div className="azm-flex__top">
            <h2 className="azm-title azm-flex__title">Flex &amp; Flow Collection</h2>
            <p className="azm-flex__copy">
              Designed for movement and comfort, Flex &amp; Flow Collection supports you through every
              workout with breathable fabrics, flexible fits, and effortless style.
            </p>
          </div>
          <div className="azm-flex__features">
            {activeFlex.features.map((feature, index) => (
              <button
                key={feature.title}
                type="button"
                className={`azm-flex__feature${index === flexIndex % activeFlex.features.length ? ' is-active' : ''}`}
                onClick={() => setFlexIndex(index)}
              >
                <span className="azm-flex__feature-title">{feature.title}</span>
                <span className="azm-flex__feature-copy">{feature.description}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="azm-container azm-section-gap azm-active-section" aria-label={AZIMUTH_ACTIVE_LIFE.title}>
        <h2 className="azm-title azm-active__title">{AZIMUTH_ACTIVE_LIFE.title}</h2>
        <div className="azm-active__grid">
          <div>
            <div className="azm-active__list">
              {AZIMUTH_ACTIVE_LIFE.tabs.map((tab, index) => (
                <button
                  key={tab.title}
                  type="button"
                  className={`azm-active__item${index === activeLifeIndex ? ' is-active' : ''}`}
                  onClick={() => setActiveLifeIndex(index)}
                >
                  {tab.title}
                </button>
              ))}
            </div>
            <p className="azm-copy azm-active__description">{activeLife.description}</p>
          </div>
          <div className="azm-active__media">
            <img src={activeLife.image} alt={activeLife.title} loading="lazy" />
          </div>
        </div>
      </section>

      <section className="azm-social" aria-label={AZIMUTH_SOCIAL.title}>
        <div className="azm-social__grid">
          <div className="azm-social__content">
            <div className="azm-social__inner">
              <h2 className="azm-title azm-social__title">{AZIMUTH_SOCIAL.title}</h2>
              <p className="azm-copy azm-social__copy">{AZIMUTH_SOCIAL.description}</p>
              <div className="azm-social__icons">
                {AZIMUTH_SOCIAL.links.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    className="azm-social__icon"
                    target="_blank"
                    rel="noreferrer"
                    aria-label={link.label}
                  >
                    {socialIcon(link.label)}
                  </a>
                ))}
              </div>
            </div>
          </div>
          <div className="azm-social__images" aria-hidden="true">
            {AZIMUTH_SOCIAL.images.map((image, index) => (
              <div className="azm-social__image" key={`${image}-${index}`}>
                <img src={image} alt="" loading="lazy" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="azm-container azm-section-gap azm-journal" aria-label="Our stories">
        <div className="azm-head">
          <h2 className="azm-title azm-head__title">Our Stories</h2>
          <Link className="azm-btn azm-btn--secondary" to={previewHref('/collections')}>
            <span>Discover More</span>
            <ArrowGlyph />
          </Link>
        </div>
        <div className="azm-rail azm-rail--three">
          {AZIMUTH_ARTICLES.map((article) => (
            <Link key={article.title} to={previewHref(article.href)} className="azm-article">
              <img className="azm-article__media" src={article.image} alt={article.title} loading="lazy" />
              <div className="azm-article__scrim" />
              <span className="azm-article__tag">{article.tag}</span>
              <div className="azm-article__content">
                <span className="azm-article__meta">
                  {article.author} · {article.date}
                </span>
                <h3 className="azm-article__title">{article.title}</h3>
                <p className="azm-article__excerpt">{article.excerpt}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="azm-newsletter" aria-label={AZIMUTH_NEWSLETTER.title}>
        <div className="azm-container azm-newsletter__grid">
          <div className="azm-newsletter__body">
            <h2 className="azm-title azm-newsletter__title">{AZIMUTH_NEWSLETTER.title}</h2>
            <p className="azm-copy azm-newsletter__copy">{AZIMUTH_NEWSLETTER.body}</p>
            <form
              className="azm-newsletter__form"
              onSubmit={(event) => {
                event.preventDefault();
                setNewsletterEmail('');
              }}
            >
              <input
                className="azm-newsletter__input"
                type="email"
                required
                value={newsletterEmail}
                onChange={(event) => setNewsletterEmail(event.target.value)}
                placeholder="Your Email *"
                aria-label="Your email"
              />
              <button type="submit" className="azm-newsletter__submit" aria-label="Subscribe">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.4" />
                  <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </form>
            <p className="azm-newsletter__note">{AZIMUTH_NEWSLETTER.note}</p>
          </div>
          <div className="azm-newsletter__media">
            <img src={AZIMUTH_NEWSLETTER.image} alt="Subscribe to our newsletter" loading="lazy" />
          </div>
        </div>
      </section>
    </div>
  );
};

export default AzimuthHome;
