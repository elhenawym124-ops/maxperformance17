import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  FLORIL_BANNERS,
  FLORIL_HOME_PRODUCTS,
  FLORIL_INSTAGRAM,
  FLORIL_SERVICES,
  FLORIL_SLIDES,
  florilAsset,
} from './florilData';
import { FlorilProductCard, type FlorilCard } from './FlorilProductCard';
import './floril.css';

const FlorilHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview = Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';
  const { products: liveProducts } = useProducts({ limit: 9 }, null, { enabled: !isPreview });
  const [slide, setSlide] = useState(0);
  const [showNewsletter, setShowNewsletter] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'USD';

  const scoped = (route: string) =>
    buildStorefrontPath(location.pathname, route, location.search);

  useEffect(() => {
    const timer = window.setInterval(() => setSlide((current) => (current + 1) % FLORIL_SLIDES.length), 7000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (window.sessionStorage.getItem('floril-newsletter-dismissed') === '1') return undefined;
    const timer = window.setTimeout(() => setShowNewsletter(true), 2600);
    return () => window.clearTimeout(timer);
  }, []);

  const dismissNewsletter = () => {
    setShowNewsletter(false);
    try {
      window.sessionStorage.setItem('floril-newsletter-dismissed', '1');
    } catch {
      /* ignore private-mode storage errors */
    }
  };

  const formatPrice = (value: number) =>
    isPreview ? `$${value.toFixed(2)}` : formatStorefrontCurrency(value, currency);

  const cards = useMemo<FlorilCard[]>(() => {
    const source = liveProducts.length
      ? liveProducts.map((product) => ({
          id: product.id,
          slug: product.slug,
          name: product.name,
          price: Number(product.price) || 0,
          image: getPrimaryProductImage(product) || florilAsset('p1.jpg'),
          hoverImage: product.images?.[1] || undefined,
          colors: undefined,
          href: scoped(`/product/${encodeURIComponent(product.slug || product.id)}`),
        }))
      : FLORIL_HOME_PRODUCTS.map((product) => ({
          ...product,
          href: scoped(`/product/${encodeURIComponent(product.slug)}`),
        }));
    return source.slice(0, 9);
  }, [liveProducts, location.pathname, location.search]);

  return (
    <div className="floril-theme" dir="ltr" lang="en">
      <section className="fl-hero" aria-label="Floril flowers">
        {FLORIL_SLIDES.map((item, index) => (
          <div key={item.image} className={`fl-hero-slide${index === slide ? ' is-active' : ''}`}>
            <img src={florilAsset(item.image)} alt={item.title} />
            <div className="fl-hero-content">
              <p className="fl-hero-eyebrow">{item.eyebrow}</p>
              <h1 className="fl-hero-title">{item.title}</h1>
              <p className="fl-hero-sub">{item.subtitle}</p>
              <Link className="fl-hero-cta" to={scoped('/shop')}>
                Shop now
              </Link>
            </div>
          </div>
        ))}
        <div className="fl-hero-dots">
          {FLORIL_SLIDES.map((item, index) => (
            <button
              key={item.image}
              type="button"
              aria-label={`Go to slide ${index + 1}`}
              className={index === slide ? 'is-active' : ''}
              onClick={() => setSlide(index)}
            />
          ))}
        </div>
        <div className="fl-hero-arrows">
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => setSlide((current) => (current - 1 + FLORIL_SLIDES.length) % FLORIL_SLIDES.length)}
          >
            <svg viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="1">
              <path d="M7 1 1 7l6 6" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setSlide((current) => (current + 1) % FLORIL_SLIDES.length)}
          >
            <svg viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="1">
              <path d="m1 1 6 6-6 6" />
            </svg>
          </button>
        </div>
      </section>

      <section className="fl-services">
        <div className="fl-wrap">
          <div className="fl-services-grid">
            {FLORIL_SERVICES.map((item, index) => (
              <div key={`${item.title}-${index}`} className="fl-service">
                <img src={florilAsset(item.icon)} alt="" loading="lazy" />
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="fl-banners">
        <div className="fl-wrap">
          <div className="fl-banners-grid">
            {FLORIL_BANNERS.map((banner) => (
              <div key={banner.image} className="fl-banner">
                <Link to={scoped(banner.href)} aria-label={banner.title}>
                  <img src={florilAsset(banner.image)} alt={banner.title} loading="lazy" />
                </Link>
                <div className="fl-banner-content">
                  <h3>{banner.title}</h3>
                  <Link to={scoped(banner.href)}>Shop now</Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="fl-trending">
        <div className="fl-wrap">
          <h2 className="fl-section-title">Trending</h2>
          <div className="fl-product-grid">
            {cards.map((card) => (
              <FlorilProductCard key={card.id} card={card} formatPrice={formatPrice} />
            ))}
          </div>
        </div>
      </section>

      <section className="fl-instagram">
        <div className="fl-wrap-wide">
          <div className="fl-instagram-box">
            <div className="fl-instagram-grid">
              {FLORIL_INSTAGRAM.map((item) => (
                <a
                  key={item.image}
                  className="fl-instagram-item"
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Shop this Instagram photo"
                >
                  <img src={florilAsset(item.image)} alt="instagram" loading="lazy" />
                  <span className="fl-instagram-overlay">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
                      <circle cx="12" cy="12" r="3.8" />
                      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
                    </svg>
                    <span>Shop it</span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {showNewsletter ? (
        <div className="fl-popup-overlay" role="dialog" aria-modal="true" aria-label="Join our mailing list">
          <div className="fl-popup">
            <button type="button" className="fl-popup-close" aria-label="Close newsletter" onClick={dismissNewsletter}>
              ×
            </button>
            <div className="fl-popup-copy">
              <h2>Join Our Mailing List</h2>
              <p>Pellentesque id fermentum mollis commodo an famesous</p>
              <form
                className="fl-popup-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSubscribed(true);
                }}
              >
                <input type="email" required placeholder="Email" aria-label="Email" />
                <button type="submit">{subscribed ? 'THANK YOU' : 'SIGN IN'}</button>
              </form>
              <p className="fl-popup-note">SIGN UP FOR EXCLUSIVE UPDATES, NEW ARRIVALS AND INSIDER ONLY DISCOUNTS</p>
              <div className="fl-popup-social">
                <a href="https://twitter.com" target="_blank" rel="noreferrer" aria-label="Twitter">♥</a>
                <a href="https://dribbble.com" target="_blank" rel="noreferrer" aria-label="Dribbble">◉</a>
                <a href="https://behance.net" target="_blank" rel="noreferrer" aria-label="Behance">Be</a>
                <a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram">◎</a>
              </div>
            </div>
            <div className="fl-popup-image">
              <img src={florilAsset('popup-newsletter.jpg')} alt="Flowers in a glass vase" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default FlorilHome;
