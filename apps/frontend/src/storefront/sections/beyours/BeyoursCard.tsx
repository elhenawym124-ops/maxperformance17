import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { Product } from "../../hooks/useProducts";
import { useCartStore } from "../../store/useCartStore";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import type { ByLocale, ByProduct } from "./beyoursData";
import { ByIcon, ByPrice, ByStars, useByHref } from "./beyoursShared";

type BeyoursCardProps = {
  product: Product;
  data?: ByProduct;
  currency: string;
  locale: ByLocale;
  variant?: "spec" | "basic";
  compact?: boolean;
  index?: number;
};

export const BeyoursCard: React.FC<BeyoursCardProps> = ({
  product,
  data,
  currency,
  locale,
  variant = "basic",
  compact = false,
  index = 0,
}) => {
  const href = useByHref();
  const addItem = useCartStore((state) => state.addItem);
  const isPreview =
    Boolean(resolvePreviewThemeId(window.location.search)) &&
    resolvePreviewSource(window.location.search) === "marketplace";
  const [quick, setQuick] = useState(false);
  const isAr = locale === "ar";
  const name = isAr ? String((product as Product & { nameAr?: string }).nameAr || product.name) : product.name;
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || 0;
  const image = getPrimaryProductImage(product) || "";
  const badge = data ? (isAr ? data.badgeAr : data.badge) : "";
  const badgeStyle = data?.badgeStyle || "outline";
  const discount = comparePrice > price ? Math.round((1 - price / comparePrice) * 100) : 0;

  const add = (event?: React.MouseEvent) => {
    event?.preventDefault();
    event?.stopPropagation();
    addItem(
      {
        productId: product.id,
        name,
        price,
        comparePrice: comparePrice > price ? comparePrice : undefined,
        imageUrl: image,
        quantity: 1,
      },
      { openCart: true },
    );
  };

  return (
    <article
      className={`by-card by-card--${variant} ${compact ? "is-compact" : ""}`}
      dir={isAr ? "rtl" : "ltr"}
    >
      <div className="by-card__media">
        <Link to={href(`/product/${encodeURIComponent(product.slug || product.id)}`)} aria-label={name}>
          <img src={image} alt={name} loading={index < 3 ? "eager" : "lazy"} />
        </Link>
        <div className="by-card__badges">
          {badge ? <span className={`by-badge by-badge--${badgeStyle}`}>{badge}</span> : null}
          {discount > 0 ? <span className="by-badge by-badge--sale">−{discount}%</span> : null}
        </div>
        <button type="button" className="by-card__quick" onClick={() => setQuick(true)}>
          {isAr ? "نظرة سريعة" : "Quick view"}
        </button>
      </div>

      <div className="by-card__body">
        <Link to={href(`/product/${encodeURIComponent(product.slug || product.id)}`)} className="by-card__title">
          {name}
        </Link>
        <div className="by-card__price">
          <ByPrice amount={price} compare={comparePrice} currency={currency} locale={locale} />
        </div>

        {variant === "spec" && data ? (
          <div className="by-card__specs">
            {data.specs.map((row) => (
              <div className="by-spec" key={row.label}>
                <span className="by-spec__label">{isAr ? row.labelAr : row.label}</span>
                <span className="by-spec__dots" aria-hidden="true" />
                <span className="by-spec__value">
                  <ByIcon name={row.label === "TEXTURE" ? "star" : row.label === "BEST FOR" ? "leaf" : "shield"} size={13} />
                  {isAr ? row.valueAr : row.value}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="by-card__actions">
          <button type="button" className="by-card__add" onClick={add}>
            {isAr ? "أضيفي للسلة" : "ADD TO CART"}
          </button>
        </div>
      </div>

      {quick ? (
        <div className="by-quick" role="dialog" aria-modal="true">
          <button type="button" className="by-quick__scrim" aria-label={isAr ? "إغلاق" : "Close"} onClick={() => setQuick(false)} />
          <div className="by-quick__panel">
            <button type="button" className="by-quick__close" onClick={() => setQuick(false)} aria-label={isAr ? "إغلاق" : "Close"}>
              <ByIcon name="close" size={20} />
            </button>
            <div className="by-quick__media">
              <img src={image} alt={name} />
            </div>
            <div className="by-quick__info">
              {data ? <span className="by-eyebrow">{isAr ? data.vendorAr : data.vendor}</span> : null}
              <h3>{name}</h3>
              {data && isPreview ? <ByStars rating={data.rating} count={data.reviewCount} locale={locale} /> : null}
              <ByPrice amount={price} compare={comparePrice} currency={currency} locale={locale} />
              <p>{data ? (isAr ? data.shortDescriptionAr : data.shortDescription) : (product.description || "")}</p>
              <button type="button" className="by-btn by-btn--dark" onClick={add}>
                {isAr ? "أضيفي للسلة" : "ADD TO CART"}
              </button>
              <Link className="by-quick__link" to={href(`/product/${encodeURIComponent(product.slug || product.id)}`)}>
                {isAr ? "عرض كل التفاصيل" : "View full details"} <ByIcon name="arrow" size={15} />
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
};

export default BeyoursCard;
