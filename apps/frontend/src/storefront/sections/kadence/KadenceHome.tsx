import React, { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { KADENCE_PREVIEW_PRODUCTS } from "../../preview/kadencePreviewData";
import type { Product } from "../../hooks/useProducts";
import { KadenceCard } from "./KadenceCard";
import {
  KD_CRAFT_GALLERY,
  KD_MEDIA,
  KD_REVIEWS,
  KD_STORIES,
  KD_TEAM,
  kdPick,
} from "./kadenceData";
import "./kadence.css";

const Star = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path d="m10 1.6 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L10 1.6Z" />
  </svg>
);

export const KadenceHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { locale } = useStorefrontLocale("ar");
  const isAr = locale !== "en";
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });
  const source: Product[] = isPreview ? KADENCE_PREVIEW_PRODUCTS : liveProducts || [];
  const featured = useMemo(() => source.slice(0, 3), [source]);
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const [email, setEmail] = useState("");
  const [toast, setToast] = useState("");

  const submitNewsletter = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setToast(isAr ? "تم تسجيل بريدك — هنبعتلك أول إصدار." : "You are on the list — we will send the next release.");
    setEmail("");
    window.setTimeout(() => setToast(""), 4200);
  };

  const heroTitle = isAr ? (
    <>
      كلاسيكي وخالد
      <br />
      منتجات جلدية
    </>
  ) : (
    <>
      CLASSIC &amp; TIMELESS
      <br />
      LEATHER GOODS
    </>
  );

  return (
    <div className="kd-theme kd-home" dir={isAr ? "rtl" : "ltr"}>
      <section className="kd-hero">
        <video
          className="kd-hero__media"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster={`${KD_MEDIA}/hero-bg.webp`}
        >
          <source src={`${KD_MEDIA}/hero.mp4`} type="video/mp4" />
        </video>
        <div className="kd-hero__overlay" />
        <div className="kd-container kd-hero__content">
          <img className="kd-hero__icon" src={`${KD_MEDIA}/icon-white.png`} alt="" />
          <h1 className="kd-hero__title">{heroTitle}</h1>
        </div>
      </section>

      <div className="kd-texture-strip" aria-hidden="true" />

      <section className="kd-quote">
        <div className="kd-container kd-quote__inner">
          <h2>
            {isAr ? (
              <>«يُعرَف الإنسان بحُسنِ صنعَةِ يديه»</>
            ) : (
              <>“You must judge a Man by the work of his hands.”</>
            )}
          </h2>
        </div>
      </section>

      <section className="kd-featured">
        <div className="kd-container kd-featured__grid">
          <div className="kd-featured__copy">
            <h2>{isAr ? "منتجات مختارة" : "Featured Products"}</h2>
            <p>
              {isAr
                ? "قطع جلدية مختارة بعناية، مصنوعة يدويًا لتبقى معك سنوات. كل تفصيلة لها سبب، وكل خامة تم اختيارها قبل القص."
                : "A tight edit of leather pieces, handmade to stay with you for years. Every detail has a reason and every hide is chosen before the cut."}
            </p>
            <Link className="kd-btn kd-btn--brown" to={href("/shop")}>
              {isAr ? "شاهد الكل" : "View All"}
            </Link>
          </div>
          <div className="kd-featured__rail">
            <div className="kd-products-grid kd-products-grid--3">
              {featured.map((product) => (
                <KadenceCard key={product.id} product={product} currency={currency} locale={locale} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="kd-process">
        <div className="kd-process__copy">
          <h2>
            {isAr ? (
              <>
                دقيق
                <br />
                مُتقن
                <br />
                بلا حدود
              </>
            ) : (
              <>
                Tedious
                <br />
                Detailed
                <br />
                Immaculate
              </>
            )}
          </h2>
          <Link className="kd-btn kd-btn--light" to={href("/about")}>
            {isAr ? "رحلتنا" : "Our Process"}
          </Link>
        </div>
        <div className="kd-process__gallery" aria-label={isAr ? "صور من الورشة" : "Workshop gallery"}>
          <div className="kd-process__track">
            {[...KD_CRAFT_GALLERY, ...KD_CRAFT_GALLERY].map((image, index) => (
              <img key={`${image}-${index}`} src={image} alt="" loading={index < 4 ? "eager" : "lazy"} />
            ))}
          </div>
        </div>
      </section>

      <section className="kd-team-heading">
        <div className="kd-container">
          <h2>{isAr ? "والفريق المسؤول" : "And the team responsible"}</h2>
          <p>{isAr ? "مشغولون بالعمل حتى عن الصور. هذه طبيعتها." : "Too hard at work even for a picture. Typical."}</p>
        </div>
      </section>

      <section className="kd-team">
        <div className="kd-container kd-team__grid">
          {KD_TEAM.map((member) => (
            <article key={member.name} className="kd-team__member">
              <img src={member.image} alt={member.name} loading="lazy" />
              <h3>{member.name}</h3>
              <h4>{kdPick(member.role, locale)}</h4>
            </article>
          ))}
        </div>
      </section>

      {KD_STORIES.map((story) => (
        <section className={`kd-story${story.imageFirst ? "" : " kd-story--reverse"}`} key={story.key}>
          <div className="kd-story__media" style={{ backgroundImage: `url(${story.image})` }} role="img" aria-label={kdPick(story.title, locale)} />
          <div className="kd-story__copy">
            <span className="kd-story__rule" aria-hidden="true" />
            <h2>{kdPick(story.title, locale)}</h2>
            <p>{kdPick(story.text, locale)}</p>
            <Link className="kd-btn kd-btn--brown" to={href(story.href)}>
              {isAr ? "شوف المنتج" : "View Product"}
            </Link>
          </div>
        </section>
      ))}

      <section className="kd-testimonials">
        <div className="kd-container">
          <h2>{isAr ? "شغل نفتخر بيه." : "We do good work."}</h2>
          <div className="kd-testimonials__grid">
            {KD_REVIEWS.map((review) => (
              <figure key={review.name} className="kd-testimonial">
                <div className="kd-stars" aria-label={isAr ? "5 من 5" : "5 out of 5"}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Star key={index} />
                  ))}
                </div>
                <blockquote>{kdPick(review.quote, locale)}</blockquote>
                <figcaption>{review.name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="kd-newsletter">
        <div className="kd-newsletter__texture" aria-hidden="true" />
        <div className="kd-newsletter__panel">
          <div className="kd-newsletter__inner">
            <h2>{isAr ? "كن أول من يعرف عند إصدار مجموعة جديدة." : "Be the first to know when a new collection is released."}</h2>
            <p>
              {isAr
                ? "مش بنبعت رسائل كتير. إحنا مشغولين في الورشة بنعمل حاجات تستحق الانتظار."
                : "We are too busy making beautiful products to send you noise. Only the pieces worth waiting for."}
            </p>
            <form onSubmit={submitNewsletter}>
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={isAr ? "البريد الإلكتروني" : "Email Address"}
                aria-label={isAr ? "البريد الإلكتروني" : "Email Address"}
              />
              <button type="submit">{isAr ? "اشترك" : "Subscribe"}</button>
            </form>
            {toast ? <p className="kd-newsletter__toast">{toast}</p> : null}
          </div>
        </div>
      </section>

      <section className="kd-made">
        <div className="kd-container kd-made__inner">
          <h2>{isAr ? "صناعة يدوية" : "Made by hand"}</h2>
          <h2>{isAr ? "خامات طبيعية" : "Organic materials"}</h2>
        </div>
      </section>

    </div>
  );
};

export default KadenceHome;
