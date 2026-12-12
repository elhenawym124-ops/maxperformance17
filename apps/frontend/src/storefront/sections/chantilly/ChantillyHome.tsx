import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useChantillyCatalog, chLocalizedProductName, useChantillyCountdown } from "./chantillyHelpers";
import { ChantillyCard } from "./ChantillyCard";
import {
  CH_BANNER_IMAGE,
  CH_BLOG_POSTS,
  CH_CATEGORY_TILES,
  CH_FLASH_SALE,
  CH_FOLLOW_IMAGES,
  CH_HERO_SLIDES,
  CH_HOTSPOTS,
  CH_IG_IMAGES,
  CH_IG_TITLE,
  CH_IMAGE_TEXT_ONE,
  CH_IMAGE_TEXT_TWO,
  CH_LOOKBOOK,
  CH_PROMOS,
  CH_QUOTE,
  CH_SALE_BANNER,
  CH_TESTIMONIALS,
  CH_VIDEO,
  CH_VALUES,
  chPick,
} from "./chantillyData";
import "./chantilly.css";

const Arrow = ({ dir = "right" }: { dir?: "left" | "right" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
    {dir === "left" ? <path d="M14 5 7 12l7 7" /> : <path d="m10 5 7 7-7 7" />}
  </svg>
);

const FlashCountdown: React.FC<{ className?: string; locale: "en" | "ar" }> = ({ className, locale }) => {
  const { hours, minutes, seconds, days } = useChantillyCountdown();
  const pad = (value: number) => String(value).padStart(2, "0");
  const labels = locale === "ar"
    ? { day: "يوم", hour: "ساعة", min: "دقيقة", sec: "ثانية" }
    : { day: "Day", hour: "Hour", min: "Min", sec: "Sec" };
  return (
    <span className={`ch-flash-countdown ${className || ""}`} role="timer">
      {days > 0 ? <span><b>{pad(days)}</b><small>{labels.day}</small></span> : null}
      <span><b>{pad(hours)}</b><small>{labels.hour}</small></span>
      <span><b>{pad(minutes)}</b><small>{labels.min}</small></span>
      <span><b>{pad(seconds)}</b><small>{labels.sec}</small></span>
    </span>
  );
};

export const ChantillyHome: React.FC = () => {
  const { locale, products, price, href } = useChantillyCatalog();
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const heroTrackRef = useRef<HTMLDivElement>(null);
  const trendingRef = useRef<HTMLDivElement>(null);
  const [lookActive, setLookActive] = useState(0);
  const [testimonial, setTestimonial] = useState(0);
  const [hotspot, setHotspot] = useState<number | null>(null);
  const [valueActive, setValueActive] = useState(0);
  const valueRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      setSlide((current) => (current + 1) % CH_HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused]);

  useEffect(() => {
    if (!valueRefs.current.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const index = Number((entry.target as HTMLElement).dataset['index'] || 0);
            setValueActive(index);
          }
        });
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: 0 },
    );
    valueRefs.current.forEach((element) => element && observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const trending = products.slice(0, 20);
  const lookPicks = useMemo(
    () => CH_LOOKBOOK.picks
      .map((id) => products.find((product) => String(product.id) === id || String(product.slug) === id))
      .filter((product): product is NonNullable<typeof product> => Boolean(product)),
    [products],
  );
  const lookProduct = lookPicks[lookActive % Math.max(1, lookPicks.length)] || products[0];
  const currentTestimonial = CH_TESTIMONIALS[testimonial] ?? CH_TESTIMONIALS[0]!;
  const nextSlide = (direction: number) => {
    setSlide((current) => (current + direction + CH_HERO_SLIDES.length) % CH_HERO_SLIDES.length);
  };
  const scrollRail = (element: HTMLDivElement | null, direction: number) => {
    if (!element) return;
    const card = element.querySelector<HTMLElement>(".ch-card");
    const amount = card ? card.offsetWidth + 20 : element.clientWidth * 0.75;
    element.scrollBy({ left: amount * direction, behavior: "smooth" });
  };

  return (
    <div className="ch-theme ch-home" dir={locale === "ar" ? "rtl" : "ltr"}>
      <section
        className="ch-hero"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        aria-roledescription="carousel"
      >
        <div className="ch-hero__track" ref={heroTrackRef}>
          {CH_HERO_SLIDES.map((item, index) => (
            <div className={`ch-hero__slide${slide === index ? " is-active" : ""}`} key={item.title.en} aria-hidden={slide !== index}>
              <img className="ch-hero__image" src={item.image} alt="" loading={index === 0 ? "eager" : "lazy"} />
              <div className="ch-hero__shade" />
              <div className="ch-hero__content">
                <p className="ch-eyebrow">{chPick(item.eyebrow, locale)}</p>
                <h1 className="ch-hero__title">{chPick(item.title, locale)}</h1>
                {item.secondaryCta ? (
                  <div className="ch-hero__actions">
                    <Link to={href(item.ctaTo)} className="ch-btn ch-btn--light">{chPick(item.cta, locale)}</Link>
                    <Link to={href(item.secondaryCta.firstTo)} className="ch-btn ch-btn--light">{chPick(item.secondaryCta.first, locale)}</Link>
                    <Link to={href(item.secondaryCta.secondTo)} className="ch-btn ch-btn--light">{chPick(item.secondaryCta.second, locale)}</Link>
                  </div>
                ) : (
                  <Link to={href(item.ctaTo)} className="ch-btn ch-btn--light">{chPick(item.cta, locale)}</Link>
                )}
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="ch-hero__nav ch-hero__nav--prev" aria-label="Previous slide" onClick={() => nextSlide(-1)}><Arrow dir="left" /></button>
        <button type="button" className="ch-hero__nav ch-hero__nav--next" aria-label="Next slide" onClick={() => nextSlide(1)}><Arrow /></button>
        <div className="ch-hero__dots">
          {CH_HERO_SLIDES.map((item, index) => (
            <button
              key={`dot-${item.title.en}`}
              type="button"
              className={slide === index ? "is-active" : ""}
              aria-label={`Slide ${index + 1}`}
              onClick={() => setSlide(index)}
            />
          ))}
        </div>
      </section>

      <section className="ch-quote ch-container">
        <p className="ch-eyebrow">{chPick(CH_QUOTE.eyebrow, locale)}</p>
        <h2>{chPick(CH_QUOTE.quote, locale)}</h2>
      </section>

      <section className="ch-categories ch-container--wide">
        {CH_CATEGORY_TILES.map((tile) => (
          <Link key={tile.id} to={href(tile.to)} className="ch-category">
            <img src={tile.image} alt={locale === "ar" ? tile.nameAr : tile.name} loading="lazy" />
            <div className="ch-category__shade" />
            <div className="ch-category__content">
              <h3>{locale === "ar" ? tile.nameAr : tile.name}</h3>
              <span>{chPick(tile.cta, locale)}</span>
            </div>
          </Link>
        ))}
      </section>

      <section className="ch-flash-bar ch-container--wide">
        <h2>
          <strong>{chPick(CH_FLASH_SALE.strong, locale)}</strong>
          {chPick(CH_FLASH_SALE.rest, locale)}
        </h2>
        <FlashCountdown locale={locale} />
        <Link to={href(CH_FLASH_SALE.to)} className="ch-btn ch-btn--dark">{chPick(CH_FLASH_SALE.cta, locale)}</Link>
      </section>

      <section className="ch-video">
        <video autoPlay muted loop playsInline poster={CH_VIDEO.poster} preload="metadata">
          <source src={CH_VIDEO.video} type="video/mp4" />
        </video>
        <div className="ch-video__shade" />
        <div className="ch-video__content ch-container">
          <p className="ch-eyebrow">{chPick(CH_VIDEO.eyebrow, locale)}</p>
          <h2>{chPick(CH_VIDEO.title, locale)}</h2>
          <p>{chPick(CH_VIDEO.text, locale)}</p>
        </div>
      </section>

      <section className="ch-trending ch-container--wide">
        <div className="ch-section-head">
          <button type="button" className="ch-round-btn" aria-label="Previous products" onClick={() => scrollRail(trendingRef.current, -1)}><Arrow dir="left" /></button>
          <h2><Link to={href("/shop")}>{locale === "ar" ? "ستايلات رائجة" : "Trending Styles"}</Link></h2>
          <button type="button" className="ch-round-btn" aria-label="Next products" onClick={() => scrollRail(trendingRef.current, 1)}><Arrow /></button>
        </div>
        <div className="ch-rail ch-rail--products" ref={trendingRef}>
          {trending.map((product) => (
            <ChantillyCard key={product.id} product={product} locale={locale} price={price} href={href} />
          ))}
        </div>
      </section>

      <section className="ch-full-banner">
        <Link to={href("/shop?category=swim-tops")} aria-label={locale === "ar" ? "تسوقي ملابس السباحة" : "Shop swimwear"}>
          <img src={CH_BANNER_IMAGE} alt="" loading="lazy" />
        </Link>
      </section>

      <section className="ch-ig-title ch-container">
        <p className="ch-eyebrow">{chPick(CH_IG_TITLE.eyebrow, locale)}</p>
        <h2>{chPick(CH_IG_TITLE.title, locale)}</h2>
      </section>

      <section className="ch-insta-grid ch-container--wide">
        {CH_IG_IMAGES.map((image, index) => (
          <a key={image} href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label={`Instagram image ${index + 1}`}>
            <img src={image} alt="" loading="lazy" />
          </a>
        ))}
      </section>

      <section className="ch-lookbook">
        <img className="ch-lookbook__bg" src={CH_LOOKBOOK.image} alt="" loading="lazy" />
        <div className="ch-lookbook__shade" />
        <div className="ch-lookbook__content ch-container">
          <p className="ch-eyebrow">{chPick(CH_LOOKBOOK.eyebrow, locale)}</p>
          <h2>{chPick(CH_LOOKBOOK.title, locale)}</h2>
          <p>{chPick(CH_LOOKBOOK.subtitle, locale)}</p>
        </div>
        <div className="ch-lookbook__nav">
          <button type="button" className="ch-square-btn" aria-label="Previous look" onClick={() => setLookActive((current) => (current - 1 + lookPicks.length) % Math.max(1, lookPicks.length))}><Arrow dir="left" /></button>
          <button type="button" className="ch-square-btn" aria-label="Next look" onClick={() => setLookActive((current) => (current + 1) % Math.max(1, lookPicks.length))}><Arrow /></button>
        </div>
        {lookProduct ? (
          <Link to={href(`/product/${encodeURIComponent(lookProduct.slug || lookProduct.id)}`)} className="ch-polaroid">
            <img src={lookProduct.images?.[0]} alt={chLocalizedProductName(lookProduct, locale)} loading="lazy" />
            <p className="ch-polaroid__name">{chLocalizedProductName(lookProduct, locale)}</p>
            <p className="ch-polaroid__price">
              {Number(lookProduct.comparePrice) > Number(lookProduct.price) ? (
                <>
                  <span>{locale === "ar" ? "من " : "From "}{price(lookProduct.price)}</span>
                  <del>{price(lookProduct.comparePrice)}</del>
                </>
              ) : (
                <span>{locale === "ar" ? "من " : "From "}{price(lookProduct.price)}</span>
              )}
              {Boolean((lookProduct as any).chPreOrder) ? <em>{locale === "ar" ? "طلب مسبق" : "Pre-order"}</em> : null}
            </p>
            <div className="ch-polaroid__swatches">
              {(lookProduct as any).chColors?.slice(0, 4).map((color: any) => (
                <span key={color.name} className="ch-swatch ch-swatch--small" style={{ background: color.hex, backgroundImage: color.image ? `url(${color.image})` : undefined }} />
              ))}
              {(lookProduct as any).chMoreColors > 0 ? <small>+ {(lookProduct as any).chMoreColors}</small> : null}
            </div>
          </Link>
        ) : null}
      </section>

      <section className="ch-image-text ch-container">
        <div className="ch-image-text__copy">
          <p className="ch-eyebrow">{chPick(CH_IMAGE_TEXT_ONE.eyebrow, locale)}</p>
          <h2>{chPick(CH_IMAGE_TEXT_ONE.title, locale)}</h2>
          <p>{chPick(CH_IMAGE_TEXT_ONE.text, locale)}</p>
          <Link to={href(CH_IMAGE_TEXT_ONE.to)} className="ch-btn ch-btn--dark">{chPick(CH_IMAGE_TEXT_ONE.cta, locale)}</Link>
        </div>
        <div className="ch-image-text__media">
          <img className="ch-image-text__main" src={CH_IMAGE_TEXT_ONE.main} alt="" loading="lazy" />
          <img className="ch-image-text__sub" src={CH_IMAGE_TEXT_ONE.secondary} alt="" loading="lazy" />
        </div>
      </section>

      <section className="ch-image-text ch-image-text--reverse ch-container">
        <div className="ch-image-text__media">
          <img className="ch-image-text__main" src={CH_IMAGE_TEXT_TWO.main} alt="" loading="lazy" />
          <img className="ch-image-text__sub" src={CH_IMAGE_TEXT_TWO.secondary} alt="" loading="lazy" />
        </div>
        <div className="ch-image-text__copy">
          <p className="ch-eyebrow">{chPick(CH_IMAGE_TEXT_TWO.eyebrow, locale)}</p>
          <h2>{chPick(CH_IMAGE_TEXT_TWO.title, locale)}</h2>
          <p>{chPick(CH_IMAGE_TEXT_TWO.text, locale)}</p>
          <Link to={href(CH_IMAGE_TEXT_TWO.to)} className="ch-btn ch-btn--dark">{chPick(CH_IMAGE_TEXT_TWO.cta, locale)}</Link>
        </div>
      </section>

      <section className="ch-sale-banner">
        <img src={CH_SALE_BANNER.image} alt="" loading="lazy" />
        <div className="ch-sale-banner__shade" />
        <div className="ch-sale-banner__content">
          <p className="ch-eyebrow">{chPick(CH_SALE_BANNER.eyebrow, locale)}</p>
          <h2>{chPick(CH_SALE_BANNER.title, locale)}</h2>
          <FlashCountdown locale={locale} />
          <Link to={href(CH_SALE_BANNER.to)} className="ch-btn ch-btn--light">{chPick(CH_SALE_BANNER.cta, locale)}</Link>
        </div>
      </section>

      <section className="ch-testimonials ch-container--wide">
        <div className="ch-testimonials__copy">
          <span className="ch-stars ch-stars--large" aria-hidden="true">★★★★★</span>
          <blockquote>“{chPick(currentTestimonial.quote, locale)}”</blockquote>
          <p>{chPick(currentTestimonial.author, locale)}</p>
          <div className="ch-testimonials__nav">
            <button type="button" className="ch-round-btn" aria-label="Previous testimonial" onClick={() => setTestimonial((current) => (current - 1 + CH_TESTIMONIALS.length) % CH_TESTIMONIALS.length)}><Arrow dir="left" /></button>
            <button type="button" className="ch-round-btn" aria-label="Next testimonial" onClick={() => setTestimonial((current) => (current + 1) % CH_TESTIMONIALS.length)}><Arrow /></button>
          </div>
        </div>
        <div className="ch-testimonials__media">
          <img src={currentTestimonial.image} alt="" loading="lazy" />
          <Link to={href(currentTestimonial.href)}>{chPick(currentTestimonial.caption, locale)}</Link>
        </div>
      </section>

      <section className="ch-hotspots">
        <img src={CH_HOTSPOTS.image} alt="" loading="lazy" />
        <div className="ch-hotspots__shade" />
        <div className="ch-hotspots__content ch-container">
          <p className="ch-eyebrow">{chPick(CH_HOTSPOTS.eyebrow, locale)}</p>
          <h2>{chPick(CH_HOTSPOTS.title, locale)}</h2>
          <p>{chPick(CH_HOTSPOTS.text, locale)}</p>
          <Link to={href("/shop")} className="ch-btn ch-btn--light">{chPick(CH_HOTSPOTS.cta, locale)}</Link>
        </div>
        {CH_HOTSPOTS.points.map((point, index) => (
          <div className="ch-hotspot" key={point.title.en} style={{ left: point.x, top: point.y }}>
            <button
              type="button"
              className="ch-hotspot__button"
              aria-label={chPick(point.title, locale)}
              aria-expanded={hotspot === index}
              onClick={() => setHotspot(hotspot === index ? null : index)}
            >
              +
            </button>
            {hotspot === index ? (
              <div className="ch-hotspot__pop">
                <p>{chPick(point.title, locale)}</p>
                <span>{chPick(point.text, locale)}</span>
              </div>
            ) : null}
          </div>
        ))}
      </section>

      <section className="ch-promos ch-container--wide">
        {CH_PROMOS.map((promo) => (
          <Link key={promo.title.en} to={href(promo.to)} className="ch-promo">
            <img src={promo.image} alt={chPick(promo.title, locale)} loading="lazy" />
            <h2>{chPick(promo.title, locale)}</h2>
            <p><strong>{chPick(promo.line1, locale)}</strong><span>{chPick(promo.line2, locale)}</span></p>
          </Link>
        ))}
      </section>

      <section className="ch-values ch-container">
        <div className="ch-values__images">
          {CH_VALUES.map((value, index) => (
            <figure
              key={value.title.en}
              data-index={index}
              ref={(element) => { valueRefs.current[index] = element; }}
              className={valueActive === index ? "is-active" : ""}
            >
              <img src={value.image} alt="" loading="lazy" />
              <figcaption>
                <p className="ch-eyebrow">{locale === "ar" ? "قيمنا" : "Our Values"}</p>
                <h2>{chPick(value.title, locale)}</h2>
                <p><strong>{chPick(value.bold, locale)}</strong></p>
                <p>{chPick(value.text, locale)}</p>
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="ch-values__copy">
          <p className="ch-eyebrow">{locale === "ar" ? "قيمنا" : "Our Values"}</p>
          <div className="ch-values__sticky">
            {CH_VALUES.map((value, index) => (
              <div key={value.title.en} className={`ch-values__item${valueActive === index ? " is-active" : ""}`} aria-hidden={valueActive !== index}>
                <h2>{chPick(value.title, locale)}</h2>
                <p className="ch-values__bold">{chPick(value.bold, locale)}</p>
                <p>{chPick(value.text, locale)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ch-blog ch-container--wide">
        <h2>{locale === "ar" ? "المدونة" : "Blog posts"}</h2>
        <div className="ch-blog__grid">
          {CH_BLOG_POSTS.map((post) => (
            <article key={post.title.en}>
              <Link to={href(post.to)}>
                <img src={post.image} alt={chPick(post.title, locale)} loading="lazy" />
              </Link>
              <h3><Link to={href(post.to)}>{chPick(post.title, locale)}</Link></h3>
              <p className="ch-blog__meta">{chPick(post.date, locale)} — {chPick(post.author, locale)}</p>
              <p>{chPick(post.excerpt, locale)}</p>
              <Link to={href(post.to)} className="ch-link">{locale === "ar" ? "اقرئي المزيد" : "READ MORE"}</Link>
            </article>
          ))}
        </div>
      </section>

      <section className="ch-follow">
        {CH_FOLLOW_IMAGES.map((image, index) => (
          <a key={image} href="https://www.instagram.com/" target="_blank" rel="noreferrer" className="ch-follow__item">
            <img src={image} alt="" loading="lazy" />
            {index === 0 ? (
              <span className="ch-follow__overlay">
                <b>@bestswimwear</b>
                <em>{locale === "ar" ? "تابعينا" : "FOLLOW US"}</em>
              </span>
            ) : null}
          </a>
        ))}
      </section>
    </div>
  );
};

export default ChantillyHome;
