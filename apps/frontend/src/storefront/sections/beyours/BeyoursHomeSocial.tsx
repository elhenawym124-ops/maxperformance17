import React, { useEffect, useMemo, useState } from "react";
import {
  BY_COLLECTIONS,
  BY_SOCIAL,
  BY_TESTIMONIALS,
  byPick,
  type ByLocale,
} from "./beyoursData";
import { ByBrush, ByIcon } from "./beyoursShared";

const MEDIA = "/assets/themes/tpl-033-skincare-derme-editorial/media";

export const BeyoursReveal: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-reveal">
      <img src={`${MEDIA}/reveal-banner.jpg`} alt="" loading="lazy" />
      <div className="by-reveal__overlay" />
      <div className="by-reveal__copy">
        <span className="by-eyebrow">{isAr ? "علاج" : "TREATMENT"}</span>
        <h2 className="by-display">{isAr ? "الطقس، مكشوفاً" : "THE RITUAL, REVEALED"}</h2>
        <p>
          {isAr
            ? "عناية بالبشرة بأجود الزيوت النباتية والخلاصات."
            : "Skincare made with the world’s finest plant oils and absolutes."}
        </p>
        <div className="by-reveal__actions">
          <a className="by-btn by-btn--lime" href="#build-set">{isAr ? "استكشفي" : "EXPLORE"}</a>
          <button type="button" className="by-reveal__play">
            <span><ByIcon name="play" size={18} /></span>
            {isAr ? "شاهدي الفيديو" : "PLAY VIDEO"}
          </button>
        </div>
      </div>
    </section>
  );
};

export const BeyoursQuickClassic: React.FC<{ locale: ByLocale; href: string }> = ({ locale, href }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-quickclassic">
      <div className="by-quickclassic__media">
        <img src={`${MEDIA}/reveal-banner.jpg`} alt="" loading="lazy" />
      </div>
      <div className="by-quickclassic__copy">
        <h2 className="by-display">{isAr ? "سريع وكلاسيكي" : "QUICK AND CLASSIC"}</h2>
        <p>
          {isAr
            ? "طقم البداية يمنحك روتيناً فورياً وتوفيراً فورياً."
            : "The Starter Set gives you an instant routine, and instant savings."}
        </p>
        <a className="by-btn by-btn--dark" href={href}>{isAr ? "تسوّقي الآن" : "SHOP NOW"}</a>
      </div>
    </section>
  );
};

type CollectionItem = (typeof BY_COLLECTIONS)[number];

export const BeyoursShopByCollection: React.FC<{
  locale: ByLocale;
  collections: CollectionItem[];
  href: (to: string) => string;
}> = ({ locale, collections, href }) => {
  const isAr = locale === "ar";
  const [active, setActive] = useState(0);
  const item = collections[active] || collections[0]!;

  return (
    <section className="by-section by-collections">
      <div className="by-shell">
        <h2 className="by-display by-center">{isAr ? "تسوّقي حسب المجموعة" : "SHOP BY COLLECTION"}</h2>
        <div className="by-collections__grid">
          <div className="by-collections__list">
            {collections.map((collection, index) => (
              <article className={`by-collection ${index === active ? "is-open" : ""}`} key={collection.slug}>
                <button type="button" onClick={() => setActive(index)} aria-expanded={index === active}>
                  <h3>{byPick(collection.title, locale)}</h3>
                  <ByIcon name="chevronDown" size={18} className={index === active ? "is-open" : ""} />
                </button>
                {index === active ? (
                  <div className="by-collection__body">
                    <p>{byPick(collection.copy, locale)}</p>
                    <a className="by-textlink" href={href(`/shop?collection=${collection.slug}`)}>
                      {isAr ? "تسوّقي الآن" : "SHOP NOW"} <ByIcon name="arrow" size={15} />
                    </a>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <div className="by-collections__media">
            <img src={item.image} alt={byPick(item.title, locale)} loading="lazy" />
          </div>
        </div>
      </div>
    </section>
  );
};

export const BeyoursCuratedSets: React.FC<{ locale: ByLocale; href: string }> = ({ locale, href }) => {
  const isAr = locale === "ar";
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, new Date("2027-01-15T20:00:00Z").getTime() - now);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

  return (
    <section className="by-curated">
      <div className="by-curated__copy">
        <span className="by-eyebrow">{isAr ? "عرض خاص" : "SPECIAL OFFER"}</span>
        <h2 className="by-display">{isAr ? "أطقم مختارة" : "CURATED SETS"}</h2>
        <p>
          {isAr
            ? "نلتزم بتقديم أفضل اختيار من منتجات العناية النظيفة والطبيعية من علامات رائدة في الابتكار والعلم والتقنية والاستدامة."
            : "We are committed to offering the finest selection of clean and natural skincare products created by the world’s leading brands — pioneers in innovation, science, technology and sustainability."}
        </p>
        <div className="by-countdown">
          {[
            { value: days, label: isAr ? "يوم" : "DAYS" },
            { value: hours, label: isAr ? "ساعة" : "HRS" },
            { value: minutes, label: isAr ? "دقيقة" : "MIN" },
            { value: seconds, label: isAr ? "ثانية" : "SEC" },
          ].map((unit) => (
            <span key={unit.label}>
              <b>{String(unit.value).padStart(2, "0")}</b>
              <i>{unit.label}</i>
            </span>
          ))}
        </div>
        <a className="by-btn by-btn--lime" href={href}>{isAr ? "احصلي على العرض" : "CLAIM YOUR OFFER"}</a>
      </div>
      <div className="by-curated__media">
        <img src={`${MEDIA}/countdown.jpg`} alt="" loading="lazy" />
      </div>
    </section>
  );
};

export const BeyoursPhotography: React.FC<{ locale: ByLocale; href: string }> = ({ locale, href }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-photography">
      {BY_SOCIAL.slice(0, 4).map((item) => (
        <a className="by-photo" href={href} key={item.handle}>
          <img src={item.image} alt={item.handle} loading="lazy" />
          <span className="by-photo__overlay">
            <ByIcon name="instagram" size={20} />
            <span>{isAr ? "عرض على إنستغرام" : "View on Instagram"}</span>
            <b>{item.handle}</b>
          </span>
        </a>
      ))}
    </section>
  );
};

export const BeyoursTestimonials: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const [index, setIndex] = useState(0);
  const total = BY_TESTIMONIALS.length;
  const visible = useMemo(
    () => [0, 1, 2].map((offset) => BY_TESTIMONIALS[(index + offset) % total] || BY_TESTIMONIALS[0]!),
    [index, total],
  );

  return (
    <section className="by-section by-testimonials">
      <div className="by-shell">
        <div className="by-section__head by-section__head--split">
          <h2 className="by-display">{isAr ? "ماذا يقول العملاء" : "WHAT CUSTOMERS SAY"}</h2>
          <div className="by-testimonials__nav">
            <button type="button" onClick={() => setIndex((value) => (value - 1 + total) % total)} aria-label={isAr ? "السابق" : "Previous"}>
              <ByIcon name="arrowLeft" size={17} />
            </button>
            <span>{index + 1} / {total}</span>
            <button type="button" onClick={() => setIndex((value) => (value + 1) % total)} aria-label={isAr ? "التالي" : "Next"}>
              <ByIcon name="arrow" size={17} />
            </button>
          </div>
        </div>
        <div className="by-testimonials__grid">
          {visible.map((item, itemIndex) => (
            <article className={`by-testimonial ${item.featured || itemIndex === 1 ? "is-lime" : ""}`} key={item.name}>
              <span className="by-testimonial__quote">“</span>
              <p>{isAr ? item.quoteAr : item.quote}</p>
              <div className="by-testimonial__author">
                <img src={item.avatar} alt="" loading="lazy" />
                <div>
                  <strong>{isAr ? item.nameAr : item.name}</strong>
                  <span>{isAr ? "عميل موثّق" : "Verified buyer"}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export const BeyoursIconStrip: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-iconstrip">
      <div className="by-shell">
        <div className="by-iconstrip__words" aria-hidden="true">
          <span>{isAr ? "نظّفي" : "CLEANSE"}</span>
          <i>✦</i>
          <span>{isAr ? "عالجي" : "TREAT"}</span>
          <i>✦</i>
          <span>{isAr ? "أشرقي" : "GLOW"}</span>
        </div>
        <div className="by-iconstrip__grid">
          <p>
            {isAr
              ? "نريدك أن تكتشفي الجمال الذي بداخلك. صنعنا كل تركيبة بمكوّنات تستحقها بشرتك فعلاً."
              : "We want you to discover the beauty that lies within. We crafted each formula with ingredients your skin truly deserves."}
          </p>
          <img src={`${MEDIA}/t-ins-3.png`} alt="" loading="lazy" />
          <img src={`${MEDIA}/t-ins-2.png`} alt="" loading="lazy" />
          <div className="by-iconstrip__quote">
            <img src={`${MEDIA}/t-avatar-6.png`} alt="" loading="lazy" />
            <span>{isAr ? "“كل بشرة تحتاج لمسة حب صغيرة.”" : "“Everyone needs a lil’ Buttah — baby.”"}</span>
          </div>
        </div>
      </div>
    </section>
  );
};

export const BeyoursNature: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const cards = [
    { title: { ar: "أشرقي بثقة", en: "GLOW WITH CONFIDENCE" }, image: `${MEDIA}/ins-1.jpg` },
    { title: { ar: "غذّي، طبيعياً", en: "NOURISH, NATURALLY" }, image: `${MEDIA}/ins-2.jpg` },
    { title: { ar: "لطيف على البشرة والأرض", en: "KIND TO SKIN AND EARTH" }, image: `${MEDIA}/ins-3.jpg` },
  ];
  return (
    <section className="by-section by-nature">
      <div className="by-shell">
        <h2 className="by-display by-center">{isAr ? "الطبيعة تلتقي بالعلم" : "NATURE MEETS SCIENCE"}</h2>
        <div className="by-nature__grid">
          {cards.map((card, index) => (
            <article className="by-nature__card" key={card.title.en}>
              <img src={card.image} alt="" loading="lazy" />
              <span className="by-nature__num">{String(index + 1).padStart(2, "0")}</span>
              <h3>{byPick(card.title, locale)}</h3>
            </article>
          ))}
        </div>
        <div className="by-nature__trust">
          <button type="button" aria-label={isAr ? "شاهدي القصة" : "Play story"}>
            <ByIcon name="play" size={18} />
          </button>
          <span>{isAr ? "موثوق من آلاف العملاء" : "TRUSTED BY THOUSANDS"}</span>
        </div>
      </div>
    </section>
  );
};

export const BeyoursCommunity: React.FC<{ locale: ByLocale; href: string }> = ({ locale, href }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-section by-community">
      <div className="by-shell by-community__grid">
        <div className="by-community__copy">
          <span className="by-eyebrow">{isAr ? "مجتمعنا" : "OUR COMMUNITY"}</span>
          <h2 className="by-display">
            {isAr ? "على بشرة حقيقية" : "WORN ON REAL SKIN"}
            <ByBrush className="by-community__brush" />
          </h2>
          <p>
            {isAr
              ? "بدون إضاءة استوديو أو تعديل. روتينات من المجتمع، تُوسم وتُعاد مشاركتها كل أسبوع."
              : "No studio lights, no retouch. Routines from the community, tagged and reposted every week."}
          </p>
          <a className="by-btn by-btn--dark" href={href}>{isAr ? "شاركي وسمك" : "JOIN THE TAG"}</a>
        </div>
        <div className="by-community__stack">
          <img className="by-community__img by-community__img--a" src={`${MEDIA}/ins-1.jpg`} alt="" loading="lazy" />
          <img className="by-community__img by-community__img--b" src={`${MEDIA}/ins-2.jpg`} alt="" loading="lazy" />
          <img className="by-community__img by-community__img--c" src={`${MEDIA}/ins-3.jpg`} alt="" loading="lazy" />
        </div>
      </div>
    </section>
  );
};

export const BeyoursNewsletter: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSent(true);
    setEmail("");
    window.setTimeout(() => setSent(false), 4000);
  };
  return (
    <section className="by-newsletter">
      <div className="by-shell">
        <div className="by-newsletter__panel">
          <div>
            <h2>{isAr ? "رسالة واحدة شهرياً" : "ONE EMAIL A MONTH"}</h2>
            <p>
              {isAr
                ? "كيف تستخدمين ما اشتريتِه، وما الجديد في المعمل، ولا شيء آخر."
                : "How to use what you bought, what's new in the lab, and nothing else."}
            </p>
          </div>
          <form onSubmit={submit}>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={isAr ? "أدخلي بريدك الإلكتروني" : "Enter email here"}
              aria-label={isAr ? "البريد الإلكتروني" : "Email"}
              required
            />
            <button type="submit" aria-label={isAr ? "اشتراك" : "Subscribe"}>
              <ByIcon name={sent ? "check" : "arrow"} size={20} />
            </button>
          </form>
          {sent ? <span className="by-newsletter__ok">{isAr ? "تم الاشتراك" : "You're in"}</span> : null}
        </div>
      </div>
    </section>
  );
};

export const BeyoursMap: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-map">
      <div className="by-map__canvas" aria-hidden="true">
        <svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice">
          <rect width="1200" height="420" fill="#e7e3da" />
          <g stroke="#cfc9bc" strokeWidth="2" fill="none">
            <path d="M-20 90h1240M-20 190h1240M-20 300h1240M120 -20v460M330 -20v460M540 -20v460M760 -20v460M980 -20v460" />
            <path d="M0 40c180 60 340 20 520 90s330 150 700 120" strokeWidth="7" stroke="#f6f2ea" />
            <path d="M180 420c90-100 170-140 280-210s240-100 390-130" strokeWidth="9" stroke="#f8f5ef" />
            <path d="M820 0c-40 120-20 210 70 300" strokeWidth="6" stroke="#f6f2ea" />
          </g>
          <g fill="#d9d3c6">
            <rect x="40" y="220" width="90" height="55" rx="4" />
            <rect x="160" y="60" width="120" height="80" rx="4" />
            <rect x="380" y="250" width="120" height="90" rx="4" />
            <rect x="600" y="70" width="100" height="70" rx="4" />
            <rect x="860" y="230" width="150" height="90" rx="4" />
            <rect x="1020" y="80" width="110" height="70" rx="4" />
          </g>
          <g fill="#cdd8c2">
            <circle cx="700" cy="330" r="50" />
            <circle cx="1090" cy="350" r="60" />
            <circle cx="260" cy="340" r="38" />
          </g>
        </svg>
      </div>
      <div className="by-map__card">
        <h2 className="by-display">{isAr ? "زوروا متجرنا" : "FIND OUR STORE"}</h2>
        <h3>{isAr ? "العنوان" : "ADDRESS"}</h3>
        <p>{isAr ? "القاهرة، مصر" : "Cairo, Egypt"}</p>
        <h3>{isAr ? "ساعات العمل" : "OPENING HOURS"}</h3>
        <ul>
          <li><span>{isAr ? "الاثنين - الجمعة" : "Mon - Fri"}</span><span>8:30am - 10:30pm</span></li>
          <li><span>{isAr ? "السبت" : "Saturday"}</span><span>8:30am - 10:30pm</span></li>
          <li><span>{isAr ? "الأحد" : "Sunday"}</span><span>8:30am - 10:30pm</span></li>
        </ul>
        <a className="by-btn by-btn--lime" href="https://maps.google.com" target="_blank" rel="noreferrer">
          {isAr ? "احصلي على الاتجاهات" : "GET DIRECTIONS"}
        </a>
      </div>
      <span className="by-map__pin"><ByIcon name="location" size={38} filled /></span>
    </section>
  );
};
