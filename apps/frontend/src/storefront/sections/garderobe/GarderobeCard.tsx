import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import type { StorefrontLocale } from "../../i18n/types";
import { getGarderobeCopy } from "./garderobeData";
import "./garderobe.css";

export interface GarderobeCardModel {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  category?: string;
  rating?: number;
  reviews?: number;
  badge?: string;
}

interface Props {
  card: GarderobeCardModel;
  locale: StorefrontLocale;
  className?: string;
  showCategory?: boolean;
}

const Stars: React.FC<{ rating?: number }> = ({ rating }) => {
  const value = Math.max(0, Math.min(5, Number(rating) || 0));
  if (value <= 0) return null;
  const width = `${(value / 5) * 100}%`;
  return (
    <span className="stars" aria-label={`Rated ${value} out of 5`}>
      <span className="stars__base" aria-hidden="true">★★★★★</span>
      <span className="stars__fill" style={{ width }} aria-hidden="true">★★★★★</span>
    </span>
  );
};

export const GarderobeCard: React.FC<Props> = ({
  card,
  locale,
  className = "",
  showCategory = true,
}) => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const copy = getGarderobeCopy(locale);
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) => formatStorefrontCurrency(value, currency);
  const href = buildStorefrontPath(
    location.pathname,
    `/product/${encodeURIComponent(card.slug || card.id)}`,
    location.search,
  );
  const onSale = Boolean(card.comparePrice && card.comparePrice > card.price);

  const quickAdd = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    addItem(
      {
        productId: card.id,
        name: card.name,
        price: card.price,
        comparePrice: card.comparePrice,
        imageUrl: card.image,
        quantity: 1,
      },
      { openCart: true },
    );
  };

  return (
    <article className={`product-card reveal ${className}`.trim()}>
      <div className="product-card__media">
        {onSale || card.badge ? <span className="badge">{card.badge || "SALE"}</span> : null}
        <Link to={href} aria-label={card.name}>
          <img src={card.image} alt={card.name} loading="lazy" />
        </Link>
        {card.hoverImage ? (
          <img className="product-card__hover" src={card.hoverImage} alt="" aria-hidden="true" loading="lazy" />
        ) : null}
      </div>
      <div className="product-card__body">
        <h3 className="product-card__title">
          <Link to={href}>{card.name}</Link>
        </h3>
        <p className="price">
          <span>{priceLabel(card.price)}</span>
          {card.comparePrice && card.comparePrice > card.price ? (
            <del>{priceLabel(card.comparePrice)}</del>
          ) : null}
        </p>
        <Stars rating={card.rating} />
        {showCategory && card.category ? <p className="product-card__cat">{card.category}</p> : null}
        <button className="btn btn--cart" type="button" onClick={quickAdd}>
          {copy.pdpAddToCart}
        </button>
      </div>
    </article>
  );
};
