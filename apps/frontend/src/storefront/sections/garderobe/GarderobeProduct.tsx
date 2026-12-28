import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useProduct } from "../../hooks/useProduct";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useCartStore } from "../../store/useCartStore";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { sanitizeStorefrontHtml } from "../../utils/html";
import { getStorefrontLocale } from "../../i18n";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { GarderobeCard, type GarderobeCardModel } from "./GarderobeCard";
import {
  GARDEROBE_CEO_IMAGE,
  GARDEROBE_PREVIEW_PRODUCTS,
  getGarderobeCopy,
} from "./garderobeData";
import "./garderobe.css";

const ZoomIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
    <circle cx="11" cy="11" r="5" />
    <path d="m15 15 4 4" />
  </svg>
);

const GarderobeProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const locale = getStorefrontLocale(location.search);
  const copy = getGarderobeCopy(locale);
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);

  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";
  const demoProduct = isPreview
    ? GARDEROBE_PREVIEW_PRODUCTS.find((item) => item.slug === id || item.id === id)
    : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 16 }, null, { enabled: !isPreview });

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) => formatStorefrontCurrency(value, currency);
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const name = demoProduct
    ? locale === "ar"
      ? demoProduct.nameAr
      : demoProduct.name
    : product?.name || "";
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct
    ? demoProduct.comparePrice
    : Number(product?.comparePrice) || undefined;
  const image = demoProduct?.image || getPrimaryProductImage(product as never) || "";
  const description = demoProduct
    ? locale === "ar"
      ? demoProduct.descriptionAr
      : demoProduct.description
    : product?.description || "";
  const safeDescription = sanitizeStorefrontHtml(description);
  const category = demoProduct
    ? locale === "ar"
      ? demoProduct.categoryAr
      : demoProduct.category
    : (product?.category as { name?: string } | undefined)?.name || "";
  const rating = demoProduct?.rating ?? (Number((product as { rating?: number })?.rating) || 0);
  const reviewCount =
    demoProduct?.reviews ?? (Number((product as { reviewCount?: number })?.reviewCount) || 0);
  const details = demoProduct
    ? locale === "ar"
      ? demoProduct.detailsAr
      : demoProduct.details
    : [];

  const related = useMemo<GarderobeCardModel[]>(() => {
    if (isPreview) {
      return GARDEROBE_PREVIEW_PRODUCTS.filter((item) => item.id !== demoProduct?.id)
        .slice(0, 4)
        .map((item) => ({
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
    return (liveProducts || [])
      .filter((item) => item.id !== product?.id)
      .slice(0, 4)
      .map((item) => ({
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
  }, [demoProduct?.id, isPreview, liveProducts, locale, product?.id]);

  const topRated = useMemo<GarderobeCardModel[]>(() => {
    const source: GarderobeCardModel[] = isPreview
      ? GARDEROBE_PREVIEW_PRODUCTS.map((item) => ({
          id: item.id,
          slug: item.slug,
          name: locale === "ar" ? item.nameAr : item.name,
          price: item.price,
          comparePrice: item.comparePrice,
          image: item.image,
          rating: item.rating,
        }))
      : (liveProducts || []).map((item) => ({
          id: item.id,
          slug: item.slug || item.id,
          name: item.name,
          price: Number(item.price) || 0,
          comparePrice: Number(item.comparePrice) || undefined,
          image: getPrimaryProductImage(item) || "",
          rating: Number((item as { rating?: number }).rating) || 0,
        }));
    return source.sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 4);
  }, [isPreview, liveProducts, locale]);

  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<"description" | "reviews">("description");
  const [lightbox, setLightbox] = useState(false);

  useEffect(() => {
    setQuantity(1);
    setTab("description");
  }, [id]);

  useEffect(() => {
    if (!lightbox) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [lightbox]);

  const addToCart = () => {
    if (!name) return;
    addItem(
      {
        productId: demoProduct?.id || product?.id || String(id),
        name,
        price,
        comparePrice,
        imageUrl: image,
        quantity,
      },
      { openCart: true },
    );
  };

  if (isLoading && !demoProduct && !product) {
    return (
      <div className="garderobe-scope garderobe-pdp-loading">
        <div className="container">{copy.loading}</div>
      </div>
    );
  }

  if (!name) {
    return (
      <div className="garderobe-scope garderobe-pdp-loading">
        <div className="container">{copy.noProducts}</div>
      </div>
    );
  }

  return (
    <div className="garderobe-scope garderobe-product-page">
      <div className="product-top">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link to={href("/")}>{copy.pdpHome}</Link>
            <span className="sep">/</span>
            <Link to={href("/shop")}>{copy.pdpShop}</Link>
            <span className="sep">/</span>
            <span aria-current="page">{name}</span>
          </nav>
        </div>
      </div>

      <div className="container product-layout">
        <div className="product-gallery">
          <div className="product-gallery__media">
            {comparePrice && comparePrice > price ? <span className="badge">SALE</span> : null}
            <img src={image} alt={name} width={1000} height={1400} fetchPriority="high" />
            <button
              className="product-zoom"
              type="button"
              aria-label="Open full-size image"
              onClick={() => setLightbox(true)}
            >
              <ZoomIcon />
            </button>
          </div>
        </div>

        <div className="product-main">
          <div className="product-summary">
            <h1 className="product-title">{name}</h1>
            {rating > 0 ? (
            <div className="product-rating">
              <span className="stars" aria-label={`Rated ${rating} out of 5`}>
                <span className="stars__base" aria-hidden="true">★★★★★</span>
                <span
                  className="stars__fill"
                  style={{ width: `${(Math.min(5, rating) / 5) * 100}%` }}
                  aria-hidden="true"
                >
                  ★★★★★
                </span>
              </span>
              <span>
                ({reviewCount}{" "}
                {locale === "ar" ? "تقييم" : reviewCount === 1 ? "customer review" : "customer reviews"})
              </span>
            </div>
            ) : null}

            <p className="product-price">
              <span>{priceLabel(price)}</span>
              {comparePrice && comparePrice > price ? <del>{priceLabel(comparePrice)}</del> : null}
            </p>

            <div
              className="product-description"
              dangerouslySetInnerHTML={{ __html: safeDescription }}
            />

            <div className="product-divider" />

            <div className="product-actions">
              <div className="qty-stepper" aria-label={copy.pdpQuantity}>
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                >
                  −
                </button>
                <span aria-live="polite">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((value) => value + 1)}
                >
                  +
                </button>
              </div>
              <button className="btn btn--primary product-add" type="button" onClick={addToCart}>
                {copy.pdpAddToCart}
              </button>
            </div>

            <div className="product-divider product-divider--tight" />

            <p className="product-category-line">
              {copy.pdpCategory}: <Link to={href("/shop")}>{category}</Link>
            </p>
          </div>

          <div className="product-details">
            <div className="product-tabs" role="tablist" aria-label="Product information">
              <button
                className={`product-tab${tab === "description" ? " is-active" : ""}`}
                type="button"
                role="tab"
                aria-selected={tab === "description"}
                onClick={() => setTab("description")}
              >
                {copy.pdpDescription}
              </button>
              <button
                className={`product-tab${tab === "reviews" ? " is-active" : ""}`}
                type="button"
                role="tab"
                aria-selected={tab === "reviews"}
                onClick={() => setTab("reviews")}
              >
                {copy.pdpReviews} ({reviewCount})
              </button>
            </div>

            {tab === "description" ? (
              <div className="product-tab-panel" role="tabpanel">
                <div>
                  <div dangerouslySetInnerHTML={{ __html: safeDescription }} />
                  {details.length ? (
                    <ul>
                      {details.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                  <p>{copy.pdpShippingText}</p>
                  <p>{copy.pdpReturnsText}</p>
                </div>
              </div>
            ) : (
              <div className="product-tab-panel" role="tabpanel">
                <h2 className="product-reviews__title">
                  {reviewCount} {copy.pdpReviews} — {name}
                </h2>
                {demoProduct ? (
                  <article className="review-item">
                    <div className="review-item__head">
                      <span>{locale === "ar" ? "سارة" : "Jane Blayck"}</span>
                      <span className="review-item__meta">{locale === "ar" ? "12 مارس 2026" : "March 12, 2026"}</span>
                    </div>
                    <span className="stars" aria-label="Rated 5 out of 5">
                      <span className="stars__base" aria-hidden="true">★★★★★</span>
                      <span className="stars__fill" style={{ width: "100%" }} aria-hidden="true">★★★★★</span>
                    </span>
                    <p>
                      {locale === "ar"
                        ? "الخامة ممتازة والتفاصيل واضحة. وصل بسرعة والتغليف كان أنيق جدًا."
                        : "The weight is perfect — heavy enough to feel considered, but it still falls softly. I've worn it twice a week since it arrived."}
                    </p>
                  </article>
                ) : (
                  <p>{locale === "ar" ? "لا توجد تقييمات بعد." : "No reviews yet."}</p>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className="product-sidebar">
          <section className="rated-widget" aria-labelledby="rated-title">
            <h2 className="rated-widget__title" id="rated-title">
              {copy.topRated}
            </h2>
            <div className="rated-list">
              {topRated.map((item) => (
                <article className="mini-product" key={`rated-${item.id}`}>
                  <Link
                    className="mini-product__media"
                    to={href(`/product/${encodeURIComponent(item.slug || item.id)}`)}
                    aria-label={item.name}
                  >
                    <img src={item.image} alt={item.name} loading="lazy" />
                  </Link>
                  <div>
                    <Link
                      className="mini-product__name"
                      to={href(`/product/${encodeURIComponent(item.slug || item.id)}`)}
                    >
                      {item.name}
                    </Link>
                    <span className="mini-product__price">{priceLabel(item.price)}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <Link className="product-promo" to={href("/contact")}>
            <span className="product-promo__ring" aria-hidden="true" />
            <p className="eyebrow eyebrow--light">{copy.journalEyebrow}</p>
            <h2 className="product-promo__title">{copy.aboutTitle}</h2>
            <p className="product-promo__text">{copy.aboutText}</p>
            <p className="product-promo__signature">Alice Autumn</p>
            <p className="product-promo__role">{copy.aboutRole}</p>
            <span className="product-promo__link">{copy.pdpViewAll} →</span>
          </Link>
        </aside>
      </div>

      <section className="section products products--centered related-products">
        <div className="container">
          <header className="section-head section-head--center reveal">
            <div>
              <p className="eyebrow">{copy.pdpShop}</p>
              <h2 className="section-title">{copy.pdpRelated}</h2>
            </div>
          </header>
          <div className="product-grid">
            {related.map((card) => (
              <GarderobeCard key={`related-${card.id}`} card={card} locale={locale} />
            ))}
          </div>
        </div>
      </section>

      {lightbox ? (
        <div
          className="product-lightbox is-open"
          role="dialog"
          aria-modal="true"
          aria-label={name}
          onClick={() => setLightbox(false)}
        >
          <button
            className="product-lightbox__close"
            type="button"
            aria-label={copy.close}
            onClick={() => setLightbox(false)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
          <img src={image} alt={name} onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </div>
  );
};

export default GarderobeProduct;
