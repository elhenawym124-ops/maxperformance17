import React from "react";
import { Link } from "react-router-dom";
import type { Product } from "../../hooks/useProducts";
import { chLocalizedProductName, chProductBadge, chProductCategories, chProductColors, chProductRating, chProductReviews } from "./chantillyHelpers";
import type { ChLocale } from "./chantillyData";
import "./chantilly.css";

const Stars: React.FC<{ rating: number }> = ({ rating }) => {
  const width = Math.max(0, Math.min(100, (rating / 5) * 100));
  return (
    <span className="ch-stars" aria-label={`${rating} out of 5 stars`}>
      <span className="ch-stars__base">★★★★★</span>
      <span className="ch-stars__fill" style={{ width: `${width}%` }}>★★★★★</span>
    </span>
  );
};

interface Props {
  product: Product;
  locale: ChLocale;
  price: (value: number | string | null | undefined) => string;
  href: (route: string) => string;
  variant?: "rail" | "grid";
}

export const ChantillyCard: React.FC<Props> = ({ product, locale, price, href }) => {
  const badge = chProductBadge(product);
  const colors = chProductColors(product);
  const more = Number((product as any).chMoreColors) || 0;
  const rating = chProductRating(product);
  const reviews = chProductReviews(product);
  const compare = Number(product.comparePrice) > Number(product.price) ? Number(product.comparePrice) : undefined;
  const isFrom = Boolean((product as any).chPriceFrom);
  const preOrder = Boolean((product as any).chPreOrder);
  const soldOut = Boolean((product as any).chSoldOut);
  const categories = chProductCategories(product);
  const badgeLabel =
    badge === "new"
      ? locale === "ar" ? "وصل حديثًا" : "New arrival"
      : badge === "sale" && compare
        ? locale === "ar"
          ? `خصم ${Math.round(((compare - Number(product.price)) / compare) * 100)}%`
          : `${Math.round(((compare - Number(product.price)) / compare) * 100)}% off`
        : badge === "soldout"
          ? locale === "ar" ? "نفد" : "Sold out"
          : badge === "preorder"
            ? locale === "ar" ? "طلب مسبق" : "Pre-order"
            : "";

  return (
    <Link
      to={href(`/product/${encodeURIComponent(product.slug || product.id)}`)}
      className="ch-card"
      aria-label={chLocalizedProductName(product, locale)}
    >
      <div className="ch-card__media">
        {badge && badge !== "preorder" && badge !== "soldout" ? (
          <span className={`ch-card__badge ch-card__badge--${badge}`}>{badgeLabel}</span>
        ) : null}
        <img src={product.images?.[0]} alt={chLocalizedProductName(product, locale)} loading="lazy" />
        {product.images?.[1] ? (
          <img className="ch-card__hover" src={product.images[1]} alt="" loading="lazy" aria-hidden="true" />
        ) : null}
        <span className="ch-card__quick">{locale === "ar" ? "شراء سريع" : "Quick buy"}</span>
      </div>
      <div className="ch-card__info">
        <p className="ch-card__name">{chLocalizedProductName(product, locale)}</p>
        <p className="ch-card__price">
          {isFrom ? <span className="ch-card__from">{locale === "ar" ? "من " : "From "}</span> : null}
          <span className={compare ? "is-sale" : ""}>{price(product.price)}</span>
          {compare ? <del>{price(compare)}</del> : null}
          {preOrder && !soldOut ? <em>{locale === "ar" ? "طلب مسبق" : "Pre-order"}</em> : null}
          {soldOut ? <em className="is-muted">{locale === "ar" ? "نفد" : "Sold out"}</em> : null}
        </p>
        {colors.length ? (
          <div className="ch-card__swatches">
            {colors.slice(0, 4).map((color) => (
              <span
                key={color.name}
                className="ch-swatch ch-swatch--small"
                style={{
                  background: color.hex || undefined,
                  backgroundImage: color.image ? `url(${color.image})` : undefined,
                }}
                title={color.name}
              />
            ))}
            {more > 0 ? <span className="ch-card__more">+ {more} {locale === "ar" ? "المزيد" : "more"}</span> : null}
          </div>
        ) : null}
        {rating > 0 ? (
          <div className="ch-card__rating">
            <Stars rating={rating} />
            {reviews > 0 ? (
              <span>{reviews} {locale === "ar" ? "تقييمات" : "reviews"}</span>
            ) : null}
          </div>
        ) : null}
        {categories.includes("swim-tops") && categories.includes("bikinis") ? (
          <span className="ch-card__category">{locale === "ar" ? "توب سباحة" : "Swim top"}</span>
        ) : null}
      </div>
    </Link>
  );
};
