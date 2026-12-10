import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { OceanwpStoreCard } from "./OceanwpStoreCard";
import { Icon } from "./OceanwpStoreIcon";
import { OceanwpStoreStars } from "./OceanwpStoreStars";
import { OceanwpStorePageHeader } from "./OceanwpStorePageHeader";
import { OceanwpStoreShopSidebar } from "./OceanwpStoreShopSidebar";
import { OWS_COPY, type OwsLocale } from "./oceanwpStoreData";
import {
  formatOwsPrice,
  slugifyCategory,
  useOwsCatalog,
  type OwsProductModel,
} from "./oceanwpStoreHelpers";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

export const OceanwpStoreProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { isPreview, locale, currency, products, categories, topRated } = useOwsCatalog();
  const copy = OWS_COPY[locale as OwsLocale];
  const addItem = useCartStore((state) => state.addItem);

  const product = useMemo<OwsProductModel | undefined>(() => {
    if (!products.length) return undefined;
    return (
      products.find((item) => item.slug === id || item.id === id || item.id.endsWith(String(id))) ||
      products[0]
    );
  }, [id, products]);

  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<"description" | "reviews">("description");
  const [zoom, setZoom] = useState(false);
  const [added, setAdded] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);
  const [selectedAttrs, setSelectedAttrs] = useState<Record<string, string>>({});

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const gallery = product?.images?.length ? product.images : [];
  const thumbs = product?.thumbs?.length ? product.thumbs : gallery;

  const variants = useMemo(() => {
    const raw = product?.raw as any;
    return (raw?.variants || raw?.productVariants || []) as Array<Record<string, any>>;
  }, [product]);

  const attributeGroups = useMemo(() => {
    const groups = new Map<string, Set<string>>();
    variants.forEach((variant) => {
      const attrs = (variant.attributes || variant.attributeValues || {}) as Record<string, any>;
      Object.entries(attrs || {}).forEach(([key, value]) => {
        if (!value || typeof value === "object") return;
        if (!groups.has(key)) groups.set(key, new Set());
        groups.get(key)?.add(String(value));
      });
    });
    return Array.from(groups.entries()).map(([name, values]) => ({
      name,
      values: Array.from(values),
    }));
  }, [variants]);

  useEffect(() => {
    if (!attributeGroups.length) return;
    setSelectedAttrs((current) => {
      const next = { ...current };
      attributeGroups.forEach((group) => {
        if (!next[group.name]) next[group.name] = group.values[0];
      });
      return next;
    });
  }, [attributeGroups]);

  const selectedVariant = useMemo(() => {
    if (!variants.length) return undefined;
    return (
      variants.find((variant) => {
        const attrs = (variant.attributes || variant.attributeValues || {}) as Record<string, any>;
        return attributeGroups.every((group) => String(attrs?.[group.name] || "") === selectedAttrs[group.name]);
      }) ||
      variants[0]
    );
  }, [attributeGroups, selectedAttrs, variants]);

  useEffect(() => {
    setActiveImage(0);
    setAdded(false);
    setTab("description");
    setReviewDone(false);
  }, [product?.id]);

  useEffect(() => {
    if (!zoom) return undefined;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoom(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [zoom]);

  if (!product) {
    return (
      <div className="ows-theme">
        <div className="container" style={{ padding: "80px 0" }}>
          <p>{locale === "ar" ? "جاري تحميل المنتج…" : "Loading product…"}</p>
        </div>
      </div>
    );
  }

  const price = Number(selectedVariant?.price ?? product.price) || 0;
  const comparePrice =
    Number(selectedVariant?.comparePrice ?? product.comparePrice) > price
      ? Number(selectedVariant?.comparePrice ?? product.comparePrice)
      : undefined;
  const image = selectedVariant?.image || gallery[activeImage] || product.image;
  const features = product.features.length
    ? product.features
    : locale === "ar"
      ? ["خامات عالية الجودة", "قَصّة مريحة تناسب كل يوم", "إرجاع سهل خلال 14 يوم", "توصيل سريع لكل المحافظات"]
      : ["Premium quality materials", "Comfortable all-day fit", "Easy returns within 14 days", "Fast nationwide delivery"];

  const addToCart = () => {
    addItem(
      {
        productId: product.id,
        variantId: selectedVariant?.id,
        name: product.name,
        price,
        comparePrice,
        imageUrl: image,
        quantity,
        attributes: Object.keys(selectedAttrs).length ? selectedAttrs : undefined,
      },
      { openCart: false },
    );
    setAdded(true);
  };

  const related = (() => {
    if (!isPreview) return products.filter((item) => item.id !== product.id).slice(0, 3);
    const preferred = ["slim-sweater", "stiletto-sandal", "slim-credit"];
    return preferred
      .map((slug) => products.find((item) => item.slug === slug))
      .filter((item): item is OwsProductModel => Boolean(item));
  })();
  const activeCategorySlug = slugifyCategory(
    (isPreview ? (product.raw as any)?.ows?.category : (product.raw as any)?.category?.name) || "",
  );
  const currentUrl = typeof window !== "undefined" ? window.location.href : "";

  return (
    <div className="ows-theme ows-product-page" dir={locale === "ar" ? "rtl" : "ltr"}>
      <OceanwpStorePageHeader
        title={product.name}
        home={copy.product.home}
        trail={[
          { label: copy.product.shop, to: "/shop" },
          { label: product.name },
        ]}
        href={href}
      />

      <div className="container product-page">
        <OceanwpStoreShopSidebar
          locale={locale as OwsLocale}
          currency={currency}
          isPreview={isPreview}
          categories={categories}
          allCount={products.length}
          topRated={topRated}
          activeCategory={activeCategorySlug}
          href={href}
        />

        <div className="product-main">
          <div className="product-detail">
            <div className="product-gallery">
              <div className="gallery-main">
                {comparePrice ? <span className="product-sale">{locale === "ar" ? "خصم!" : "Sale!"}</span> : null}
                <img id="ows-pdp-image" src={image} alt={product.name} />
                <button className="zoom-btn" type="button" onClick={() => setZoom(true)} aria-label="Zoom image">
                  <Icon name="zoom" />
                </button>
              </div>
              <div className="gallery-thumbs">
                {thumbs.map((thumb, index) => (
                  <button
                    key={`${thumb}-${index}`}
                    className={`gallery-thumb ${activeImage === index ? "is-active" : ""}`.trim()}
                    type="button"
                    onClick={() => setActiveImage(index)}
                    aria-label={`View image ${index + 1}`}
                  >
                    <img src={thumb} alt={`${product.name} detail ${index + 1}`} loading="lazy" />
                  </button>
                ))}
              </div>
            </div>

            <div className="product-summary">
              {product.categories.length ? (
                <div className="product-cat">
                  {product.categories.map((category, index) => (
                    <React.Fragment key={`${category.label}-${index}`}>
                      {index > 0 ? ", " : ""}
                      <Link to={category.to}>{category.label}</Link>
                    </React.Fragment>
                  ))}
                </div>
              ) : null}
              <h1 className="product-summary__title">{product.name}</h1>
              <div className="product-summary__rating">
                <OceanwpStoreStars rating={product.rating} />
                <a
                  className="product-summary__reviews"
                  href="#ows-reviews"
                  onClick={(event) => {
                    event.preventDefault();
                    setTab("reviews");
                  }}
                >
                  {isPreview || product.rating
                    ? `1 ${copy.product.customerReview}`
                    : locale === "ar"
                      ? "لا توجد تقييمات"
                      : "No reviews yet"}
                </a>
              </div>
              <div className="price">
                {comparePrice ? <del>{formatOwsPrice(comparePrice, currency, isPreview)}</del> : null}{" "}
                {formatOwsPrice(price, currency, isPreview)}
              </div>
              <p className="product-summary__excerpt">{product.description || copy.product.noDescription}</p>

              {attributeGroups.length ? (
                <div className="ows-variant-selectors">
                  {attributeGroups.map((group) => (
                    <label key={group.name}>
                      <span>{group.name}</span>
                      <select
                        value={selectedAttrs[group.name] || ""}
                        onChange={(event) =>
                          setSelectedAttrs((current) => ({ ...current, [group.name]: event.target.value }))
                        }
                      >
                        {group.values.map((value) => (
                          <option key={value} value={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              ) : null}

              <ul className="product-features">
                {features.map((feature) => (
                  <li key={feature}>
                    <Icon name="check" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="product-form">
                <div className="qty">
                  <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity">
                    −
                  </button>
                  <input
                    type="number"
                    name="qty"
                    value={quantity}
                    min={1}
                    max={99}
                    onChange={(event) => setQuantity(Math.max(1, Math.min(99, Number(event.target.value) || 1)))}
                    aria-label="Quantity"
                  />
                  <button type="button" onClick={() => setQuantity((value) => Math.min(99, value + 1))} aria-label="Increase quantity">
                    +
                  </button>
                </div>
                {added ? (
                  <Link className="btn is-added" to={href("/cart")}>
                    {locale === "ar" ? "عرض السلة" : "View cart"}
                  </Link>
                ) : (
                  <button className="btn" type="button" onClick={addToCart}>
                    {copy.product.addToCart}
                  </button>
                )}
              </div>

              <div className="product-meta">
                <div className="product-meta__row">
                  <span className="product-meta__label">{copy.product.categories}</span>{" "}
                  <span>
                    {product.categories.map((category, index) => (
                      <React.Fragment key={`${category.label}-meta-${index}`}>
                        {index > 0 ? ", " : ""}
                        <Link to={category.to}>{category.label}</Link>
                      </React.Fragment>
                    ))}
                  </span>
                </div>
                <div className="product-meta__row">
                  <span className="product-meta__label">{copy.product.tags}</span>{" "}
                  <span>
                    {product.categories.map((category, index) => (
                      <React.Fragment key={`${category.label}-tag-${index}`}>
                        {index > 0 ? ", " : ""}
                        <Link to={category.to}>{category.label}</Link>
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="product-panel">
            <div className="product-tabs" role="tablist" aria-label="Product information">
              <button
                type="button"
                className={tab === "description" ? "is-active" : ""}
                onClick={() => setTab("description")}
                role="tab"
                aria-selected={tab === "description"}
              >
                {copy.product.description}
              </button>
              <button
                type="button"
                className={tab === "reviews" ? "is-active" : ""}
                onClick={() => setTab("reviews")}
                role="tab"
                aria-selected={tab === "reviews"}
              >
                {copy.product.reviews} ({isPreview ? 1 : 0})
              </button>
            </div>

            {tab === "description" ? (
              <div className="product-tab-panel is-active" id="ows-description">
                <h3>{copy.product.description}</h3>
                <p>{product.description || copy.product.noDescription}</p>
                <p>
                  {locale === "ar"
                    ? "قطعة مصممة لتكون ضمن أساسيات الدولاب، بتفاصيل مدروسة وخامات مريحة. راجعي دليل المقاسات إذا كنتِ بين مقاسين."
                    : "Designed to sit at the heart of a modern wardrobe, this piece is finished with considered details and made to be worn season after season. Refer to the size guide if you are between sizes."}
                </p>
              </div>
            ) : (
              <div className="product-tab-panel is-active" id="ows-reviews">
                <h3>{copy.product.reviews}</h3>
                {isPreview ? (
                  <ul className="review-list">
                    <li className="review">
                      <div className="review__head">
                        <OceanwpStoreStars rating={5} />
                        <span className="review__author">Sara M.</span>
                        <span className="review__date">April 12, 2026</span>
                      </div>
                      <p className="review__text">
                        {locale === "ar"
                          ? "جودة جميلة ومقاس مثالي. اللون أجمل على الطبيعة والتوصيل كان سريع."
                          : "Beautiful quality and a perfect fit. The colour is even richer in person and the delivery was quick."}
                      </p>
                    </li>
                  </ul>
                ) : (
                  <p className="ows-no-reviews">
                    {locale === "ar" ? "كن أول من يقيّم هذا المنتج." : "Be the first to review this product."}
                  </p>
                )}
                {reviewDone ? (
                  <p className="newsletter-message is-visible success">{copy.product.thanks}</p>
                ) : (
                  <form
                    className="review-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setReviewDone(true);
                    }}
                  >
                    <h3>{copy.product.addReview}</h3>
                    <div className="form-row">
                      <label htmlFor="ows-review-text">
                        {copy.product.yourReview} <span className="required">*</span>
                      </label>
                      <textarea id="ows-review-text" required />
                    </div>
                    <div className="form-row form-row--split">
                      <div>
                        <label htmlFor="ows-review-name">
                          {copy.product.name} <span className="required">*</span>
                        </label>
                        <input id="ows-review-name" type="text" required />
                      </div>
                      <div>
                        <label htmlFor="ows-review-email">
                          {copy.product.email} <span className="required">*</span>
                        </label>
                        <input id="ows-review-email" type="email" required />
                      </div>
                    </div>
                    <button className="btn" type="submit">{copy.product.submitReview}</button>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="product-share">
            <a className="share-item" href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(currentUrl)}`} target="_blank" rel="noreferrer" aria-label={copy.product.shareTweet}>
              <span className="share-item__icon"><Icon name="x" /></span>
              <span>{copy.product.shareTweet}</span>
            </a>
            <a className="share-item" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(currentUrl)}`} target="_blank" rel="noreferrer" aria-label={copy.product.shareFacebook}>
              <span className="share-item__icon"><Icon name="facebook" /></span>
              <span>{copy.product.shareFacebook}</span>
            </a>
            <a className="share-item" href={`https://pinterest.com/pin/create/button/?url=${encodeURIComponent(currentUrl)}`} target="_blank" rel="noreferrer" aria-label={copy.product.sharePinterest}>
              <span className="share-item__icon"><Icon name="pinterest" /></span>
              <span>{copy.product.sharePinterest}</span>
            </a>
            <a className="share-item" href={`mailto:?subject=${encodeURIComponent(product.name)}&body=${encodeURIComponent(currentUrl)}`} aria-label={copy.product.shareMail}>
              <span className="share-item__icon"><Icon name="mail" /></span>
              <span>{copy.product.shareMail}</span>
            </a>
          </div>

          <div className="related">
            <h2 className="related__title">{copy.product.related}</h2>
            <ul className="products products--three">
              {related.map((item) => (
                <OceanwpStoreCard
                  key={item.id}
                  product={item}
                  locale={locale as OwsLocale}
                  isPreview={isPreview}
                  currency={currency}
                />
              ))}
            </ul>
          </div>
        </div>
      </div>

      {zoom ? (
        <div className="ows-zoom-overlay" role="dialog" aria-modal="true" onClick={() => setZoom(false)}>
          <button type="button" className="ows-zoom-close" onClick={() => setZoom(false)} aria-label="Close">
            <Icon name="close" />
          </button>
          <img src={image} alt={product.name} onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </div>
  );
};

export default OceanwpStoreProduct;
