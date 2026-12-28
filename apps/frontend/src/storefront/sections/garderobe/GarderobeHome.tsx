import React, { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useCartStore } from "../../store/useCartStore";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { getStorefrontLocale } from "../../i18n";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { GarderobeCard, type GarderobeCardModel } from "./GarderobeCard";
import {
  GARDEROBE_CATEGORIES,
  GARDEROBE_CEO_IMAGE,
  GARDEROBE_HERO_IMAGE,
  GARDEROBE_JOURNAL,
  GARDEROBE_NEWSLETTER_IMAGE,
  GARDEROBE_PREVIEW_PRODUCTS,
  getGarderobeCopy,
} from "./garderobeData";
import "./garderobe.css";

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="m7.5 12.2 3 3 6-6.2" />
  </svg>
);

const TrustIcon: React.FC<{ index: number }> = ({ index }) => {
  const paths = [
    <>
      <rect x="5" y="8" width="22" height="16" rx="2" />
      <path d="M5 13h22M9 20h5" />
    </>,
    <>
      <path d="M25 13a9 9 0 1 0 2 5.7" />
      <path d="M27 6v7h-7" />
    </>,
    <>
      <path d="M6 17v-2a10 10 0 0 1 20 0v2" />
      <rect x="4" y="16" width="5" height="9" rx="2" />
      <rect x="23" y="16" width="5" height="9" rx="2" />
      <path d="M25 25v2a3 3 0 0 1-3 3h-5" />
    </>,
    <>
      <path d="M2 8h17v15H2zM19 13h6l5 5v5h-11" />
      <circle cx="8" cy="25" r="3" />
      <circle cx="24" cy="25" r="3" />
    </>,
  ];
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      {paths[index] || paths[0]}
    </svg>
  );
};

const SectionHead: React.FC<{
  eyebrow: string;
  title: string;
  id: string;
  center?: boolean;
  action?: React.ReactNode;
}> = ({ eyebrow, title, id, center = false, action }) => (
  <header className={`section-head reveal${center ? " section-head--center" : ""}`}>
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="section-title" id={id}>
        {title}
      </h2>
    </div>
    {action}
  </header>
);

const GarderobeHome: React.FC = () => {
  const location = useLocation();
  const locale = getStorefrontLocale(location.search);
  const copy = getGarderobeCopy(locale);
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) => formatStorefrontCurrency(value, currency);
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const { products: liveProducts } = useProducts({ limit: 40 }, null, { enabled: !isPreview });

  const cards = useMemo<GarderobeCardModel[]>(() => {
    if (isPreview) {
      return GARDEROBE_PREVIEW_PRODUCTS.map((item) => ({
        id: item.id,
        slug: item.slug,
        name: locale === "ar" ? item.nameAr : item.name,
        price: item.price,
        comparePrice: item.comparePrice,
        image: item.image,
        category: locale === "ar" ? item.categoryAr : item.category,
        rating: item.rating,
        reviews: item.reviews,
        badge: item.badge,
      }));
    }
    return (liveProducts || []).map((item) => ({
      id: item.id,
      slug: item.slug || item.id,
      name: item.name,
      price: Number(item.price) || 0,
      comparePrice: Number(item.comparePrice) || undefined,
      image: getPrimaryProductImage(item) || "",
      hoverImage: item.images?.[1] || undefined,
      category:
        (item.category as { name?: string } | undefined)?.name ||
        (item as { categoryName?: string }).categoryName ||
        "",
      rating: Number((item as { rating?: number }).rating) || undefined,
      reviews: Number((item as { reviewCount?: number }).reviewCount) || undefined,
    }));
  }, [isPreview, liveProducts, locale]);

  const arrivals = cards.slice(0, 4);
  const popular = cards.length > 8 ? cards.slice(4, 8) : cards.slice(0, 4);
  const saleItems = cards.filter((item) => item.comparePrice && item.comparePrice > item.price).slice(0, 3);
  const saleCards = (saleItems.length ? saleItems : cards.slice(0, 3)).slice(0, 3);

  const [email, setEmail] = useState("");
  const [newsletterNote, setNewsletterNote] = useState("");

  const subscribe = (event: React.FormEvent) => {
    event.preventDefault();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    setNewsletterNote(valid ? copy.newsletterSuccess : copy.newsletterError);
    if (valid) setEmail("");
  };

  return (
    <div className="garderobe-scope garderobe-home">
      <section className="hero" aria-labelledby="garderobe-hero-title">
        <div className="container hero__inner">
          <div className="hero__copy">
            <h1 className="hero__title" id="garderobe-hero-title">
              {copy.heroTitle}
            </h1>
            <p className="hero__text">{copy.heroText}</p>
            <ul className="hero__features">
              {copy.heroFeatures.map((feature) => (
                <li key={feature}>
                  <CheckIcon />
                  {feature}
                </li>
              ))}
            </ul>
            <Link className="btn btn--primary btn--caps" to={href("/shop")}>
              {copy.heroCta}
            </Link>
          </div>
        </div>
        <div className="hero__media">
          <img
            src={GARDEROBE_HERO_IMAGE}
            alt={locale === "ar" ? "موديل بسترة تريكو كريمي" : "Model wearing an oversized cream cable-knit sweater"}
            width={1500}
            height={1875}
            fetchPriority="high"
          />
        </div>
      </section>

      <section className="trust" aria-label={copy.trust.map((item) => item.title).join(" · ")}>
        <div className="container trust__grid">
          {copy.trust.map((item, index) => (
            <div className="trust__item" key={item.title}>
              <span className="trust__icon" aria-hidden="true">
                <TrustIcon index={index} />
              </span>
              <div>
                <h2 className="trust__title">{item.title}</h2>
                <p>{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section products" id="arrivals" aria-labelledby="arrivals-title">
        <div className="container">
          <SectionHead
            eyebrow={copy.newEyebrow}
            title={copy.newTitle}
            id="arrivals-title"
            action={
              <Link className="btn btn--outline" to={href("/shop")}>
                {copy.viewAll}
              </Link>
            }
          />
          <div className="product-grid">
            {arrivals.map((card) => (
              <GarderobeCard key={`arrival-${card.id}`} card={card} locale={locale} />
            ))}
          </div>
        </div>
      </section>

      <section className="categories" id="categories" aria-labelledby="categories-title">
        <div className="container">
          <h2 className="sr-only" id="categories-title">
            {locale === "ar" ? "تسوّق حسب القسم" : "Shop by category"}
          </h2>
          <div className="category-grid">
            {GARDEROBE_CATEGORIES.map((category) => (
              <Link className="category-card reveal" to={href("/shop")} key={category.id}>
                <img src={category.image} alt={locale === "ar" ? category.titleAr : category.title} loading="lazy" />
                <span className="category-card__shade" aria-hidden="true" />
                <span className="category-card__content">
                  <span className="category-card__count">
                    {locale === "ar" ? category.countAr : category.count}
                  </span>
                  <span className="category-card__name">
                    {locale === "ar" ? category.titleAr : category.title}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section products products--centered" id="popular" aria-labelledby="popular-title">
        <div className="container">
          <SectionHead
            eyebrow={copy.popularEyebrow}
            title={copy.popularTitle}
            id="popular-title"
            center
          />
          <div className="product-grid">
            {popular.map((card) => (
              <GarderobeCard key={`popular-${card.id}`} card={card} locale={locale} />
            ))}
          </div>
        </div>
      </section>

      <section className="about" id="about" aria-labelledby="about-title">
        <div className="container about__grid">
          <div className="about__media reveal">
            <img src={GARDEROBE_CEO_IMAGE} alt="Alice Autumn" loading="lazy" />
          </div>
          <div className="about__panel reveal">
            <span className="about__ring" aria-hidden="true" />
            <h2 className="about__title" id="about-title">
              {copy.aboutTitle}
            </h2>
            <p className="about__text">{copy.aboutText}</p>
            <p className="about__text">{copy.aboutText2}</p>
            <p className="about__signature" aria-label="Signature of Alice Autumn">
              Alice Autumn
            </p>
            <p className="about__role">{copy.aboutRole}</p>
          </div>
        </div>
      </section>

      <section className="section journal" id="journal" aria-labelledby="journal-title">
        <div className="container">
          <SectionHead eyebrow={copy.journalEyebrow} title={copy.journalTitle} id="journal-title" center />
          <div className="journal-grid">
            {GARDEROBE_JOURNAL.map((item) => (
              <article className="journal-card reveal" key={item.title}>
                <Link className="journal-card__media" to={href(item.href)}>
                  <img src={item.image} alt={locale === "ar" ? item.titleAr : item.title} loading="lazy" />
                </Link>
                <div className="journal-card__body">
                  <h3 className="journal-card__title">
                    <Link to={href(item.href)}>{locale === "ar" ? item.titleAr : item.title}</Link>
                  </h3>
                  <p className="journal-card__excerpt">
                    {locale === "ar" ? item.excerptAr : item.excerpt}
                  </p>
                  <p className="journal-card__meta">
                    {locale === "ar" ? item.metaAr : item.meta} <span>/</span>{" "}
                    {locale === "ar" ? item.dateAr : item.date}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="newsletter-section" id="newsletter" aria-labelledby="newsletter-title">
        <div className="container">
          <div
            className="newsletter reveal"
            style={{ backgroundImage: `url(${GARDEROBE_NEWSLETTER_IMAGE})` }}
          >
            <div className="newsletter__scrim" aria-hidden="true" />
            <div className="newsletter__inner">
              <h2 className="newsletter__title" id="newsletter-title">
                {copy.newsletterTitle}
              </h2>
              <p className="newsletter__text">{copy.newsletterText}</p>
              <form className="newsletter__form" onSubmit={subscribe} noValidate>
                <label className="sr-only" htmlFor="garderobe-newsletter-email">
                  {copy.newsletterPlaceholder}
                </label>
                <input
                  id="garderobe-newsletter-email"
                  name="email"
                  type="email"
                  placeholder={copy.newsletterPlaceholder}
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <button className="btn btn--primary" type="submit">
                  {copy.newsletterButton}
                </button>
              </form>
              <p className="newsletter__note" role="status">
                {newsletterNote}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="sale" id="sale" aria-labelledby="sale-title">
        <div className="container">
          <div className="sale__grid">
            {saleCards.map((card) => (
              <article className="sale-card reveal" key={`sale-${card.id}`}>
                <div className="sale-card__media">
                  {card.comparePrice && card.comparePrice > card.price ? (
                    <span className="badge">SALE</span>
                  ) : null}
                  <Link to={href(`/product/${encodeURIComponent(card.slug || card.id)}`)}>
                    <img src={card.image} alt={card.name} loading="lazy" />
                  </Link>
                </div>
                <h3 className="sale-card__title">{card.name}</h3>
                <p className="price price--light">
                  <span>{priceLabel(card.price)}</span>
                  {card.comparePrice && card.comparePrice > card.price ? (
                    <del>{priceLabel(card.comparePrice)}</del>
                  ) : null}
                </p>
                {Number(card.rating) > 0 ? (
                  <span className="stars" aria-label={`Rated ${Number(card.rating)} out of 5`}>
                    <span className="stars__base" aria-hidden="true">★★★★★</span>
                    <span
                      className="stars__fill"
                      style={{ width: `${(Math.min(5, Number(card.rating)) / 5) * 100}%` }}
                      aria-hidden="true"
                    >
                      ★★★★★
                    </span>
                  </span>
                ) : null}
                <p className="sale-card__cat">{card.category}</p>
                <button
                  className="btn btn--cart"
                  type="button"
                  onClick={() =>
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
                    )
                  }
                >
                  {copy.pdpAddToCart}
                </button>
              </article>
            ))}

            <div className="sale__copy reveal">
              <p className="sale__kicker">{copy.saleKicker}</p>
              <h2 className="sale__title" id="sale-title">
                {copy.saleTitle}
              </h2>
              <p className="sale__text">{copy.saleText}</p>
              <Link className="btn btn--outline-light" to={href("/sale")}>
                {copy.saleCta}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default GarderobeHome;
