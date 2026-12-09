import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { StreamlineRail, type StreamlineCardModel } from './StreamlineCard';
import { StreamlineCountdown } from './StreamlineCountdown';
import { StreamlinePromo } from './StreamlinePromo';
import {
  STREAMLINE_CLEARANCE,
  STREAMLINE_JOURNAL,
  STREAMLINE_LEGGINGS,
  STREAMLINE_LOOK,
  STREAMLINE_TOPS,
  streamlineMedia,
} from './streamlineData';
import './streamline.css';

const toCard = (item: typeof STREAMLINE_LOOK): StreamlineCardModel => ({
  id: item.id,
  slug: item.slug,
  name: item.name,
  price: item.price,
  comparePrice: item.comparePrice,
  image: item.image,
  hoverImage: item.hoverImage,
  badge: item.badge,
  colors: item.colors,
});

const HotspotCard: React.FC<{
  card: StreamlineCardModel;
  href: string;
  priceLabel: (value: number) => string;
}> = ({ card, href, priceLabel }) => (
  <div className="grid__item grid-product">
    <div className="grid-product__content">
      <Link className="grid-product__link" to={href}>
        <div className="slideshow-wrapper product-slider sl-card__media">
          <div className="product-slide">
            <div className="image-wrap">
              <div className="grid__image-ratio grid__image-ratio--portrait">
                <img alt={card.name} className="grid-product__image image-element" src={card.image} loading="lazy" />
              </div>
            </div>
          </div>
        </div>
        <div className="grid-product__meta">
          <div className="grid-product__title">{card.name}</div>
          <div className="grid-product__price">
            <span>{priceLabel(card.price)}</span>
          </div>
        </div>
      </Link>
    </div>
  </div>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const StreamlineHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';
  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? `$${Math.round(value)}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const href = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });

  const liveCards = useMemo<StreamlineCardModel[]>(
    () =>
      liveProducts.map((product) => ({
        id: product.id,
        slug: product.slug || product.id,
        name: product.name,
        price: Number(product.price) || 0,
        comparePrice: Number(product.comparePrice) || undefined,
        image: getPrimaryProductImage(product) || streamlineMedia.look,
        hoverImage: product.images?.[1] || undefined,
      })),
    [liveProducts],
  );

  const leggings = isPreview ? STREAMLINE_LEGGINGS.slice(0, 8).map(toCard) : liveCards.slice(0, 8);
  const tops = isPreview ? STREAMLINE_TOPS.map(toCard) : liveCards.slice(8, 14);
  const clearance = isPreview ? STREAMLINE_CLEARANCE.map(toCard) : liveCards.slice(0, 14);
  const look = (isPreview ? toCard(STREAMLINE_LOOK) : liveCards[0]) || toCard(STREAMLINE_LOOK);

  const productHref = (card: StreamlineCardModel) => href(`/product/${card.slug}`);

  return (
    <div className="streamline-scope sl-home" data-animate_images="false" dir="ltr" lang="en">
      <div className="video-parent-section hero sl-hero sl-hero--home" data-aos="hero__animation">
        <div className="hero__media sl-hero__media sl-hero__media--overlay">
          <video
            className="sl-hero__video"
            autoPlay
            muted
            loop
            playsInline
            poster={streamlineMedia.heroPoster}
            src={streamlineMedia.heroVideo}
          />
        </div>
        <div className="hero__text-wrap">
          <div className="page-width">
            <div className="hero__text-content vertical-bottom horizontal-left">
              <div className="hero__text-shadow">
                <h2 className="h1 hero__title">Find Your Perfect Pair</h2>
                <div className="hero__link">
                  <Link className="btn" to={href('/shop')}>
                    Shop Now
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <StreamlineCountdown
        title="Black Friday Sale"
        text="Hurry up! get 30% off entire order when you buy a pair of leggings!"
        blocks={2}
      />

      <StreamlineRail
        title="Leggings"
        subtitle="Sculpted fit with 4-way stretch"
        cards={leggings}
        hrefFor={productHref}
        priceLabel={priceLabel}
        size="medium"
      />

      <div className="hotspots-section">
        <div className="index-section">
          <div className="page-width">
            <h2 className="hotspots__title h1 text-left">Shop the look</h2>
          </div>
          <div className="hotspots-wrapper page-width">
            <div className="hotspots">
              <div className="hotspots__image">
                <div className="grid__image-ratio grid__image-ratio--square">
                  <img alt="" className="image-element" src={streamlineMedia.look} loading="lazy" />
                </div>
              </div>
              <div className="hotspots__buttons">
                <Link
                  to={productHref(look)}
                  className="hotspot__button sl-hotspot__button"
                  style={{ left: '52%', top: '61%' }}
                  aria-label={`Shop ${look.name}`}
                >
                  <PlusIcon />
                </Link>
              </div>
            </div>
            <div className="hotspots__content">
              <div className="hotspot-content__block is-active">
                <HotspotCard card={look} href={productHref(look)} priceLabel={priceLabel} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <StreamlinePromo
        variant="offer"
        title="20% OFF"
        subtitle="And extra 50% off sale styles code FORCE20"
        buttonText="Shop Now"
        buttonHref={href('/shop')}
        slides={streamlineMedia.promoSlides}
        interval={3000}
        align="bottom-right"
      />

      <StreamlineRail
        title="Tops"
        subtitle="Lightweight, breathable fabric"
        cards={tops}
        hrefFor={productHref}
        priceLabel={priceLabel}
        size="small"
      />

      <div className="index-section sl-story">
        <div className="page-width feature-row-wrapper feature-row--66">
          <div className="feature-row">
            <div className="feature-row__item feature-row__text feature-row__text--right text-left">
              <h2 className="h1">Our story</h2>
              <div className="rte">
                <p>
                  We started with humble beginnings — selling out of our basement and frantically
                  shipping orders as soon as we woke up.
                </p>
              </div>
              <div>
                <Link className="btn" to={href('/shop')}>
                  About us
                </Link>
              </div>
            </div>
            <div className="feature-row__item feature-row__images feature-row__item--overlap-images">
              <div className="feature-row__first-image">
                <Link to={href('/shop')}>
                  <div className="image-wrap" style={{ height: 0, paddingBottom: '149.98%' }}>
                    <img
                      alt=""
                      className="feature-row__image image-element"
                      src={streamlineMedia.story[0]}
                      loading="lazy"
                    />
                  </div>
                </Link>
              </div>
              <div className="feature-row__second-image">
                <Link to={href('/shop')}>
                  <div className="image-wrap" style={{ height: 0, paddingBottom: '146.92%' }}>
                    <img
                      alt=""
                      className="feature-row__image image-element"
                      src={streamlineMedia.story[1]}
                      loading="lazy"
                    />
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      <StreamlineRail
        title="Clearance"
        subtitle="On sale until August 15"
        cards={clearance}
        hrefFor={productHref}
        priceLabel={priceLabel}
        size="small"
        alt
      />

      <div className="index-section--flush">
        <div className="scrolling-text sl-marquee">
          <div className="scrolling-text__inner scrolling-text__inner--left" style={{ gap: '40px' }} aria-hidden="true">
            {Array.from({ length: 12 }).map((_, index) => (
              <span key={index}>20% OFF summer collection</span>
            ))}
          </div>
        </div>
      </div>

      <StreamlinePromo
        variant="getmove"
        title="Get in move"
        subtitle="Buy one get one for 30% off"
        buttonText="Shop bras"
        buttonHref={href('/shop?category=bras')}
        slides={streamlineMedia.getInMove}
        interval={7000}
        align="top-right"
      />

      <div className="index-section index-section--alt sl-journal">
        <div className="page-width">
          <div className="grid grid--uniform grid--articles">
            {STREAMLINE_JOURNAL.map((article) => (
              <div key={article.title} className="grid__item medium-up--one-third">
                <article className="article-listing">
                  <div className="article__image-wrap">
                    <Link className="article__grid-image" to={href(article.href)}>
                      <div className="image-wrap">
                        <div className="grid__image-ratio grid__image-ratio--cover grid__image-ratio--square">
                          <img alt={article.title} className="image-element" src={article.image} loading="lazy" />
                        </div>
                      </div>
                    </Link>
                  </div>
                  <div className="article__content text-center">
                    <div className="article__content-meta">
                      <div className="h3">
                        <Link to={href(article.href)}>{article.title}</Link>
                      </div>
                      <div className="article__date" />
                      <div className="article__author">{article.author}</div>
                    </div>
                    <div className="rte rte--block">{article.excerpt}</div>
                  </div>
                </article>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="index-section sl-shop-all">
        <div className="page-width">
          <header className="section-header">
            <h2 className="section-header__title">Shop all</h2>
          </header>
        </div>
        <div className="page-width">
          <div className="skrim-grid">
            {[
              { label: 'Bras', href: href('/shop?category=bras'), image: streamlineMedia.categories.bras },
              { label: 'Leggings', href: href('/shop?category=leggings'), image: streamlineMedia.categories.leggings },
              { label: 'Tops', href: href('/shop?category=tops'), image: streamlineMedia.categories.tops },
            ].map((tile) => (
              <div key={tile.label} className="skrim__item">
                <Link className="skrim__link" to={tile.href}>
                  <div className="skrim__overlay">
                    <img alt={tile.label} className="grid__image image-element" src={tile.image} loading="lazy" />
                  </div>
                  <div className="skrim__title">
                    <div className="skrim__underline-me">{tile.label}</div>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreamlineHome;
