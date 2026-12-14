import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { buildStorefrontPath } from "../../utils/paths";
import {
  DawnArrowIcon,
  DawnProductCard,
  pickDawnProduct,
  readDawnArray,
  readDawnSetting,
} from "./DawnProductCard";
import "./dawn.css";

type DawnHomeSettings = {
  heroTitle?: string;
  heroSubtitle?: string;
  heroCtaText?: string;
  heroCtaLink?: string;
  heroImage?: string;
  heroImageMobile?: string;
  richTitle?: string;
  richText?: string;
  collageTitle?: string;
  collageProductSlug?: string;
  collageBagsImage?: string;
  collageShoesImage?: string;
  collageBagsLabel?: string;
  collageShoesLabel?: string;
  collageBagsLink?: string;
  collageShoesLink?: string;
  videoPoster?: string;
  videoUrl?: string;
  videoTitle?: string;
  quotes?: Array<{ text?: string }>;
  featuredProducts?: number;
};

type DawnHomeProps = {
  section?: { variant?: string };
  settings?: DawnHomeSettings & Record<string, unknown>;
};

const DEFAULT_HERO = "/assets/themes/tpl-121-classic/hero.jpg";
const DEFAULT_HERO_MOBILE = "/assets/themes/tpl-121-classic/hero-secondary.jpg";
const DEFAULT_VIDEO_POSTER = "/assets/themes/tpl-121-classic/video-poster.jpg";
const DEFAULT_VIDEO = "https://www.youtube.com/embed/yXWXFzjVnt8?autoplay=1&rel=0";

const PlayIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.14v13.72c0 .8.87 1.3 1.56.9l10.1-6.86a1.07 1.07 0 000-1.8L9.56 4.24A1.04 1.04 0 008 5.14z" />
  </svg>
);

const CloseIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);

const DEFAULT_QUOTES = [
  {
    text:
      "«الجلد بييجي من مدابغ صديقة للبيئة في إيطاليا وفرنسا وتركيا، وكل قطعة بتتجمّع بإيد الصنايعية.»",
  },
  {
    text:
      "«كتير مننا مضطر يختار بين الستايل أو الاستدامة. لكن الفترة الأخيرة مصممين كتير بقوا يخلّوا الاستدامة أولوية.»",
  },
];

const toEmbedUrl = (value: string): string => {
  if (!value) return DEFAULT_VIDEO;
  if (value.includes("youtube.com/embed") || value.includes("player.vimeo.com")) {
    return value;
  }
  const youtube = value.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  if (youtube?.[1]) {
    return `https://www.youtube.com/embed/${youtube[1]}?autoplay=1&rel=0`;
  }
  return value;
};

export const DawnHome: React.FC<DawnHomeProps> = ({ settings }) => {
  const location = useLocation();
  const [videoOpen, setVideoOpen] = useState(false);

  const { products } = useProducts({ limit: 12 });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const id = "dawn-google-fonts";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700&display=swap";
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    if (!videoOpen || typeof document === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVideoOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [videoOpen]);

  const path = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const heroTitle = readDawnSetting(
    settings,
    "heroTitle",
    "التصميم الصناعي يلتقي بالموضة.",
  );
  const heroSubtitle = readDawnSetting(settings, "heroSubtitle", "منتجات جلدية غير تقليدية");
  const heroCtaText = readDawnSetting(settings, "heroCtaText", "تسوق الآن");
  const heroCtaLink = readDawnSetting(settings, "heroCtaLink", "/shop");
  const heroImage = readDawnSetting(settings, "heroImage", DEFAULT_HERO);
  const heroImageMobile = readDawnSetting(settings, "heroImageMobile", DEFAULT_HERO_MOBILE);

  const richTitle = readDawnSetting(
    settings,
    "richTitle",
    "اهتمام مبالغ فيه. مجهود ذكي.",
  );
  const richText = readDawnSetting(
    settings,
    "richText",
    "حقائب عملية من خامات فاخرة تخلي حياة الناس أحلى في تفاصيل صغيرة لكن مؤثرة.",
  );

  const collageTitle = readDawnSetting(settings, "collageTitle", "رجعت للمخزن!");
  const collageBagsImage = readDawnSetting(
    settings,
    "collageBagsImage",
    "/assets/themes/tpl-121-classic/collage-bags.jpg",
  );
  const collageShoesImage = readDawnSetting(
    settings,
    "collageShoesImage",
    "/assets/themes/tpl-121-classic/collage-shoes.jpg",
  );
  const collageBagsLabel = readDawnSetting(settings, "collageBagsLabel", "شنط");
  const collageShoesLabel = readDawnSetting(settings, "collageShoesLabel", "أحذية");
  const collageBagsLink = readDawnSetting(settings, "collageBagsLink", "/shop?category=bags");
  const collageShoesLink = readDawnSetting(settings, "collageShoesLink", "/shop?category=shoes");
  const collageProductSlug = readDawnSetting(
    settings,
    "collageProductSlug",
    "mini-eddy-cappuccino",
  );

  const videoPoster = readDawnSetting(settings, "videoPoster", DEFAULT_VIDEO_POSTER);
  const videoUrl = readDawnSetting(settings, "videoUrl", "https://www.youtube.com/watch?v=yXWXFzjVnt8");
  const embedUrl = useMemo(() => toEmbedUrl(videoUrl), [videoUrl]);

  const featuredLimit = Math.max(
    1,
    Math.min(
      12,
      Number(settings?.["featuredProducts"]) > 0
        ? Number(settings?.["featuredProducts"])
        : 8,
    ),
  );
  const featured = products.slice(0, featuredLimit);
  const collageProduct = pickDawnProduct(products, collageProductSlug, 8) || products[0];

  const quotes = readDawnArray<{ text?: string }>(settings, "quotes");
  const quoteItems = (quotes.length ? quotes : DEFAULT_QUOTES)
    .map((item) => String(item?.text || "").trim())
    .filter(Boolean)
    .slice(0, 2);

  return (
    <div className="dawn-home" dir="rtl">
      <section className="dawn-hero" aria-label={heroTitle}>
        <div className="dawn-hero__media" aria-hidden="true">
          <img
            className="dawn-hero__img-mobile"
            src={heroImageMobile}
            alt=""
            loading="eager"
            decoding="async"
          />
          <img
            className="dawn-hero__img-desktop"
            src={heroImage}
            alt=""
            loading="eager"
            decoding="async"
          />
        </div>
        <div className="dawn-hero__shade" aria-hidden="true" />
        <div className="dawn-hero__content">
          <h1 className="dawn-hero__title">{heroTitle}</h1>
          <p className="dawn-hero__sub">{heroSubtitle}</p>
          <div className="dawn-hero__actions">
            <Link className="dawn-btn dawn-btn--outline-light" to={path(heroCtaLink)}>
              {heroCtaText}
            </Link>
          </div>
        </div>
      </section>

      <section className="dawn-rich">
        <div className="dawn-wrap dawn-rich__inner">
          <h2 className="dawn-rich__title">{richTitle}</h2>
          <p className="dawn-rich__text">{richText}</p>
        </div>
      </section>

      {featured.length > 0 ? (
        <section className="dawn-section" aria-label="منتجات مميزة">
          <div className="dawn-wrap">
            <ul className="dawn-grid dawn-grid--four">
              {featured.map((product, index) => (
                <li key={product.id || product.slug || index}>
                  <DawnProductCard product={product} priority={index < 4} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="dawn-section" aria-label={collageTitle}>
        <div className="dawn-wrap">
          <h2 className="dawn-h2 dawn-collage__title">{collageTitle}</h2>
          <div className="dawn-collage">
            <Link
              className="dawn-collage__item dawn-collage__item--feature"
              to={path(collageBagsLink)}
            >
              <span className="dawn-card__media">
                <img
                  className="dawn-card__img"
                  src={collageBagsImage}
                  alt={collageBagsLabel}
                  loading="eager"
                  decoding="async"
                />
              </span>
              <span className="dawn-collage__label">
                <span>{collageBagsLabel}</span>
                <DawnArrowIcon />
              </span>
            </Link>

            {collageProduct ? (
              <DawnProductCard
                product={collageProduct}
                className="dawn-collage__item dawn-collage__item--product"
              />
            ) : null}

            <Link
              className="dawn-collage__item"
              to={path(collageShoesLink)}
            >
              <span className="dawn-card__media">
                <img
                  className="dawn-card__img"
                  src={collageShoesImage}
                  alt={collageShoesLabel}
                  loading="eager"
                  decoding="async"
                />
              </span>
              <span className="dawn-collage__label">
                <span>{collageShoesLabel}</span>
                <DawnArrowIcon />
              </span>
            </Link>
          </div>
        </div>
      </section>

      <section className="dawn-video" aria-label="فيديو">
        <div className="dawn-wrap">
          <button
            type="button"
            className="dawn-video__media"
            onClick={() => setVideoOpen(true)}
            aria-label="تشغيل الفيديو"
          >
            <img src={videoPoster} alt="" loading="eager" decoding="async" />
            <span className="dawn-video__play" aria-hidden="true">
              <PlayIcon />
            </span>
          </button>
        </div>
      </section>

      {quoteItems.length > 0 ? (
        <section className="dawn-quotes" aria-label="اقتباسات">
          <div className="dawn-wrap dawn-quotes__grid">
            {quoteItems.map((quote, index) => (
              <p key={index}>{quote}</p>
            ))}
          </div>
        </section>
      ) : null}

      {videoOpen ? (
        <div
          className="dawn-video-modal"
          role="dialog"
          aria-modal="true"
          aria-label="فيديو المنتج"
          onClick={() => setVideoOpen(false)}
        >
          <div className="dawn-video-modal__box" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="dawn-video-modal__close"
              onClick={() => setVideoOpen(false)}
              aria-label="إغلاق الفيديو"
              style={{ insetBlockStart: "-52px", insetInlineEnd: "-4px" }}
            >
              <CloseIcon />
            </button>
            <iframe
              src={embedUrl}
              title="فيديو المنتج"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default DawnHome;
