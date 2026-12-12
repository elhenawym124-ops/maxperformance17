import React, { useEffect, useRef, useState } from "react";
import { useCartStore } from "../../store/useCartStore";
import { BY_FAQS, BY_PRODUCTS, BY_SOCIAL, BY_TIMELINE, byPick, type ByLocale } from "./beyoursData";
import { ByIcon, ByPrice } from "./beyoursShared";

const MEDIA = "/assets/themes/tpl-033-skincare-derme-editorial/media";

export const BeyoursFormula: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-pdpformula" id="formula">
      <div className="by-pdpformula__media">
        <img src={`${MEDIA}/ingredient-story.jpg`} alt="" loading="lazy" />
      </div>
      <div className="by-pdpformula__copy">
        <h2 className="by-display">
          {isAr ? "داخل" : "INSIDE THE"} <span className="by-mark">{isAr ? "التركيبة" : "FORMULA"}</span>
        </h2>
        <p>
          {isAr
            ? "كل مكوّن له مكانه — التركيزات مكتوبة على العبوة، ولا شيء مخفي خلف العطر. هذا الجزء من روتينك يمكنك قراءته فعلاً."
            : "Every ingredient earns its place — concentrations on the label, nothing hiding behind fragrance. This is the part of your routine you can actually read."}
        </p>
      </div>
    </section>
  );
};

export const BeyoursBeforeAfter: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const [value, setValue] = useState(50);
  return (
    <section className="by-pdpbefore" id="difference">
      <div className="by-shell by-pdpbefore__head">
        <span className="by-eyebrow">{isAr ? "شاهدي الفرق" : "SEE THE DIFFERENCE"}</span>
        <div className="by-pdpbefore__days"><ByIcon name="check" size={15} /> {isAr ? "اليوم 28" : "Day 28"}</div>
      </div>
      <div className="by-ba by-ba--wide">
        <img className="by-ba__img" src={`${MEDIA}/before-after-1.jpg`} alt={isAr ? "قبل" : "Before"} loading="lazy" />
        <div className="by-ba__after" style={{ clipPath: `inset(0 0 0 ${100 - value}%)` }}>
          <img src={`${MEDIA}/before-after-2.jpg`} alt={isAr ? "بعد" : "After"} loading="lazy" />
        </div>
        <span className="by-ba__label by-ba__label--before">{isAr ? "قبل" : "BEFORE"}</span>
        <span className="by-ba__label by-ba__label--after">{isAr ? "بعد" : "AFTER"}</span>
        <input
          className="by-ba__range"
          type="range"
          min={3}
          max={97}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          aria-label={isAr ? "مقارنة قبل وبعد" : "Before and after comparison"}
        />
        <span className="by-ba__handle" style={{ left: `${value}%` }} aria-hidden="true">
          <ByIcon name="chevronLeft" size={14} />
          <ByIcon name="chevronRight" size={14} />
        </span>
      </div>
    </section>
  );
};

export const BeyoursTimeline: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const ref = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const progress = Math.min(0.999, Math.max(0, -rect.top / Math.max(1, total)));
      setActive(Math.min(BY_TIMELINE.length - 1, Math.floor(progress * BY_TIMELINE.length)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const item = BY_TIMELINE[active] || BY_TIMELINE[0]!;

  return (
    <section className="by-timeline" ref={ref} id="routines">
      <div className="by-timeline__sticky">
        <div className="by-timeline__copy">
          <span className="by-eyebrow">{isAr ? "أول 30 يوماً" : "FIRST 30 DAYS"}</span>
          <div className="by-timeline__steps">
            {BY_TIMELINE.map((step, index) => (
              <span key={step.label.en} className={index === active ? "is-active" : index < active ? "is-done" : ""}>
                {index === active ? <i /> : null}
                {byPick(step.week, locale)}
              </span>
            ))}
          </div>
          <h2 className="by-display">{byPick(item.label, locale)}</h2>
          <p>{byPick(item.text, locale)}</p>
        </div>
        <div className="by-timeline__media">
          {BY_TIMELINE.map((step, index) => (
            <img key={step.image} src={step.image} alt="" loading={index === 0 ? "eager" : "lazy"} className={index === active ? "is-active" : ""} />
          ))}
        </div>
      </div>
    </section>
  );
};

export const BeyoursUgc: React.FC<{ locale: ByLocale; currency: string }> = ({ locale, currency }) => {
  const isAr = locale === "ar";
  const addItem = useCartStore((state) => state.addItem);
  const cards = [
    { tag: { ar: "روتين صباحي", en: "GRWM" }, title: { ar: "إعادة ضبط الصباح", en: "Morning reset" }, image: `${MEDIA}/ugc-1.jpg`, product: BY_PRODUCTS[0]! },
    { tag: { ar: "مذكرة 7 أيام", en: "7-day diary" }, title: { ar: "أسبوع ترميم الحاجز", en: "Barrier repair week" }, image: `${MEDIA}/ugc-2.jpg`, product: BY_PRODUCTS[9]! },
    { tag: { ar: "شرح", en: "Tutorial" }, title: { ar: "روتين الليل", en: "Night routine" }, image: `${MEDIA}/ugc-3.jpg`, product: BY_PRODUCTS[6]! },
    { tag: { ar: "نتائج", en: "Results" }, title: { ar: "بعد 8 أسابيع", en: "8-week check" }, image: `${MEDIA}/ugc-4.jpg`, product: BY_PRODUCTS[1]! },
    { tag: { ar: "مراجعة", en: "Review" }, title: { ar: "الانطباع الأول", en: "First impressions" }, image: `${MEDIA}/ugc-5.jpg`, product: BY_PRODUCTS[7]! },
  ];

  return (
    <section className="by-section by-ugc">
      <div className="by-shell by-section__head by-section__head--title">
        <h2 className="by-display">{isAr ? "في روتين حقيقي" : "IN REAL ROUTINES"}</h2>
        <span>{isAr ? "اضغطي أي مقطع لتسوّقي الروتين" : "Tap any clip to shop the routine"}</span>
      </div>
      <div className="by-ugc__rail">
        {cards.map((card, index) => (
          <article className="by-ugc__card" key={card.title.en}>
            <img src={card.image} alt={byPick(card.title, locale)} loading={index < 3 ? "eager" : "lazy"} />
            <span className="by-ugc__tag">{byPick(card.tag, locale)}</span>
            <div className="by-ugc__foot">
              <div>
                <strong>{byPick(card.title, locale)}</strong>
                <ByPrice amount={card.product.price} currency={currency} locale={locale} />
              </div>
              <button
                type="button"
                onClick={() =>
                  addItem(
                    {
                      productId: card.product.slug,
                      name: isAr ? card.product.nameAr : card.product.name,
                      price: card.product.price,
                      imageUrl: card.product.images[0],
                      quantity: 1,
                    },
                    { openCart: true },
                  )
                }
              >
                <ByIcon name="plus" size={15} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

export const BeyoursFaq: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const [open, setOpen] = useState(0);
  return (
    <section className="by-section by-faq" id="faqs">
      <div className="by-shell by-faq__grid">
        <h2 className="by-display">{isAr ? "الأسئلة الشائعة" : "FAQS"}</h2>
        <div className="by-faq__list">
          {BY_FAQS.map((item, index) => (
            <article className={`by-faq__item ${open === index ? "is-open" : ""}`} key={item.q.en}>
              <button type="button" onClick={() => setOpen(index === open ? -1 : index)} aria-expanded={open === index}>
                <span>{byPick(item.q, locale)}</span>
                <ByIcon name={open === index ? "minus" : "plus"} size={18} />
              </button>
              {open === index ? <p>{byPick(item.a, locale)}</p> : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export const BeyoursGallery: React.FC<{ locale: ByLocale; href: string }> = ({ locale, href }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-gallery">
      {BY_SOCIAL.map((item, index) => (
        <a href={href} key={item.handle} className="by-gallery__tile" aria-label={item.handle}>
          <img src={item.image} alt="" loading={index < 2 ? "eager" : "lazy"} />
          <span>
            <ByIcon name="instagram" size={20} />
            <i>{item.handle}</i>
            {index === 2 ? <b>#SUMMERME</b> : <em>{isAr ? "عرض على إنستغرام" : "View on Instagram"}</em>}
          </span>
        </a>
      ))}
    </section>
  );
};
