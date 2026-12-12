import React, { useEffect, useMemo, useState } from "react";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import type { Product } from "../../hooks/useProducts";
import {
  BY_COLLECTIONS,
  BY_HERO_SLIDES,
  BY_PRODUCTS,
  byPick,
} from "./beyoursData";
import { BeyoursCard } from "./BeyoursCard";
import { BeyoursQuiz } from "./BeyoursQuiz";
import {
  BeyoursBrandStory,
  BeyoursBuildSet,
  BeyoursComparison,
  BeyoursFeaturedProduct,
  BeyoursPromises,
} from "./BeyoursHomeSections";
import {
  BeyoursCommunity,
  BeyoursCuratedSets,
  BeyoursIconStrip,
  BeyoursMap,
  BeyoursNature,
  BeyoursNewsletter,
  BeyoursPhotography,
  BeyoursQuickClassic,
  BeyoursReveal,
  BeyoursShopByCollection,
  BeyoursTestimonials,
} from "./BeyoursHomeSocial";
import { BeyoursUgc } from "./BeyoursProductStory";
import { ByEllipse, ByIcon, useByHref, useByLocale } from "./beyoursShared";
import { useBeyoursCatalog } from "./useBeyoursCatalog";
import "./beyours.css";

const COLOUR_SHADES = [
  { name: { ar: "بورسلين", en: "Porcelain" }, image: "/assets/themes/tpl-033-skincare-derme-editorial/media/color-fan-porcelain.jpg" },
  { name: { ar: "رملي", en: "Sand" }, image: "/assets/themes/tpl-033-skincare-derme-editorial/media/color-fan-sand.jpg" },
  { name: { ar: "عنبري", en: "Amber" }, image: "/assets/themes/tpl-033-skincare-derme-editorial/media/color-fan-amber.jpg" },
  { name: { ar: "بني داكن", en: "Umber" }, image: "/assets/themes/tpl-033-skincare-derme-editorial/media/color-fan-umber.jpg" },
];

export const BeyoursHome: React.FC = () => {
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const href = useByHref();
  const { settings } = useStorefrontSettings();
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const { withData } = useBeyoursCatalog(48);
  const [slide, setSlide] = useState(0);
  const [shade, setShade] = useState<number | null>(null);
  const [tab, setTab] = useState<"all" | "cleanse" | "treat" | "protect">("all");
  const [quizOpen, setQuizOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setSlide((value) => (value + 1) % BY_HERO_SLIDES.length), 7000);
    return () => window.clearInterval(timer);
  }, []);

  const featured = useMemo(() => {
    const wanted = ["glow-drops", "the-vitamin-c-serum", "calming-serum"];
    const picked = wanted
      .map((slug) => withData.find(({ product }) => (product.slug || product.id) === slug))
      .filter(Boolean) as Array<{ product: Product; data: (typeof BY_PRODUCTS)[number] | undefined }>;
    if (picked.length >= 3) return picked.slice(0, 3);
    const extras = withData.filter(({ product }) => !picked.some(({ product: chosen }) => chosen.id === product.id));
    return [...picked, ...extras].slice(0, 3);
  }, [withData]);

  const bestsellers = useMemo(() => {
    const source = withData.filter(({ data }) => (tab === "all" ? true : data?.category === tab));
    return source.slice(0, 8);
  }, [withData, tab]);

  const current = BY_HERO_SLIDES[slide] || BY_HERO_SLIDES[0]!;
  const nextSlide = BY_HERO_SLIDES[(slide + 1) % BY_HERO_SLIDES.length] || BY_HERO_SLIDES[0]!;

  return (
    <div className="by-theme by-home" dir={isAr ? "rtl" : "ltr"}>
      <section className="by-hero" aria-label={isAr ? "الواجهة" : "Hero"}>
        {BY_HERO_SLIDES.map((item, index) => (
          <div className={`by-hero__slide ${index === slide ? "is-active" : ""}`} key={item.image}>
            <img src={item.image} alt="" />
          </div>
        ))}
        <div className="by-hero__shade" />
        <div className="by-hero__content">
          <span className="by-hero__eyebrow">{byPick(current.eyebrow, locale)}</span>
          <h1 className="by-hero__title">{byPick(current.title, locale)}</h1>
          <div className="by-hero__meta">
            <a className="by-btn by-btn--lime" href={href("/shop")}>
              {byPick(current.cta, locale)}
              <ByIcon name="arrow" size={16} />
            </a>
            <span className="by-hero__kicker">{byPick(current.kicker, locale)}</span>
          </div>
        </div>
        <div className="by-hero__next">
          <span>{isAr ? "التالي" : "UP NEXT"}</span>
          <strong>{byPick(nextSlide.title, locale)}</strong>
          <button type="button" onClick={() => setSlide((value) => (value + 1) % BY_HERO_SLIDES.length)} aria-label={isAr ? "الشريحة التالية" : "Next slide"}>
            <ByIcon name="arrow" size={16} />
          </button>
        </div>
        <div className="by-hero__dots">
          {BY_HERO_SLIDES.map((item, index) => (
            <button
              type="button"
              key={item.image}
              className={index === slide ? "is-active" : ""}
              onClick={() => setSlide(index)}
              aria-label={isAr ? `الشريحة ${index + 1}` : `Slide ${index + 1}`}
            />
          ))}
        </div>
      </section>

      <section className="by-section by-new-arrivals">
        <div className="by-shell">
          <div className="by-section__head by-section__head--title">
            <h2 className="by-display">{isAr ? "وصل حديثاً" : "NEW ARRIVALS"}</h2>
            <a className="by-textlink" href={href("/shop")}>
              {isAr ? "تسوّقي الكل" : "Shop all"} <ByIcon name="arrow" size={15} />
            </a>
          </div>
          <div className="by-grid by-grid--3">
            {featured.map(({ product, data }, index) => (
              <BeyoursCard
                key={product.id}
                product={product}
                data={data}
                currency={currency}
                locale={locale}
                variant="spec"
                index={index}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="by-statement">
        <img src="/assets/themes/tpl-033-skincare-derme-editorial/media/statement.jpg" alt="" loading="lazy" />
        <div className="by-statement__overlay" />
        <div className="by-statement__copy">
          <h2>
            <span>{isAr ? "البشرة أولاً." : "SKIN FIRST."}</span>
            <span>{isAr ? "المكياج ثانياً." : "MAKE-UP SECOND."}</span>
            <span className="by-statement__sub">{isAr ? "تركيبات تقوم بالعمل الهادئ." : "FORMULAS THAT DO THE QUIET WORK."}</span>
          </h2>
        </div>
      </section>

      <section className="by-section by-colorfan">
        <div className="by-shell">
          <div className="by-colorfan__title">
            <h2 className="by-display">
              {isAr ? (
                <>تركيبة واحدة، <span className="by-ellipse-wrap">لكل درجة<ByEllipse /></span></>
              ) : (
                <>ONE FORMULA, <span className="by-ellipse-wrap">EVERY TONE<ByEllipse /></span></>
              )}
            </h2>
            <p>{isAr ? "مُختبرة على درجات بشرة مختلفة" : "Tested across skin tones"}</p>
          </div>
          <div className="by-colorfan__stage">
            <div className="by-colorfan__main">
              <img
                src={shade === null ? "/assets/themes/tpl-033-skincare-derme-editorial/media/color-fan-main.jpg" : (COLOUR_SHADES[shade] || COLOUR_SHADES[0]!).image}
                alt={shade === null ? (isAr ? "درجات البشرة" : "Skin tones") : byPick((COLOUR_SHADES[shade] || COLOUR_SHADES[0]!).name, locale)}
                loading="lazy"
              />
            </div>
            <div className="by-colorfan__swatches">
              {COLOUR_SHADES.map((item, index) => (
                <button
                  type="button"
                  key={item.name.en}
                  className={index === shade ? "is-active" : ""}
                  onClick={() => setShade(index)}
                  aria-label={byPick(item.name, locale)}
                >
                  <img src={item.image} alt="" loading="lazy" />
                  <span>{byPick(item.name, locale)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="by-quiz-band">
        <div className="by-shell by-quiz-band__inner">
          <span className="by-eyebrow">{isAr ? "اختبار من أربعة أسئلة" : "THE FOUR-QUESTION EDIT"}</span>
          <h2 className="by-display">{isAr ? "أي روتين يناسبك؟" : "WHICH ROUTINE IS YOURS?"}</h2>
          <p>
            {isAr
              ? "أربعة أسئلة، شاشة واحدة لكل سؤال، ونتيجتك قبل أن نطلب بريدك."
              : "Four questions, one screen each, always a way back — and the result comes before we ask for an email."}
          </p>
          <div className="by-quiz-band__action">
            <ByIcon name="arrow" size={26} className="by-quiz-band__arrow" />
            <button type="button" className="by-btn by-btn--dark" onClick={() => setQuizOpen(true)}>
              {isAr ? "ابدئي الاختبار" : "TAKE THE QUIZ"}
            </button>
          </div>
        </div>
      </section>

      <section className="by-section by-bestsellers" id="bestsellers">
        <div className="by-shell">
          <div className="by-section__head by-section__head--split">
            <h2 className="by-display">{isAr ? "الأكثر مبيعاً" : "BESTSELLERS"}</h2>
            <div className="by-tabs">
              {(["all", "cleanse", "treat", "protect"] as const).map((item) => (
                <button
                  type="button"
                  key={item}
                  className={tab === item ? "is-active" : ""}
                  onClick={() => setTab(item)}
                >
                  {item === "all" ? (isAr ? "الكل" : "All") : item === "cleanse" ? (isAr ? "تنظيف" : "Cleanse") : item === "treat" ? (isAr ? "علاج" : "Treat") : (isAr ? "حماية" : "Protect")}
                </button>
              ))}
            </div>
          </div>
          <div className="by-grid by-grid--4 by-bestsellers__grid">
            {bestsellers.map(({ product, data }, index) => (
              <BeyoursCard key={product.id} product={product} data={data} currency={currency} locale={locale} index={index} />
            ))}
          </div>
          <div className="by-center">
            <a className="by-btn by-btn--outline by-btn--wide" href={href("/shop")}>
              {isAr ? "عرض الكل" : "VIEW ALL"}
            </a>
          </div>
        </div>
      </section>

      <BeyoursUgc locale={locale} currency={currency} />

      <BeyoursPromises locale={locale} />

      <BeyoursFeaturedProduct locale={locale} currency={currency} />

      <BeyoursComparison locale={locale} currency={currency} />

      <BeyoursBrandStory locale={locale} />

      <BeyoursIconStrip locale={locale} />

      <BeyoursNature locale={locale} />

      <section className="by-section by-beforeafter">
        <div className="by-shell">
          <div className="by-section__head by-section__head--title">
            <h2 className="by-display">{isAr ? "قبل وبعد" : "BEFORE & AFTER"}</h2>
            <span className="by-beforeafter__days">{isAr ? "28 يوماً" : "28 days"}</span>
          </div>
          <BeforeAfter locale={locale} />
        </div>
      </section>

      <BeyoursReveal locale={locale} />
      <BeyoursQuickClassic locale={locale} href={href("/shop")} />
      <BeyoursShopByCollection locale={locale} collections={BY_COLLECTIONS} href={href} />
      <BeyoursBuildSet locale={locale} currency={currency} />
      <BeyoursCuratedSets locale={locale} href={href("/shop")} />
      <BeyoursPhotography locale={locale} href={href("/shop")} />
      <BeyoursTestimonials locale={locale} />
      <BeyoursCommunity locale={locale} href={href("/shop")} />
      <BeyoursNewsletter locale={locale} />
      <BeyoursMap locale={locale} />
      <BeyoursBrandsRow />

      <BeyoursQuiz open={quizOpen} onClose={() => setQuizOpen(false)} currency={currency} />
    </div>
  );
};

const BeforeAfter: React.FC<{ locale: "ar" | "en" }> = ({ locale }) => {
  const isAr = locale === "ar";
  const [value, setValue] = useState(52);
  return (
    <div className="by-ba">
      <img className="by-ba__img" src="/assets/themes/tpl-033-skincare-derme-editorial/media/before-after-1.jpg" alt={isAr ? "قبل" : "Before"} loading="lazy" />
      <div className="by-ba__after" style={{ clipPath: `inset(0 0 0 ${100 - value}%)` }}>
        <img src="/assets/themes/tpl-033-skincare-derme-editorial/media/before-after-2.jpg" alt={isAr ? "بعد" : "After"} loading="lazy" />
      </div>
      <span className="by-ba__label by-ba__label--before">{isAr ? "قبل" : "BEFORE"}</span>
      <span className="by-ba__label by-ba__label--after">{isAr ? "بعد" : "AFTER"}</span>
      <input
        className="by-ba__range"
        type="range"
        min={4}
        max={96}
        value={value}
        onChange={(event) => setValue(Number(event.target.value))}
        aria-label={isAr ? "مقارنة قبل وبعد" : "Before and after comparison"}
      />
      <span className="by-ba__handle" style={{ left: `${value}%` }} aria-hidden="true">
        <ByIcon name="chevronLeft" size={14} />
        <ByIcon name="chevronRight" size={14} />
      </span>
    </div>
  );
};

const BeyoursBrandsRow: React.FC = () => (
  <section className="by-brandsrow" aria-label="Brands">
    <div className="by-shell by-brandsrow__inner">
      {["Dr. Elowen Liz", "Ophelia", "Boutijour", "Vesper", "Aurelle", "Maison Lune"].map((brand) => (
        <span key={brand}>{brand}</span>
      ))}
    </div>
  </section>
);

export default BeyoursHome;
