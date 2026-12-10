import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { buildStorefrontPath } from "../../utils/paths";
import { OceanwpStoreCard } from "./OceanwpStoreCard";
import { Icon } from "./OceanwpStoreIcon";
import { OWS_BLOG_POSTS, OWS_COLLECTIONS, OWS_COPY, OWS_MEDIA, type OwsLocale } from "./oceanwpStoreData";
import { useOwsCatalog } from "./oceanwpStoreHelpers";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

const SectionHead: React.FC<{ ghost: string; title: string }> = ({ ghost, title }) => (
  <div className="section-head reveal is-visible">
    <h2 className="section-head__ghost">{ghost}</h2>
    <p className="section-head__title">{title}</p>
  </div>
);

export const OceanwpStoreHome: React.FC = () => {
  const location = useLocation();
  const { isPreview, locale, currency, bestSelling, newArrivals, products } = useOwsCatalog();
  const copy = OWS_COPY[locale as OwsLocale];
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error" | "">("");

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const submitNewsletter = (event: React.FormEvent) => {
    event.preventDefault();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!validEmail) {
      setMessage(copy.newsletter.invalid);
      setMessageTone("error");
      return;
    }
    if (!consent) {
      setMessage(copy.newsletter.consentRequired);
      setMessageTone("error");
      return;
    }
    setMessage(copy.newsletter.success);
    setMessageTone("success");
    setEmail("");
    setConsent(false);
  };

  const blogPosts = isPreview ? OWS_BLOG_POSTS : OWS_BLOG_POSTS;

  return (
    <div className="ows-theme ows-home" dir={locale === "ar" ? "rtl" : "ltr"}>
      <section className="hero">
        <div
          className="hero__bg"
          style={{ backgroundImage: `url(${OWS_MEDIA}/misc/hero.jpg)` }}
          aria-hidden="true"
        />
        <div className="hero__overlay" aria-hidden="true" />
        <div className="container">
          <div className="hero__content">
            <span className="hero__kicker">{copy.hero.eyebrow}</span>
            <h1 className="hero__title">{copy.hero.title}</h1>
            <p className="hero__text">{copy.hero.text}</p>
            <Link className="btn hero__btn" to={href("/shop")}>
              {copy.hero.cta}
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHead ghost={copy.bestSelling.ghost} title={copy.bestSelling.title} />
          <ul className="products reveal is-visible">
            {bestSelling.map((product) => (
              <OceanwpStoreCard
                key={product.id}
                product={product}
                locale={locale as OwsLocale}
                isPreview={isPreview}
                currency={currency}
              />
            ))}
          </ul>
        </div>
      </section>

      <section className="promo-banner">
        <div
          className="promo-banner__bg"
          style={{ backgroundImage: `url(${OWS_MEDIA}/misc/summer-banner.jpg)` }}
          aria-hidden="true"
        />
        <div className="promo-banner__overlay" aria-hidden="true" />
        <div className="container">
          <div className="promo-banner__content">
            <p className="promo-banner__eyebrow">{copy.summer.eyebrow}</p>
            <h2 className="promo-banner__title">{copy.summer.title}</h2>
            <p className="promo-banner__text">{copy.summer.text}</p>
            <Link className="btn promo-banner__btn" to={href("/shop")}>
              {copy.summer.cta}
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHead ghost={copy.newArrivals.ghost} title={copy.newArrivals.title} />
          <ul className="products reveal is-visible">
            {newArrivals.map((product) => (
              <OceanwpStoreCard
                key={product.id}
                product={product}
                locale={locale as OwsLocale}
                isPreview={isPreview}
                currency={currency}
              />
            ))}
          </ul>
        </div>
      </section>

      <section className="newsletter">
        <div className="container newsletter__inner">
          <h2 className="newsletter__title">{copy.newsletter.title}</h2>
          <div className="newsletter__form-wrap">
            <form className="newsletter-form" noValidate onSubmit={submitNewsletter}>
              <div className="newsletter-input-row">
                <label className="screen-reader-text" htmlFor="ows-newsletter-email">
                  {copy.newsletter.placeholder}
                </label>
                <input
                  id="ows-newsletter-email"
                  type="email"
                  name="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={copy.newsletter.placeholder}
                  autoComplete="email"
                />
                <button type="submit">{copy.newsletter.button}</button>
              </div>
              <label className="newsletter-consent">
                <input
                  type="checkbox"
                  name="gdpr"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                {copy.newsletter.consent}
              </label>
              {message ? (
                <p className={`newsletter-message is-visible ${messageTone}`.trim()} role="status">
                  {message}
                </p>
              ) : null}
            </form>
          </div>
        </div>
      </section>

      <section className="collections" aria-label={copy.footer.store}>
        {OWS_COLLECTIONS.map((collection) => (
          <Link
            key={collection.key}
            className={`collection collection--${collection.key} reveal is-visible`}
            to={href(collection.link)}
          >
            <div className="collection__top">
              <p className="collection__eyebrow">{locale === "ar" ? collection.eyebrow.ar : collection.eyebrow.en}</p>
              <h2 className="collection__title">{locale === "ar" ? collection.title.ar : collection.title.en}</h2>
            </div>
            <div className="collection__spacer" />
            <p className="collection__price">{locale === "ar" ? collection.price.ar : collection.price.en}</p>
            <span className="collection__btn">{locale === "ar" ? collection.cta.ar : collection.cta.en}</span>
          </Link>
        ))}
      </section>

      <section className="section">
        <div className="container">
          <SectionHead ghost={copy.news.ghost} title={copy.news.title} />
          <div className="blog-grid reveal is-visible">
            {blogPosts.map((post) => (
              <article className="post-card reveal is-visible" key={post.title.en}>
                <Link className="post-media" to={href("/shop")}>
                  <img src={post.image} alt={locale === "ar" ? post.title.ar : post.title.en} width={300} height={151} loading="lazy" />
                  <span className="post-overlay">
                    <span>{copy.news.readMore}</span>
                  </span>
                </Link>
                <div className="post-body">
                  <h3 className="post-title">
                    <Link to={href("/shop")}>{locale === "ar" ? post.title.ar : post.title.en}</Link>
                  </h3>
                  <p className="post-excerpt">{locale === "ar" ? post.excerpt.ar : post.excerpt.en}</p>
                </div>
                <div className="post-meta">
                  <Icon name="folder" />
                  <span>{locale === "ar" ? post.categories.ar : post.categories.en}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="container">
        <div className="services reveal is-visible">
          <div className="service">
            <Icon name="globe" />
            <h3 className="service__title">{copy.features.freeShipping}</h3>
          </div>
          <div className="service">
            <Icon name="return" />
            <h3 className="service__title">{copy.features.returns}</h3>
          </div>
          <div className="service">
            <Icon name="support" />
            <h3 className="service__title">{copy.features.support}</h3>
          </div>
        </div>
      </div>

      {products.length === 0 && !isPreview ? (
        <div className="container ows-empty-note">
          <p>{locale === "ar" ? "لا توجد منتجات لعرضها بعد." : "No products to display yet."}</p>
        </div>
      ) : null}
    </div>
  );
};

export default OceanwpStoreHome;
