import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  LAYALI_BEFORE_AFTER,
  LAYALI_CREATIVE_TEXT,
  LAYALI_DEMO_PRODUCTS,
  LAYALI_HERO_SLIDES,
  LAYALI_IMAGE_GROUP,
  LAYALI_INSTAGRAM_CARDS,
  LAYALI_RITUAL,
  LAYALI_SENSITIVE,
  LAYALI_SLIDER_TITLE,
  LAYALI_TABS,
  LAYALI_VIDEO_SHOP,
  layaliAsset,
  type LayaliDemoProduct,
} from './layaliData';
import './layali.css';

const Riyal = () => (
  <svg
    className="riyal-svg"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 1124.14 1256.39"
    width="13"
    height="14"
    aria-hidden="true"
    style={{ display: 'inline-block', verticalAlign: '-0.125em' }}
  >
    <path
      fill="currentColor"
      d="M699.62,1113.02c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z"
    />
    <path
      fill="currentColor"
      d="M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z"
    />
  </svg>
);

const CartIcon = () => (
  <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M26.667 23.333v-18a2 2 0 0 0-2-2h-9.334a2 2 0 0 0-2 2v18" />
    <path d="M28.333 35H11.667A6.667 6.667 0 0 1 5 28.333v-15h30v15A6.667 6.667 0 0 1 28.333 35z" />
  </svg>
);

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);

const PauseIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
    <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
  </svg>
);

const SoundIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="M16 9a4 4 0 0 1 0 6" />
  </svg>
);

const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
    <circle cx="12" cy="12" r="3.8" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const formatPriceValue = (value: number) => value.toFixed(2);

interface LayaliProductCardProps {
  product: LayaliDemoProduct;
  href: string;
  isWishlisted: boolean;
  onWishlist: () => void;
  onAdd: () => void;
}

const LayaliProductCard: React.FC<LayaliProductCardProps> = ({
  product,
  href,
  isWishlisted,
  onWishlist,
  onAdd,
}) => {
  const addLabel = !product.inStock
    ? 'نفذت الكمية'
    : product.preorder
      ? 'اطلب الآن مسبقاً'
      : 'أضف للسلة';

  return (
    <article className="layali-card">
      <div className="layali-card__badges">
        {product.inStock ? (
          <span className="layali-badge layali-badge--tax">معفى من الضريبة</span>
        ) : (
          <span className="layali-badge layali-badge--oos">نفذت الكمية</span>
        )}
        {product.inStock && product.preorder ? (
          <span className="layali-badge layali-badge--preorder">اطلب الآن مسبقاً</span>
        ) : null}
      </div>
      <button
        type="button"
        className={`layali-card__wish${isWishlisted ? ' is-active' : ''}`}
        aria-label="أضف للمفضلة"
        aria-pressed={isWishlisted}
        onClick={onWishlist}
      >
        <HeartIcon />
      </button>
      <Link className="layali-card__media" to={href} aria-label={product.name}>
        <img src={product.image} alt={product.name} loading="lazy" />
      </Link>
      <div className="layali-card__details">
        <h3 className="layali-card__title">
          <Link to={href}>{product.name}</Link>
        </h3>
        <div className="layali-card__price">
          {product.comparePrice ? (
            <>
              <span className="layali-price layali-price--old">
                {formatPriceValue(product.comparePrice)} <Riyal />
              </span>
              <span className="layali-price layali-price--sale">
                {formatPriceValue(product.price)} <Riyal />
              </span>
            </>
          ) : (
            <span className="layali-price">
              {formatPriceValue(product.price)} <Riyal />
            </span>
          )}
        </div>
        <button
          type="button"
          className="layali-card__add"
          disabled={!product.inStock}
          onClick={onAdd}
        >
          {addLabel}
        </button>
      </div>
    </article>
  );
};

const LayaliHome: React.FC = () => {
  const location = useLocation();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const { products: liveProducts } = useProducts({ limit: 12 }, null, {
    enabled: !isPreview,
  });

  const previewHref = useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const demoCards = useMemo<LayaliDemoProduct[]>(() => {
    if (isPreview) return LAYALI_DEMO_PRODUCTS;
    if (!liveProducts.length) return LAYALI_DEMO_PRODUCTS;
    return liveProducts.slice(0, 8).map((product, index) => ({
      id: product.id,
      name: product.name,
      price: Number(product.price) || 0,
      comparePrice: product.comparePrice ? Number(product.comparePrice) : undefined,
      image:
        getPrimaryProductImage(product) ||
        LAYALI_DEMO_PRODUCTS[index % LAYALI_DEMO_PRODUCTS.length].image,
      inStock: Number(product.stock ?? 1) > 0,
    }));
  }, [isPreview, liveProducts]);

  const tileHref = (product: LayaliDemoProduct) =>
    previewHref(`/product/${encodeURIComponent(product.id)}`);

  const isWishlisted = (id: string) =>
    wishlistItems.some((item) => item.productId === id);

  const handleWishlist = (product: LayaliDemoProduct) => {
    toggleWishlist(product.id);
  };

  const handleAdd = (product: LayaliDemoProduct) => {
    if (!product.inStock) return;
    addItem(
      {
        productId: product.id,
        name: product.name,
        price: product.price,
        comparePrice: product.comparePrice,
        imageUrl: product.image,
        quantity: 1,
      },
      { openCart: true },
    );
  };

  /* ---------------------------------------------------------- hero */
  const heroRef = useRef<HTMLDivElement | null>(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  const scrollHeroTo = useCallback((index: number) => {
    const scroller = heroRef.current;
    if (!scroller) return;
    const slide = scroller.children[index] as HTMLElement | undefined;
    if (!slide) return;
    const target =
      slide.offsetLeft - (scroller.clientWidth - slide.offsetWidth) / 2;
    scroller.scrollTo({ left: target, behavior: 'smooth' });
    setHeroIndex(index);
  }, []);

  useEffect(() => {
    if (heroPaused) return undefined;
    const timer = window.setInterval(() => {
      setHeroIndex((current) => {
        const next = (current + 1) % LAYALI_HERO_SLIDES.length;
        const scroller = heroRef.current;
        const slide = scroller?.children[next] as HTMLElement | undefined;
        if (scroller && slide) {
          scroller.scrollTo({
            left: slide.offsetLeft - (scroller.clientWidth - slide.offsetWidth) / 2,
            behavior: 'smooth',
          });
        }
        return next;
      });
    }, 7000);
    return () => window.clearInterval(timer);
  }, [heroPaused]);

  useEffect(() => {
    const scroller = heroRef.current;
    if (!scroller) return undefined;
    const onScroll = () => {
      const center = scroller.scrollLeft + scroller.clientWidth / 2;
      let closest = 0;
      let distance = Number.POSITIVE_INFINITY;
      Array.from(scroller.children).forEach((child, index) => {
        const el = child as HTMLElement;
        const childCenter = el.offsetLeft + el.offsetWidth / 2;
        const gap = Math.abs(childCenter - center);
        if (gap < distance) {
          distance = gap;
          closest = index;
        }
      });
      setHeroIndex(closest);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  /* --------------------------------------------------------- tabs */
  const [activeTab, setActiveTab] = useState(0);

  /* ----------------------------------------------------- instagram */
  const [instagramVideos, setInstagramVideos] = useState<Record<number, boolean>>({});

  const toggleInstagramVideo = (index: number) => {
    const card = document.querySelector<HTMLVideoElement>(
      `[data-layali-ig="${index}"]`,
    );
    if (!card) return;
    if (card.paused) {
      card.play().catch(() => null);
      setInstagramVideos((state) => ({ ...state, [index]: false }));
    } else {
      card.pause();
      setInstagramVideos((state) => ({ ...state, [index]: true }));
    }
  };

  /* ------------------------------------------------- before/after */
  const [baPosition, setBaPosition] = useState(50);
  const baRef = useRef<HTMLDivElement | null>(null);

  const setBaFromClientX = (clientX: number) => {
    const frame = baRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const ratio = ((clientX - rect.left) / rect.width) * 100;
    setBaPosition(Math.min(96, Math.max(4, ratio)));
  };

  const handleBaPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setBaFromClientX(event.clientX);
  };

  const handleBaPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.buttons !== 1) return;
    setBaFromClientX(event.clientX);
  };

  /* ---------------------------------------------------- video shop */
  const videoShopRef = useRef<HTMLVideoElement | null>(null);
  const [videoShopPlaying, setVideoShopPlaying] = useState(true);

  const toggleVideoShop = () => {
    const video = videoShopRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => null);
      setVideoShopPlaying(true);
    } else {
      video.pause();
      setVideoShopPlaying(false);
    }
  };

  return (
    <div className="layali-theme" dir="rtl">
      {/* Hero ------------------------------------------------- */}
      <section className="layali-hero" aria-label="عروض لوكس">
        <div className="layali-hero__scroller" ref={heroRef}>
          {LAYALI_HERO_SLIDES.map((slide, index) => (
            <div className="layali-hero__slide" key={slide.title}>
              <div className="layali-hero__media">
                <picture>
                  <source media="(max-width: 799px)" srcSet={slide.mobileImage} />
                  <img
                    src={slide.image}
                    alt={slide.title}
                    loading={index === 0 ? 'eager' : 'lazy'}
                  />
                </picture>
              </div>
              <div
                className={`layali-hero__content layali-hero__content--${slide.align}`}
              >
                <h2 className="layali-hero__title">{slide.title}</h2>
                <p className="layali-hero__desc">{slide.description}</p>
                <Link
                  className="layali-btn layali-hero__cta"
                  to={previewHref('/shop')}
                >
                  {slide.ctaText}
                </Link>
              </div>
            </div>
          ))}
        </div>
        <div className="layali-hero__dots" role="tablist" aria-label="شرائح العرض">
          {LAYALI_HERO_SLIDES.map((slide, index) => (
            <button
              key={`dot-${slide.title}`}
              type="button"
              role="tab"
              className={`layali-hero__dot${heroIndex === index ? ' is-active' : ''}`}
              aria-label={`الشريحة ${index + 1}`}
              aria-selected={heroIndex === index}
              onClick={() => {
                setHeroPaused(true);
                scrollHeroTo(index);
              }}
            />
          ))}
        </div>

        <button
          type="button"
          className="layali-hero__arrow layali-hero__arrow--prev"
          aria-label="الشريحة السابقة"
          onClick={() => {
            setHeroPaused(true);
            scrollHeroTo(
              (heroIndex - 1 + LAYALI_HERO_SLIDES.length) % LAYALI_HERO_SLIDES.length,
            );
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          className="layali-hero__arrow layali-hero__arrow--next"
          aria-label="الشريحة التالية"
          onClick={() => {
            setHeroPaused(true);
            scrollHeroTo((heroIndex + 1) % LAYALI_HERO_SLIDES.length);
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </section>

      <div className="layali-spacer" />

      {/* Products tabs --------------------------------------- */}
      <section className="layali-container layali-tabs" aria-label="منتجات جديدة">
        <div className="layali-tabs__head" role="tablist">
          {LAYALI_TABS.map((tab, index) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={activeTab === index}
              className={`layali-tabs__tab${activeTab === index ? ' is-active' : ''}`}
              onClick={() => setActiveTab(index)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="layali-grid">
          {demoCards.map((product) => (
            <LayaliProductCard
              key={`${activeTab}-${product.id}`}
              product={product}
              href={tileHref(product)}
              isWishlisted={isWishlisted(product.id)}
              onWishlist={() => handleWishlist(product)}
              onAdd={() => handleAdd(product)}
            />
          ))}
        </div>
      </section>

      <div className="layali-spacer" />

      {/* Creative text --------------------------------------- */}
      <section className="layali-container layali-creative" aria-label="جمال طبيعي">
        <div className="layali-creative__wrap">
          <div className="layali-creative__item">
            <span className="layali-creative__link">{LAYALI_CREATIVE_TEXT.lines[0].text}</span>
          </div>
          <div className="layali-creative__item">
            <img
              className="layali-creative__img"
              src={layaliAsset('creative-1.jpg')}
              alt=""
              loading="lazy"
            />
          </div>
          <div className="layali-creative__item">
            <span className="layali-creative__link">{LAYALI_CREATIVE_TEXT.lines[1].text}</span>
            <img
              className="layali-creative__img"
              src={layaliAsset('creative-2.jpg')}
              alt={LAYALI_CREATIVE_TEXT.lines[1].text}
              loading="lazy"
            />
          </div>
          <div className="layali-creative__item">
            <span className="layali-creative__link">{LAYALI_CREATIVE_TEXT.lines[2].text}</span>
            <img
              className="layali-creative__img"
              src={layaliAsset('creative-3.jpg')}
              alt={LAYALI_CREATIVE_TEXT.lines[2].text}
              loading="lazy"
            />
          </div>
        </div>
      </section>

      <div className="layali-spacer" />

      {/* Media + text (image) -------------------------------- */}
      <section className="layali-media-text">
        <div className="layali-media-text__grid">
          <div className="layali-media-text__media">
            <img
              src={LAYALI_SENSITIVE.image}
              alt={LAYALI_SENSITIVE.title}
              loading="lazy"
            />
          </div>
          <div className="layali-media-text__panel">
            <p className="layali-media-text__subtitle">{LAYALI_SENSITIVE.subtitle}</p>
            <h2 className="layali-media-text__title">{LAYALI_SENSITIVE.title}</h2>
            <div className="layali-media-text__desc">{LAYALI_SENSITIVE.description}</div>
            <Link
              className="layali-btn layali-media-text__cta"
              to={previewHref('/shop')}
            >
              {LAYALI_SENSITIVE.ctaText}
            </Link>
          </div>
        </div>
      </section>

      <div className="layali-spacer" />

      {/* Products slider ------------------------------------ */}
      <section className="layali-container" aria-label="خصومات">
        <div className="layali-slider__head">
          <h2 className="layali-slider__title">{LAYALI_SLIDER_TITLE}</h2>
          <Link className="layali-btn" to={previewHref('/shop')}>
            عرض الكل
          </Link>
        </div>
        <div className="layali-rail">
          {demoCards.map((product) => (
            <LayaliProductCard
              key={`rail-${product.id}`}
              product={product}
              href={tileHref(product)}
              isWishlisted={isWishlisted(product.id)}
              onWishlist={() => handleWishlist(product)}
              onAdd={() => handleAdd(product)}
            />
          ))}
        </div>
      </section>

      <div className="layali-spacer" />

      {/* Media + text (video) -------------------------------- */}
      <div className="layali-media-text--inset">
        <section className="layali-media-text">
          <div className="layali-media-text__grid">
            <div className="layali-media-text__media">
              <video
                src={LAYALI_RITUAL.video}
                poster={LAYALI_RITUAL.poster}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden="true"
              />
            </div>
            <div className="layali-media-text__panel">
              <img
                className="layali-media-text__mark"
                src={LAYALI_RITUAL.mark}
                alt={LAYALI_RITUAL.title}
                loading="eager"
              />
              <p className="layali-media-text__subtitle">{LAYALI_RITUAL.subtitle}</p>
              <h2 className="layali-media-text__title">{LAYALI_RITUAL.title}</h2>
              <div className="layali-media-text__desc">{LAYALI_RITUAL.description}</div>
              <Link
                className="layali-btn layali-media-text__cta"
                to={previewHref('/shop')}
              >
                {LAYALI_RITUAL.ctaText}
              </Link>
            </div>
          </div>
        </section>
      </div>

      <div className="layali-spacer" />

      {/* Dark paragraph ------------------------------------- */}
      <section className="layali-paragraph layali-paragraph--dark">
        <div className="layali-paragraph__inner">
          <h2 className="layali-paragraph__title">
            افضل منتجـــــــــات العناية بالبشرة
          </h2>
        </div>
      </section>

      {/* Instagram slider ----------------------------------- */}
      <section className="layali-instagram" aria-label="منتجات العناية">
        <div className="layali-container">
          <div className="layali-instagram__rail">
            {LAYALI_INSTAGRAM_CARDS.map((card, index) => (
              <article className="layali-instagram__card" key={card.productName}>
                <div className="layali-instagram__media">
                  {card.video ? (
                    <video
                      data-layali-ig={index}
                      src={card.media}
                      poster={card.poster}
                      autoPlay
                      muted
                      loop
                      playsInline
                    />
                  ) : (
                    <img src={card.media} alt="" loading="lazy" />
                  )}
                  <span className="layali-instagram__ig">
                    <InstagramIcon />
                  </span>
                  <div className="layali-instagram__controls">
                    <button
                      type="button"
                      className="layali-instagram__control"
                      aria-label="كتم الصوت"
                    >
                      <SoundIcon />
                    </button>
                    <button
                      type="button"
                      className="layali-instagram__control"
                      aria-label={instagramVideos[index] ? 'تشغيل' : 'إيقاف'}
                      onClick={() => toggleInstagramVideo(index)}
                    >
                      {instagramVideos[index] ? <PlayIcon /> : <PauseIcon />}
                    </button>
                  </div>
                </div>
                <div className="layali-instagram__product">
                  <Link to={previewHref('/shop')} aria-label={card.productName}>
                    <img src={card.productImage} alt={card.productName} loading="lazy" />
                  </Link>
                  <span className="layali-instagram__product-info">
                    <Link
                      to={previewHref('/shop')}
                      className="layali-instagram__product-name"
                    >
                      {card.productName}
                    </Link>
                    <span className="layali-instagram__product-price">
                      {formatPriceValue(card.productPrice)} <Riyal />
                    </span>
                  </span>
                  <button
                    type="button"
                    className="layali-instagram__cart"
                    aria-label="أضف للسلة"
                  >
                    <CartIcon />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="layali-spacer" />

      {/* Paragraph (before/after) --------------------------- */}
      <section className="layali-paragraph">
        <div className="layali-paragraph__inner">
          <h2 className="layali-paragraph__title">
            شاهد الفرق قبل و بعد الاستخدام
          </h2>
        </div>
      </section>

      {/* Before / after ------------------------------------- */}
      <section className="layali-container layali-ba" aria-label="قبل وبعد">
        <div
          className="layali-ba__frame"
          ref={baRef}
          onPointerDown={handleBaPointerDown}
          onPointerMove={handleBaPointerMove}
        >
          <img
            className="layali-ba__img"
            src={LAYALI_BEFORE_AFTER.before}
            alt={LAYALI_BEFORE_AFTER.beforeLabel}
            loading="lazy"
          />
          <img
            className="layali-ba__img layali-ba__after"
            src={LAYALI_BEFORE_AFTER.after}
            alt={LAYALI_BEFORE_AFTER.afterLabel}
            loading="lazy"
            style={{ clipPath: `inset(0 0 0 ${baPosition}%)` }}
          />
          <span className="layali-ba__label layali-ba__label--before">
            {LAYALI_BEFORE_AFTER.beforeLabel}
          </span>
          <span className="layali-ba__label layali-ba__label--after">
            {LAYALI_BEFORE_AFTER.afterLabel}
          </span>
          <span
            className="layali-ba__line"
            style={{ insetInlineStart: `${baPosition}%` }}
          />
          <span
            className="layali-ba__handle"
            style={{ insetInlineStart: `${baPosition}%` }}
            aria-hidden="true"
          >
            <PauseIcon />
          </span>
          <div className="layali-ba__strip">
            <div className="layali-ba__strip-inner">
              <img
                className="layali-ba__strip-img"
                src={LAYALI_BEFORE_AFTER.productImage}
                alt={LAYALI_BEFORE_AFTER.productName}
              />
              <div className="layali-ba__strip-info">
                <span className="layali-ba__strip-name">
                  {LAYALI_BEFORE_AFTER.productName}
                </span>
                <span className="layali-ba__strip-price">
                  <span className="layali-ba__strip-old">
                    {formatPriceValue(LAYALI_BEFORE_AFTER.oldPrice)} <Riyal />
                  </span>
                  <span className="layali-ba__strip-sale">
                    {formatPriceValue(LAYALI_BEFORE_AFTER.price)} <Riyal />
                  </span>
                </span>
              </div>
              <button
                type="button"
                className="layali-ba__strip-cta"
                aria-label="أضف للسلة"
              >
                <CartIcon />
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="layali-spacer" style={{ height: 80 }} />

      {/* Video shop ----------------------------------------- */}
      <section className="layali-container layali-video-shop" aria-label="فيديو المنتجات">
        <div className="layali-video-shop__inner">
          <video
            ref={videoShopRef}
            className="layali-video-shop__video"
            src={LAYALI_VIDEO_SHOP.video}
            poster={LAYALI_VIDEO_SHOP.poster}
            autoPlay
            muted
            loop
            playsInline
          />
          <button
            type="button"
            className="layali-video-shop__toggle"
            aria-label={videoShopPlaying ? 'إيقاف الفيديو' : 'تشغيل الفيديو'}
            onClick={toggleVideoShop}
          >
            {videoShopPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <div className="layali-video-shop__cards">
            {LAYALI_VIDEO_SHOP.products.map((product, index) => (
              <div
                key={product.name}
                className={`layali-video-shop__card${
                  index === 1 ? '' : ' layali-video-shop__card--idle'
                }`}
              >
                <img src={product.image} alt={product.name} loading="lazy" />
                <div className="layali-video-shop__info">
                  <span className="layali-video-shop__name">{product.name}</span>
                  <span className="layali-video-shop__price">
                    {formatPriceValue(product.price)} <Riyal />
                  </span>
                </div>
                <button
                  type="button"
                  className="layali-video-shop__cart"
                  aria-label="أضف للسلة"
                >
                  <CartIcon />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Image group ---------------------------------------- */}
      <section className="layali-container layali-image-group" aria-label="مجموعات العناية">
        <div className="layali-image-group__grid">
          {LAYALI_IMAGE_GROUP.map((item) => (
            <article className="layali-image-group__item" key={item.title}>
              <div className="layali-image-group__media">
                <img src={item.image} alt={item.title} loading="lazy" />
              </div>
              <h3 className="layali-image-group__title">{item.title}</h3>
            </article>
          ))}
        </div>
      </section>

      {/* image group closes the home replica; footer renders below the page */}
    </div>
  );
};

export default LayaliHome;
