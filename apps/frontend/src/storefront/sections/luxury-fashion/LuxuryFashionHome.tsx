import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { LUXURY_FASHION_PREVIEW_PRODUCTS } from "../../preview/luxuryFashionPreviewData";
import { LuxuryFashionCard, type LuxuryFashionCardModel } from "./LuxuryFashionCard";
import {
  LF_CATEGORY_TILES,
  LF_COMPARISON,
  LF_EDITORIAL,
  LF_HERO_SLIDES,
  LF_LOOK,
  LF_MARQUEE,
  LF_NEWSLETTER,
} from "./luxuryFashionData";
import "./luxury-fashion.css";

const Arrow: React.FC<{ dir: "left" | "right" }> = ({ dir }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === "left" ? <path d="M14 6l-6 6 6 6" /> : <path d="M10 6l6 6-6 6" />}
  </svg>
);

const PauseIcon = () => (
  <svg className="edition-hero-slider__icon-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" aria-hidden="true">
    <line x1="9" y1="5" x2="9" y2="19" />
    <line x1="15" y1="5" x2="15" y2="19" />
  </svg>
);
const PlayIcon = () => (
  <svg className="edition-hero-slider__icon-play" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" fillOpacity="0.92" stroke="none" d="M10 7.2v9.6l7.2-4.8L10 7.2z" />
  </svg>
);

const ArrowLeft = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);
const ArrowRight = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <polyline points="9 6 15 12 9 18" />
  </svg>
);

const LuxuryFashionHome: React.FC = () => {
  const location = useLocation();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview = Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const { products: liveProducts } = useProducts({ limit: 40 }, null, { enabled: !isPreview });
  const source = useMemo(
    () => (isPreview ? LUXURY_FASHION_PREVIEW_PRODUCTS : liveProducts) || [],
    [isPreview, liveProducts],
  );

  const cards = useMemo<LuxuryFashionCardModel[]>(
    () =>
      source.map((product) => ({
        id: product.id,
        slug: product.slug || product.id,
        name: product.name,
        price: Number(product.price) || 0,
        comparePrice: Number(product.comparePrice) || undefined,
        image: getPrimaryProductImage(product) || LF_LOOK.picks[0].image,
        hoverImage: product.images?.[1] || undefined,
      })),
    [source],
  );

  const womenProducts = useMemo(
    () =>
      source.filter(
        (product) =>
          String(product.category?.id || product.categoryId || "").toLowerCase() === "women" ||
          String(product.category?.name || "").toLowerCase().includes("women"),
      ),
    [source],
  );
  const menProducts = useMemo(
    () =>
      source.filter(
        (product) =>
          String(product.category?.id || product.categoryId || "").toLowerCase() === "men" ||
          String(product.category?.name || "").toLowerCase() === "men",
      ),
    [source],
  );
  const womenCards = (womenProducts.length ? womenProducts : source.slice(0, Math.ceil(source.length / 2)))
    .slice(0, 10)
    .map((product) => cards.find((card) => card.id === product.id))
    .filter((card): card is LuxuryFashionCardModel => Boolean(card));
  const menCards = (menProducts.length ? menProducts : source.slice(Math.ceil(source.length / 2)))
    .slice(0, 10)
    .map((product) => cards.find((card) => card.id === product.id))
    .filter((card): card is LuxuryFashionCardModel => Boolean(card));

  const lookPicks = useMemo(() => {
    if (isPreview) return LF_LOOK.picks;
    return cards.slice(0, 3).map((card) => ({
      slug: card.slug,
      title: card.name,
      price: card.price,
      comparePrice: card.comparePrice,
      image: card.image,
    }));
  }, [cards, isPreview]);

  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [comparePosition, setComparePosition] = useState(50);
  const [email, setEmail] = useState("");
  const [toast, setToast] = useState("");
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % LF_HERO_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const scrollRail = (direction: number) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>(".ab-plist-card");
    const amount = card ? card.offsetWidth + 16 : track.clientWidth * 0.8;
    track.scrollBy({ left: amount * direction, behavior: "smooth" });
  };

  return (
    <div className="lf-theme lf-home">
      <div className="container_class pb-8 sm:pb-10 pt-8 sm:pt-10 lf-home-main">
        <div className="content_container !py-0">
          <section
            className="edition-hero-slider eo-home-section ab-anim-el"
            data-section-anim="fade-up"
            data-autoplay="6000"
            data-align-mb="center"
            data-align-dt="center"
            style={{
              ["--eh-overlay" as string]: 0.36,
              ["--eh-h-mb" as string]: 80,
              ["--eh-h-dt" as string]: 72,
              ["--eh-gap-mb" as string]: "21px",
              ["--eh-gap-dt" as string]: "20px",
              ["--eh-top-mb" as string]: "38%",
              ["--eh-inset-mb" as string]: "8%",
              ["--eh-top-dt" as string]: "28%",
              ["--eh-inset-dt" as string]: "22%",
              ["--eh-title-c" as string]: "#FAF7F2",
              ["--eh-title-mb" as string]: "30px",
              ["--eh-title-dt" as string]: "52px",
              ["--eh-title-w" as string]: 500,
              ["--eh-desc-c" as string]: "#F4EEE6",
              ["--eh-desc-mb" as string]: "14px",
              ["--eh-desc-dt" as string]: "17px",
              ["--eh-btn-bg" as string]: "#FFFEFE",
              ["--eh-btn-txt" as string]: "#141218",
              ["--eh-btn-mb" as string]: "12px",
              ["--eh-btn-dt" as string]: "13px",
              ["--eh-btn-rad" as string]: "0px",
            } as React.CSSProperties}
          >
            <div className="edition-hero-slider__track">
              {LF_HERO_SLIDES.map((slide, index) => (
                <div
                  key={slide.title}
                  className={`edition-hero-slider__slide${active === index ? " ab-active" : ""}`}
                  data-slide-index={index}
                  data-slide-anim="fade-up"
                >
                  <div className="edition-hero-slider__media">
                    <picture>
                      <source media="(max-width: 768px)" srcSet={slide.imageMobile} />
                      <img
                        src={slide.image}
                        alt={slide.alt}
                        className="edition-hero-slider__img"
                        loading={index === 0 ? "eager" : "lazy"}
                        decoding="async"
                      />
                    </picture>
                    <div className="edition-hero-slider__shade" aria-hidden="true" />
                  </div>
                  <div className="edition-hero-slider__content">
                    <div className="edition-hero-slider__stack" data-edition-copy="" data-anim-kind="none" data-anim-playing="1">
                      <h2 className="edition-hero-slider__title">{slide.title}</h2>
                      <p className="edition-hero-slider__desc">{slide.subtitle}</p>
                      <Link className="edition-hero-slider__btn" to={href(slide.href)}>
                        {slide.cta}
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="edition-hero-slider__controls">
              <div className="edition-hero-slider__progress" role="presentation">
                <span
                  key={`${active}-${paused}`}
                  className={`edition-hero-slider__progress-bar${paused ? " is-paused" : ""}`}
                />
              </div>
              <nav className="edition-hero-slider__controls-nav" aria-label="Slides">
                <button type="button" className="edition-hero-slider__ctrl edition-hero-slider__prev" aria-label="Previous slide" onClick={() => setActive((current) => (current - 1 + LF_HERO_SLIDES.length) % LF_HERO_SLIDES.length)}>
                  <Arrow dir="left" />
                </button>
                <span className="edition-hero-slider__ctrl-rule" aria-hidden="true" />
                <button type="button" className="edition-hero-slider__ctrl edition-hero-slider__pause" aria-label={paused ? "Play slideshow" : "Pause slideshow"} onClick={() => setPaused((value) => !value)}>
                  {paused ? <PlayIcon /> : <PauseIcon />}
                </button>
                <span className="edition-hero-slider__ctrl-rule" aria-hidden="true" />
                <button type="button" className="edition-hero-slider__ctrl edition-hero-slider__next" aria-label="Next slide" onClick={() => setActive((current) => (current + 1) % LF_HERO_SLIDES.length)}>
                  <Arrow dir="right" />
                </button>
              </nav>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section className="ab-plist">
            <div className="ab-plist-header">
              <h2 className="ab-plist-title ab-reveal ab-visible">SHOP NEW ARRIVALS</h2>
              <div className="ab-plist-actions">
                <Link to={href("/shop")} className="ab-plist-viewall-btn">View All</Link>
                <div className="ab-plist-arrows">
                  <button className="ab-plist-arrow ab-plist-prev" type="button" aria-label="Previous" onClick={() => scrollRail(-1)}>
                    <ArrowLeft />
                  </button>
                  <button className="ab-plist-arrow ab-plist-next" type="button" aria-label="Next" onClick={() => scrollRail(1)}>
                    <ArrowRight />
                  </button>
                </div>
              </div>
            </div>
            <div className="ab-plist-track" ref={trackRef}>
              {cards.slice(0, 8).map((card) => (
                <LuxuryFashionCard key={`new-${card.id}`} card={card} variant="list" isPreview={isPreview} />
              ))}
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <div className="ab-categories">
            <div className="ab-categories-header">
              <h2 className="ab-categories-title ab-reveal ab-visible">Shop by collection</h2>
            </div>
            <div className="ab-categories-track ab-cat-slider">
              {LF_CATEGORY_TILES.map((tile, index) => (
                <Link
                  key={tile.title}
                  to={href(tile.href)}
                  className="ab-cat-card ab-reveal ab-observed ab-visible"
                  style={{ animationDelay: `${0.04 + index * 0.04}s` }}
                >
                  <div className="ab-cat-image-wrapper">
                    <img src={tile.image} alt={tile.title} loading="lazy" />
                  </div>
                  <span className="ab-cat-label">{tile.title}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="content_container !py-0">
          <section className="eo-home-section editorial-feature editorial-feature--light editorial-feature--img-left hs-inner-inview" data-section-anim="fade-up" data-hs-inner="stagger-simple" style={{ ["--ed-accent" as string]: "#8B7355" } as React.CSSProperties}>
            <div className="editorial-feature__grid">
              <div className="editorial-feature__media">
                <img className="editorial-feature__img" src={LF_EDITORIAL.image} alt={LF_EDITORIAL.title} loading="lazy" width={900} height={1100} />
              </div>
              <div className="editorial-feature__copy">
                <h2 className="editorial-feature__title">{LF_EDITORIAL.title}</h2>
                <p className="editorial-feature__body">{LF_EDITORIAL.body}</p>
                <Link className="editorial-feature__link" to={href(LF_EDITORIAL.href)}>
                  {LF_EDITORIAL.linkLabel}
                  <span className="editorial-feature__link-arrow" aria-hidden="true">→</span>
                </Link>
              </div>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section className="ab-pgrid">
            <div className="ab-pgrid-header">
              <h2 className="ab-pgrid-title ab-reveal ab-visible">Men&apos;s Collections</h2>
            </div>
            <div className="ab-pgrid-wrap ab-pgrid-wrap--no-hero">
              {menCards.map((card) => (
                <LuxuryFashionCard key={`men-${card.id}`} card={card} variant="grid" isPreview={isPreview} />
              ))}
            </div>
            <div className="ab-pgrid-footer">
              <Link to={href("/shop?category=men")} className="ab-pgrid-viewall-btn">View All</Link>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section
            className="ab-comparison-section ab-comparison--square"
            style={{
              ["--comp-bg" as string]: "#f9f9f9",
              ["--comp-title-color" as string]: "#1a1a1a",
              ["--comp-max-width" as string]: "800px",
              ["--comp-label-color" as string]: "#000",
              ["--comp-label-size" as string]: "18px",
              ["--comp-label-weight" as string]: 700,
              ["--comp-label-border-color" as string]: "#000",
              ["--comp-label-border-width" as string]: "1px",
              ["--comp-desc-color" as string]: "#555555",
              ["--comp-desc-size" as string]: "16px",
              ["--comp-cta-bg" as string]: "#1a1a1a",
              ["--comp-cta-color" as string]: "#000",
              ["--comp-cta-fs" as string]: "14px",
              ["--comp-cta-fw" as string]: 600,
              ["--comp-cta-ls" as string]: "0.06em",
              ["--comp-cta-tt" as string]: "uppercase",
              ["--comp-cta-border-w" as string]: "0px",
              ["--comp-cta-border-c" as string]: "#1a1a1a",
              ["--comp-cta-rad" as string]: "999px",
              ["--comp-cta-px" as string]: "22px",
              ["--comp-cta-py" as string]: "12px",
            } as React.CSSProperties}
          >
            <div className="ab-comparison-container">
              <h2 className="ab-comparison-title">{LF_COMPARISON.title}</h2>
              <div className="ab-comparison-slider-wrap">
                <div className="ab-comparison-slider ab-orientation-horizontal">
                  <div className="ab-comp-image ab-after-image">
                    <img src={LF_COMPARISON.after} alt="After" draggable={false} />
                    <span className="ab-comp-image-label ab-comp-image-label--right">After</span>
                    <Link className="ab-comp-product-cta ab-comp-product-cta--after" to={href(LF_COMPARISON.afterHref)}>View product</Link>
                  </div>
                  <div className="ab-comp-image ab-before-image" style={{ clipPath: `inset(0 ${100 - comparePosition}% 0 0)` }}>
                    <img src={LF_COMPARISON.before} alt="Before" draggable={false} />
                    <span className="ab-comp-image-label ab-comp-image-label--left">Before</span>
                    <Link className="ab-comp-product-cta ab-comp-product-cta--before" to={href(LF_COMPARISON.beforeHref)}>View product</Link>
                  </div>
                  <div className="ab-comp-handle" style={{ left: `${comparePosition}%`, transform: "translateX(-50%)" }}>
                    <div className="ab-comp-handle-circle">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <polyline points="10 7 5 12 10 17" />
                        <polyline points="14 7 19 12 14 17" />
                      </svg>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={comparePosition}
                    className="ab-comp-range"
                    aria-label="Comparison slider"
                    onChange={(event) => setComparePosition(Number(event.target.value))}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section className="eo-home-section shop-the-look shop-the-look--cream shop-the-look--inner-on" data-section-anim="fade-up" data-stl-inner="stagger-simple" style={{ ["--stl-accent" as string]: "#C9A962", ["--stl-head-title-size" as string]: "38px", ["--stl-head-title-weight" as string]: 500, ["--stl-head-subtitle-size" as string]: "16px", ["--stl-head-subtitle-weight" as string]: 400 } as React.CSSProperties}>
            <header className="shop-the-look__head">
              <p className="shop-the-look__eyebrow">{LF_LOOK.eyebrow}</p>
              <h2 className="shop-the-look__title">{LF_LOOK.title}</h2>
              <p className="shop-the-look__subtitle">{LF_LOOK.subtitle}</p>
            </header>
            <div className="shop-the-look__layout">
              <Link className="shop-the-look__hero" to={href(LF_LOOK.href)}>
                <div className="shop-the-look__hero-visual">
                  <img className="shop-the-look__hero-img" src={LF_LOOK.image} alt={LF_LOOK.heroTitle} loading="lazy" width={900} height={1120} />
                  <div className="shop-the-look__hero-shade" aria-hidden="true" />
                </div>
                <div className="shop-the-look__hero-copy">
                  <span className="shop-the-look__hero-title">{LF_LOOK.heroTitle}</span>
                  <span className="shop-the-look__hero-caption">{LF_LOOK.heroCaption}</span>
                  <span className="shop-the-look__hero-cta">{LF_LOOK.heroCta}</span>
                </div>
              </Link>
              <div className="shop-the-look__picks eo-hs">
                <div className="shop-the-look__picks-inner">
                  {lookPicks.map((pick) => (
                    <Link
                      key={pick.slug}
                      className="eo-hs-card--product"
                      to={href(`/product/${encodeURIComponent(pick.slug)}`)}
                    >
                      <div className="eo-hs-card__media">
                        <img src={pick.image} alt={pick.title} loading="lazy" />
                      </div>
                      <div className="eo-hs-card__body">
                        <span className="eo-hs-card__title">{pick.title}</span>
                        <span className="eo-hs-card__meta">
                          {pick.comparePrice ? <del>{pick.comparePrice.toLocaleString("en-US")} EGP</del> : null}
                          {` ${pick.price.toLocaleString("en-US")} EGP`}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section
            className="ab-marquee-section"
            style={{
              ["--mq-bg" as string]: "#000",
              ["--mq-color" as string]: "#FFFFFF",
              ["--mq-font-size-dt" as string]: "48px",
              ["--mq-font-size-mb" as string]: "24px",
              ["--mq-lh-dt" as string]: "68px",
              ["--mq-lh-mb" as string]: "48px",
              ["--mq-weight" as string]: 700,
              ["--mq-letter-spacing" as string]: "2px",
              ["--mq-speed-dt" as string]: "35s",
              ["--mq-speed-mb" as string]: "35s",
              ["--mq-tilt" as string]: "0deg",
            } as React.CSSProperties}
          >
            <div className="ab-marquee-clip">
              <div className="ab-marquee-band">
                <div className="ab-marquee-wrapper">
                  <div className="ab-marquee-track">
                    <div className="ab-marquee-content">
                      <span className="ab-marquee-item">{LF_MARQUEE}</span>
                      <span className="ab-marquee-item">{LF_MARQUEE}</span>
                    </div>
                    <div className="ab-marquee-content" aria-hidden="true">
                      <span className="ab-marquee-item">{LF_MARQUEE}</span>
                      <span className="ab-marquee-item">{LF_MARQUEE}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section className="ab-pgrid">
            <div className="ab-pgrid-header">
              <h2 className="ab-pgrid-title ab-reveal ab-visible">Women&apos;s Collections</h2>
            </div>
            <div className="ab-pgrid-wrap ab-pgrid-wrap--no-hero">
              {womenCards.map((card) => (
                <LuxuryFashionCard key={`women-${card.id}`} card={card} variant="grid" isPreview={isPreview} />
              ))}
            </div>
            <div className="ab-pgrid-footer">
              <Link to={href("/shop?category=women")} className="ab-pgrid-viewall-btn">View All</Link>
            </div>
          </section>
        </div>

        <div className="content_container !py-0">
          <section
            className="newsletter-luxe eo-home-section hs-inner-inview"
            data-section-anim="fade-up"
            data-hs-inner="stagger-simple"
            style={{
              background: "#F1F2F2",
              color: "#000",
              ["--nl-btn" as string]: "#C9A962",
              ["--nl-btn-text" as string]: "#141218",
            } as React.CSSProperties}
          >
            <div className="newsletter-luxe__inner">
              <h2 className="newsletter-luxe__title">{LF_NEWSLETTER.title}</h2>
              <p className="newsletter-luxe__body">{LF_NEWSLETTER.body}</p>
              <form
                className="newsletter-luxe__form"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!email.trim()) return;
                  setToast("Thank you for subscribing!");
                  setEmail("");
                }}
              >
                <input
                  className="newsletter-luxe__input"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="E-mail"
                  aria-label="E-mail"
                  required
                />
                <button className="newsletter-luxe__submit" type="submit">Subscribe</button>
              </form>
              <p className="newsletter-luxe__fine">
                By signing up, you confirm that you have read and understood our Privacy Policy and agree to receive our
                newsletter and other marketing communications.
              </p>
            </div>
          </section>
        </div>
      </div>\n      {toast ? <div className="lf-toast is-open">{toast}</div> : null}
    </div>
  );
};

export default LuxuryFashionHome;
