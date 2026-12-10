import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontLocale } from '../../i18n/useStorefrontLocale';
import { useProducts, type Product } from '../../hooks/useProducts';
import { buildStorefrontPath } from '../../utils/paths';
import {
  EXPANSE_BRANDS,
  EXPANSE_CATEGORIES,
  EXPANSE_COFFEE_SLUGS,
  EXPANSE_COUNTDOWN,
  EXPANSE_FEATURES,
  EXPANSE_HERO_SLIDES,
  EXPANSE_JOURNAL,
  EXPANSE_NEWSLETTER,
  EXPANSE_OUTDOOR_BANNER,
  EXPANSE_PROMO_GRID_TWO,
  EXPANSE_PROMO_TILES,
  EXPANSE_SECTION_COPY,
  EXPANSE_SHOP_THE_LOOK,
  EXPANSE_SPRING_SLUGS,
  EXPANSE_STORY,
  expanseCopy,
} from './expanseContent';
import {
  ExpanseIcon,
  ExpansePrice,
  ExpanseProductCard,
  ExpanseSectionHead,
  getExpanseVendor,
  pickProductsBySlug,
} from './ExpanseShared';
import './expanse.css';

const ExpanseHome: React.FC = () => {
  const location = useLocation();
  const { locale, isRtl } = useStorefrontLocale();
  const [heroIndex, setHeroIndex] = useState(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterDone, setNewsletterDone] = useState(false);
  const { products } = useProducts({ limit: 48 });

  const copy = (key: keyof typeof EXPANSE_SECTION_COPY) =>
    expanseCopy(EXPANSE_SECTION_COPY[key], locale);

  useEffect(() => {
    if (EXPANSE_HERO_SLIDES.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setHeroIndex((index) => (index + 1) % EXPANSE_HERO_SLIDES.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, []);

  const coffeeProducts = useMemo(
    () => pickProductsBySlug(products, EXPANSE_COFFEE_SLUGS, 5),
    [products],
  );
  const springProducts = useMemo(
    () => pickProductsBySlug(products, EXPANSE_SPRING_SLUGS, 5),
    [products],
  );
  const lookProduct = useMemo(() => {
    const found = products.find(
      (product) => product.slug === EXPANSE_SHOP_THE_LOOK.productSlug,
    );
    return found || products[0] || null;
  }, [products]);

  const linkTo = (href: string) =>
    buildStorefrontPath(location.pathname, href, location.search);

  const renderProductRail = (items: Product[]) => (
    <div className="ex-product-rail">
      {items.map((product) => (
        <ExpanseProductCard
          key={product.id}
          product={product}
          locale={locale}
          soldOutLabel={copy('soldOut')}
        />
      ))}
    </div>
  );

  const renderFeaturesIcon = (icon: string) => {
    if (icon === 'leaf') return <ExpanseIcon name="leaf" size={20} />;
    if (icon === 'pin') return <ExpanseIcon name="pin" size={20} />;
    return <ExpanseIcon name="spark" size={20} />;
  };

  return (
    <div className="expanse-theme ex-home" dir={isRtl ? 'rtl' : 'ltr'}>
      <h1 style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }}>
        {locale === 'en' ? 'URBAN LIVING — Furniture & Home' : 'URBAN LIVING — أثاث وديكور'}
      </h1>
      <section className="ex-hero" aria-label="Expanse">
        <div className="ex-hero-track">
          {EXPANSE_HERO_SLIDES.map((slide, index) => (
            <div
              key={slide.id}
              className={`ex-hero-slide ${index === heroIndex ? 'is-active' : ''}`}
              style={{ background: slide.background, color: slide.foreground }}
              aria-hidden={index === heroIndex ? undefined : true}
            >
              <div className="ex-hero-copy">
                <div className="ex-hero-copy-inner">
                  {slide.eyebrow ? (
                    <div className="ex-hero-eyebrow">{expanseCopy(slide.eyebrow, locale)}</div>
                  ) : null}
                  <h2 className="ex-hero-title">{expanseCopy(slide.title, locale)}</h2>
                  <p className="ex-hero-subtitle">{expanseCopy(slide.subtitle, locale)}</p>
                  <div className="ex-hero-ctas">
                    <Link className="ex-btn" to={linkTo(slide.href)}>
                      {expanseCopy(slide.cta, locale)}
                    </Link>
                    {slide.secondaryCta && slide.secondaryHref ? (
                      <Link
                        className="ex-btn is-outline"
                        to={linkTo(slide.secondaryHref)}
                      >
                        {expanseCopy(slide.secondaryCta, locale)}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="ex-hero-media">
                <img
                  src={slide.image}
                  alt={expanseCopy(slide.title, locale)}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  style={{ objectPosition: slide.imagePosition }}
                />
              </div>
            </div>
          ))}

          {EXPANSE_HERO_SLIDES.length > 1 ? (
            <>
              <button
                type="button"
                className="ex-hero-arrow prev"
                onClick={() =>
                  setHeroIndex(
                    (index) => (index - 1 + EXPANSE_HERO_SLIDES.length) % EXPANSE_HERO_SLIDES.length,
                  )
                }
                aria-label="Previous slide"
              >
                <ExpanseIcon name={isRtl ? 'chevron-right' : 'chevron-left'} size={17} />
              </button>
              <button
                type="button"
                className="ex-hero-arrow next"
                onClick={() =>
                  setHeroIndex((index) => (index + 1) % EXPANSE_HERO_SLIDES.length)
                }
                aria-label="Next slide"
              >
                <ExpanseIcon name={isRtl ? 'chevron-left' : 'chevron-right'} size={17} />
              </button>
            </>
          ) : null}
        </div>

        {EXPANSE_HERO_SLIDES.length > 1 ? (
          <div className="ex-hero-dots" style={{ color: EXPANSE_HERO_SLIDES[heroIndex]?.foreground }}>
            {EXPANSE_HERO_SLIDES.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                className={`ex-hero-dot ${index === heroIndex ? 'is-active' : ''}`}
                onClick={() => setHeroIndex(index)}
                aria-label={`Slide ${index + 1}`}
              />
            ))}
          </div>
        ) : null}
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead
            title={copy('categoriesTitle')}
          />
          <div className="ex-cat-grid">
            {EXPANSE_CATEGORIES.map((category) => (
              <Link className="ex-cat" key={category.id} to={linkTo(category.href)}>
                <div className="ex-cat-circle">
                  <img src={category.image} alt={expanseCopy(category.label, locale)} loading="lazy" />
                </div>
                <span className="ex-cat-label">{expanseCopy(category.label, locale)}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead
            title={copy('coffeeTitle')}
            cta={copy('coffeeCta')}
            href="/shop?category=coffee-accessories"
          />
          {renderProductRail(coffeeProducts)}
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead title={expanseCopy(EXPANSE_SHOP_THE_LOOK.title, locale)} />
          <div className="ex-look">
            <div className="ex-look-media">
              <img src={EXPANSE_SHOP_THE_LOOK.image} alt="" loading="lazy" />
              {EXPANSE_SHOP_THE_LOOK.hotspots.map((spot, index) => (
                <Link
                  key={`hotspot-${index}`}
                  className="ex-look-hotspot"
                  style={{ top: spot.top, insetInlineStart: spot.start }}
                  to={
                    lookProduct
                      ? linkTo(`/product/${encodeURIComponent(lookProduct.slug || lookProduct.id)}`)
                      : linkTo('/shop')
                  }
                  aria-label={copy('shopTheLookCta')}
                >
                  +
                </Link>
              ))}
            </div>
            <div className="ex-look-panel">
              <h3>{expanseCopy(EXPANSE_SHOP_THE_LOOK.title, locale)}</h3>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: '#42434d' }}>
                {expanseCopy(EXPANSE_SHOP_THE_LOOK.subtitle, locale)}
              </p>
              {lookProduct ? (
                <Link
                  className="ex-look-product"
                  to={linkTo(`/product/${encodeURIComponent(lookProduct.slug || lookProduct.id)}`)}
                >
                  {lookProduct.images?.[0] ? (
                    <img src={lookProduct.images[0]} alt={lookProduct.name} loading="lazy" />
                  ) : null}
                  <span>
                    <span className="ex-product-vendor">{getExpanseVendor(lookProduct)}</span>
                    <span className="ex-product-title" style={{ display: 'block' }}>
                      {lookProduct.name}
                    </span>
                    <span className="ex-product-price" style={{ display: 'block' }}>
                      <ExpansePrice value={lookProduct.price} locale={locale} />
                    </span>
                  </span>
                </Link>
              ) : null}
              <Link className="ex-btn" to={linkTo('/shop')} style={{ alignSelf: 'flex-start' }}>
                {copy('shopTheLookCta')}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <div className="ex-promo-grid">
            {EXPANSE_PROMO_TILES.map((tile) => (
              <Link
                key={tile.discount}
                className="ex-promo-card"
                style={{ background: tile.background, color: tile.foreground }}
                to={linkTo(tile.href)}
              >
                <div className="ex-promo-text">
                  <div className="ex-promo-prefix">{expanseCopy(tile.prefix, locale)}</div>
                  <div className="ex-promo-discount">{tile.discount}</div>
                  <div className="ex-promo-title">{expanseCopy(tile.title, locale)}</div>
                </div>
                <img className="ex-promo-image" src={tile.image} alt="" loading="lazy" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <div className="ex-outdoor">
            <img src={EXPANSE_OUTDOOR_BANNER.image} alt="" loading="lazy" />
            <div className="ex-outdoor-inner">
              <h2 className="ex-outdoor-title">
                {expanseCopy(EXPANSE_OUTDOOR_BANNER.title, locale)}
              </h2>
              <div className="ex-outdoor-ctas">
                <Link className="ex-btn is-light" to={linkTo(EXPANSE_OUTDOOR_BANNER.primaryHref)}>
                  {expanseCopy(EXPANSE_OUTDOOR_BANNER.primaryCta, locale)}
                </Link>
                <Link className="ex-btn is-outline" to={linkTo(EXPANSE_OUTDOOR_BANNER.secondaryHref)}>
                  {expanseCopy(EXPANSE_OUTDOOR_BANNER.secondaryCta, locale)}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead title={copy('brandsTitle')} />
          <div className="ex-brands-grid">
            {EXPANSE_BRANDS.map((brand) => (
              <Link className="ex-brand" key={brand.name} to={linkTo(brand.href)}>
                <img src={brand.image} alt={brand.name} loading="lazy" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="ex-newsletter">
        <div className="ex-newsletter-inner">
          <div className="ex-newsletter-copy">
            <h2 className="ex-newsletter-title">{expanseCopy(EXPANSE_NEWSLETTER.title, locale)}</h2>
            <p className="ex-newsletter-sub">{expanseCopy(EXPANSE_NEWSLETTER.subtitle, locale)}</p>
          </div>
          <form
            className="ex-newsletter-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newsletterEmail.trim()) return;
              setNewsletterDone(true);
              setNewsletterEmail('');
            }}
          >
            <input
              type="email"
              required
              value={newsletterEmail}
              onChange={(event) => setNewsletterEmail(event.target.value)}
              placeholder={expanseCopy(EXPANSE_NEWSLETTER.placeholder, locale)}
              aria-label={expanseCopy(EXPANSE_NEWSLETTER.placeholder, locale)}
            />
            <button type="submit" className="ex-btn">
              {expanseCopy(EXPANSE_NEWSLETTER.button, locale)}
            </button>
          </form>
        </div>
        {newsletterDone ? (
          <div className="ex-newsletter-inner">
            <p className="ex-newsletter-success">{expanseCopy(EXPANSE_NEWSLETTER.success, locale)}</p>
          </div>
        ) : null}
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead
            title={copy('springTitle')}
            cta={copy('springCta')}
            href="/shop?category=award-winning-design"
          />
          {renderProductRail(springProducts)}
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <div className="ex-promo-two">
            <div className="ex-promo-product">
              <div className="ex-promo-product-text">
                <span className="ex-promo-badge">
                  {expanseCopy(EXPANSE_PROMO_GRID_TWO.product.badge, locale)}
                </span>
                <div className="ex-promo-kicker">
                  {expanseCopy(EXPANSE_PROMO_GRID_TWO.product.kicker, locale)}
                </div>
                <div className="ex-promo-product-title">
                  {expanseCopy(EXPANSE_PROMO_GRID_TWO.product.title, locale)}
                </div>
                <div className="ex-promo-product-sub">
                  {expanseCopy(EXPANSE_PROMO_GRID_TWO.product.subtitle, locale)}
                </div>
                <Link className="ex-btn" to={linkTo(EXPANSE_PROMO_GRID_TWO.product.href)}>
                  {expanseCopy(EXPANSE_PROMO_GRID_TWO.product.cta, locale)}
                </Link>
              </div>
              <img
                className="ex-promo-product-image"
                src={EXPANSE_PROMO_GRID_TWO.product.image}
                alt=""
                loading="lazy"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div className="ex-shipping-promo">
                <div className="ex-shipping-copy">
                  <h3 className="ex-shipping-title">
                    {expanseCopy(EXPANSE_PROMO_GRID_TWO.shipping.title, locale)}
                  </h3>
                  <p className="ex-shipping-sub">
                    {expanseCopy(EXPANSE_PROMO_GRID_TWO.shipping.subtitle, locale)}
                  </p>
                  <Link className="ex-shipping-link" to={linkTo(EXPANSE_PROMO_GRID_TWO.shipping.href)}>
                    {expanseCopy(EXPANSE_PROMO_GRID_TWO.shipping.cta, locale)}
                  </Link>
                </div>
                <img
                  className="ex-shipping-image"
                  src={EXPANSE_PROMO_GRID_TWO.shipping.image}
                  alt=""
                  loading="lazy"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="ex-countdown">
        <div className="ex-countdown-inner">
          <div>
            <div className="ex-countdown-eyebrow">
              {expanseCopy(EXPANSE_COUNTDOWN.eyebrow, locale)}
            </div>
            <div className="ex-countdown-title">
              {expanseCopy(EXPANSE_COUNTDOWN.title, locale)}
            </div>
          </div>
          <div className="ex-countdown-timer">
            {EXPANSE_COUNTDOWN.values.map((value, index) => {
              const labels = [
                EXPANSE_COUNTDOWN.units.days,
                EXPANSE_COUNTDOWN.units.hours,
                EXPANSE_COUNTDOWN.units.minutes,
                EXPANSE_COUNTDOWN.units.seconds,
              ];
              return (
                <div className="ex-countdown-unit" key={labels[index].en}>
                  <div className="ex-countdown-value">{value}</div>
                  <div className="ex-countdown-label">{expanseCopy(labels[index], locale)}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <div className="ex-story">
            <div className="ex-story-copy">
              <h2 className="ex-story-title">{expanseCopy(EXPANSE_STORY.title, locale)}</h2>
              <p className="ex-story-sub">{expanseCopy(EXPANSE_STORY.subtitle, locale)}</p>
              <Link className="ex-btn" to={linkTo(EXPANSE_STORY.href)} style={{ alignSelf: 'flex-start' }}>
                {expanseCopy(EXPANSE_STORY.cta, locale)}
              </Link>
            </div>
            <div className="ex-story-media">
              <img src={EXPANSE_STORY.image} alt="" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <div className="ex-features">
            {EXPANSE_FEATURES.map((feature) => (
              <div className="ex-feature" key={feature.title.en}>
                <span className="ex-feature-icon">{renderFeaturesIcon(feature.icon)}</span>
                <div>
                  <h3 className="ex-feature-title">{expanseCopy(feature.title, locale)}</h3>
                  <p className="ex-feature-text">{expanseCopy(feature.description, locale)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ex-section">
        <div className="ex-container">
          <ExpanseSectionHead title={copy('journalTitle')} cta={copy('journalCta')} href="/collections" />
          <div className="ex-journal">
            {EXPANSE_JOURNAL.slice(0, 1).map((post) => (
              <Link className="ex-journal-main ex-journal-card" key={post.title.en} to={linkTo(post.href)}>
                <div className="ex-journal-image">
                  <img src={post.image} alt="" loading="lazy" />
                </div>
                <div className="ex-journal-category">{expanseCopy(post.category, locale)}</div>
                <div className="ex-journal-title">{expanseCopy(post.title, locale)}</div>
              </Link>
            ))}
            <div className="ex-journal-side">
              <h3 className="ex-journal-side-title">{copy('journalLatest')}</h3>
              <div className="ex-journal-side-list">
                {EXPANSE_JOURNAL.slice(1).map((post) => (
                  <Link className="ex-journal-card" key={post.title.en} to={linkTo(post.href)}>
                    <div className="ex-journal-image">
                      <img src={post.image} alt="" loading="lazy" />
                    </div>
                    <div>
                      <div className="ex-journal-category">{expanseCopy(post.category, locale)}</div>
                      <div className="ex-journal-title">{expanseCopy(post.title, locale)}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ExpanseHome;
