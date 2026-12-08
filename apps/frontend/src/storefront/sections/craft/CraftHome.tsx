import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { buildStorefrontPath } from "../../utils/paths";
import "./craft.css";

type CraftHomeSettings = {
  title?: string;
  heroTitle?: string;
  videoTitle?: string;
  videoUrl?: string;
  videoPoster?: string;
  statement?: string;
  bundlesTitle?: string;
  journalTitle?: string;
  newsletterTitle?: string;
  newsletterText?: string;
};

type CraftHomeProps = {
  section?: { variant?: string };
  settings?: CraftHomeSettings;
};

const ArrowIcon: React.FC = () => (
  <svg viewBox="0 0 14 10" fill="none" aria-hidden="true" focusable="false">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M8.537.808a.5.5 0 01.817-.162l4 4a.5.5 0 010 .708l-4 4a.5.5 0 11-.708-.708L11.793 5.5H1a.5.5 0 010-1h10.793L8.646 1.354a.5.5 0 01-.109-.546z"
      fill="currentColor"
    />
  </svg>
);

const PlayIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M8 5.14v13.72c0 .8.87 1.3 1.56.9l10.1-6.86a1.07 1.07 0 000-1.8L9.56 4.24A1.04 1.04 0 008 5.14z" />
  </svg>
);

const NewsletterArrow: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M4 12h15M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const VALUE_ICONS = {
  design: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d="M12 3.5 14.3 9l5.7.4-4.4 3.7 1.4 5.5L12 15.5l-5 3.1 1.4-5.5L4 9.4 9.7 9 12 3.5z" strokeLinejoin="round" />
    </svg>
  ),
  price: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d="M20 12.5 12.5 20 4 11.5V4h7.5L20 12.5z" strokeLinejoin="round" />
      <circle cx="8.5" cy="8.5" r="1.4" />
    </svg>
  ),
  delivery: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d="M3 7h10v9H3zM13 10h4l3 3v3h-7z" strokeLinejoin="round" />
      <circle cx="6.5" cy="18" r="1.6" />
      <circle cx="17.5" cy="18" r="1.6" />
    </svg>
  ),
  cod: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M2.5 10h19M6 15h3" strokeLinecap="round" />
    </svg>
  ),
} as const;

export const CraftHome: React.FC<CraftHomeProps> = ({ settings }) => {
  const location = useLocation();
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    const id = "craft-google-fonts";
    if (typeof document === "undefined" || document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap";
    document.head.appendChild(link);
  }, []);

  const path = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const heroTitle =
    settings?.heroTitle ||
    settings?.title ||
    "أدوات مختارة بعناية ترفع مستوى كل يوم في بيتك.";
  const videoTitle = settings?.videoTitle || "التفاصيل هي الفرق";
  const videoUrl = settings?.videoUrl || "https://player.vimeo.com/video/520147408";
  const videoPoster = settings?.videoPoster || "/assets/themes/craft-demo/video-poster.jpg";
  const statement =
    settings?.statement || "نؤمن بالبساطة، والأناقة، والاختيارات المسؤولة.";
  const bundlesTitle = settings?.bundlesTitle || "اكتشف عروضنا المجمّعة";
  const journalTitle = settings?.journalTitle || "من المدونة";
  const newsletterTitle = settings?.newsletterTitle || "متضيّعش العروض";
  const newsletterText =
    settings?.newsletterText ||
    "اشترك في قائمتنا ليصلك كل جديد من العروض والمنتجات أول بأول.";

  const cards = [
    {
      title: "الزجاجيات",
      image: "/assets/themes/craft-demo/glass.jpg",
      href: "/shop?category=dinnerware",
    },
    {
      title: "المفروشات",
      image: "/assets/themes/craft-demo/textiles.jpg",
      href: "/shop?category=bedding",
    },
    {
      title: "أواني الطعام",
      image: "/assets/themes/craft-demo/dinnerware.png",
      href: "/shop?category=dinnerware",
    },
    {
      title: "أدوات التقديم",
      image: "/assets/themes/craft-demo/serveware.jpg",
      href: "/shop?category=cookware",
    },
    {
      title: "أدوات المائدة",
      image: "/assets/themes/craft-demo/flatware.jpg",
      href: "/shop?category=kitchen-tools",
    },
  ];

  const testimonials = [
    {
      quote:
        "أواني جميلة لدرجة إني بستخدمها كديكور على الرف. لو عندك رفوف مفتوحة، فدي الاختيار الصح.",
      author: "منى، القاهرة",
    },
    {
      quote:
        "جبت طقم التقديم وكل ضيفة سألتني عنه. التغليف والتوصيل كانوا أحسن من المتوقع.",
      author: "سارة، الجيزة",
    },
    {
      quote:
        "الأسعار مناسبة والجودة عالية. بقيت أجهز بيتي كله من عروض كايرو.",
      author: "نور، الإسكندرية",
    },
  ];

  const values = [
    {
      icon: VALUE_ICONS.design,
      title: "اختيار مسؤول",
      text: "منتجات مختارة بعناية تدوم مع الاستخدام اليومي.",
    },
    {
      icon: VALUE_ICONS.price,
      title: "أسعار واضحة",
      text: "بنؤمن بأسعار عادلة ومناسبة لكل بيت، بدون مفاجآت.",
    },
    {
      icon: VALUE_ICONS.delivery,
      title: "توصيل لكل مصر",
      text: "بنوصل لكل المحافظات مع متابعة لحظة بلحظة.",
    },
    {
      icon: VALUE_ICONS.cod,
      title: "دفع عند الاستلام",
      text: "استلم طلبك واطمّن قبل ما تدفع.",
    },
  ];

  const articles = [
    {
      title: "أفكار سريعة لتجديد سفرة رمضان",
      date: "٢ ديسمبر ٢٠٢٦",
      image: "/assets/themes/craft-demo/article-1.jpg",
      excerpt:
        "خطوات بسيطة تخلّي سفرتك مليانة دفء وتفاصيل صغيرة بتفرق في كل عزومة.",
      href: "/shop?category=dinnerware",
    },
    {
      title: "دليل اختيار أواني المطبخ",
      date: "٢٨ نوفمبر ٢٠٢٦",
      image: "/assets/themes/craft-demo/article-2.jpg",
      excerpt:
        "إزاي تختاري الخامات المناسبة والمقاسات اللي تناسب بيتك واستخدامك اليومي.",
      href: "/shop?category=kitchen-tools",
    },
    {
      title: "بيتك أحلى في العيد",
      date: "٢٠ نوفمبر ٢٠٢٦",
      image: "/assets/themes/craft-demo/article-3.jpg",
      excerpt:
        "أفكار لتنسيق السفرة وتزيين البيت بلمسات بسيطة وبميزانية معقولة.",
      href: "/shop?category=cookware",
    },
  ];

  return (
    <div className="craft-home" dir="rtl">
      <section className="craft-hero">
        <div className="craft-shell">
          <h1 className="craft-display craft-hero__title">{heroTitle}</h1>
        </div>
      </section>

      <section className="craft-collections craft-collections--primary" aria-label="تصنيفات مختارة">
        <div className="craft-shell">
          <div className="craft-collections__grid">
            {cards.slice(0, 2).map((card) => (
              <Link key={card.title} to={path(card.href)} className="craft-card">
                <span className="craft-card__media">
                  <img src={card.image} alt={card.title} loading="eager" />
                </span>
                <span className="craft-card__label">
                  <span>{card.title}</span>
                  <ArrowIcon />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="craft-collections craft-collections--secondary" aria-label="المزيد من التصنيفات">
        <div className="craft-shell">
          <div className="craft-collections__grid">
            {cards.slice(2, 5).map((card) => (
              <Link key={card.title} to={path(card.href)} className="craft-card">
                <span className="craft-card__media">
                  <img src={card.image} alt={card.title} loading="lazy" />
                </span>
                <span className="craft-card__label">
                  <span>{card.title}</span>
                  <ArrowIcon />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="craft-video">
        <div className="craft-shell">
          <h2 className="craft-display craft-section-title">{videoTitle}</h2>
          <a
            className="craft-video__media"
            href={videoUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={videoTitle}
          >
            <img src={videoPoster} alt="" loading="lazy" />
            <span className="craft-video__play">
              <PlayIcon />
            </span>
          </a>
        </div>
      </section>

      <section className="craft-statement">
        <div className="craft-shell">
          <p className="craft-display">{statement}</p>
        </div>
      </section>

      <section className="craft-testimonials" aria-label="آراء العملاء">
        <div className="craft-shell">
          <div className="craft-testimonials__grid">
            {testimonials.map((item) => (
              <blockquote key={item.author} className="craft-testimonial">
                <p>“{item.quote}”</p>
                <cite>{item.author}</cite>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      <section className="craft-bundles">
        <div className="craft-shell">
          <h2 className="craft-display craft-section-title">{bundlesTitle}</h2>
          <div className="craft-collage">
            <Link
              to={path("/collections/offers")}
              className="craft-card craft-collage__feature"
            >
              <span className="craft-card__media">
                <img
                  src="/assets/themes/craft-demo/bundles.jpg"
                  alt="الباكدجات"
                  loading="lazy"
                />
              </span>
              <span className="craft-card__label">
                <span>الباكدجات</span>
                <ArrowIcon />
              </span>
            </Link>
            <Link to={path("/collections/offers")} className="craft-collage__tile">
              <img
                src="/assets/themes/craft-demo/bundles-3.jpg"
                alt="عروض مجمّعة"
                loading="lazy"
              />
            </Link>
            <Link to={path("/collections/offers")} className="craft-collage__tile">
              <img
                src="/assets/themes/craft-demo/bundles-5.jpg"
                alt="عروض مجمّعة"
                loading="lazy"
              />
            </Link>
          </div>
        </div>
      </section>

      <section className="craft-values" aria-label="لماذا عروض كايرو">
        <div className="craft-shell">
          <div className="craft-values__grid">
            {values.map((value) => (
              <div key={value.title} className="craft-value">
                <span className="craft-value__icon">{value.icon}</span>
                <h3 className="craft-value__title">{value.title}</h3>
                <p className="craft-value__text">{value.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="craft-journal">
        <div className="craft-shell">
          <h2 className="craft-display craft-section-title">{journalTitle}</h2>
          <div className="craft-journal__grid">
            {articles.map((article) => (
              <Link key={article.title} to={path(article.href)} className="craft-article">
                <span className="craft-article__media">
                  <img src={article.image} alt={article.title} loading="lazy" />
                </span>
                <h3 className="craft-display craft-article__title">{article.title}</h3>
                <p className="craft-article__date">{article.date}</p>
                <p className="craft-article__excerpt">{article.excerpt}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="craft-newsletter">
        <div className="craft-shell">
          <h2 className="craft-display craft-newsletter__title">{newsletterTitle}</h2>
          <p className="craft-newsletter__text">{newsletterText}</p>
          {subscribed ? (
            <p className="craft-newsletter__done">تم الاشتراك بنجاح — شكراً ليك.</p>
          ) : (
            <form
              className="craft-newsletter__form"
              onSubmit={(event) => {
                event.preventDefault();
                setSubscribed(true);
              }}
            >
              <input
                type="email"
                required
                placeholder="البريد الإلكتروني"
                aria-label="البريد الإلكتروني"
              />
              <button type="submit" aria-label="اشترك">
                <NewsletterArrow />
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
};

export default CraftHome;
