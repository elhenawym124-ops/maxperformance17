import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import "./luxury-fashion.css";

export interface LuxuryFashionCardModel {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  badge?: string;
}

interface Props {
  card: LuxuryFashionCardModel;
  variant?: "list" | "grid";
  isPreview?: boolean;
}

const QuickAddIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M5 8.5h14l-1.2 11.2a1.4 1.4 0 0 1-1.4 1.3H7.6a1.4 1.4 0 0 1-1.4-1.3L5 8.5Z" />
    <path d="M9 9V6.8a3 3 0 0 1 6 0V9M12 12.5v5M9.5 15h5" strokeLinecap="round" />
  </svg>
);

export const LuxuryFashionCard: React.FC<Props> = ({ card, variant = "grid", isPreview }) => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) =>
    isPreview ? `${Math.round(value).toLocaleString("en-US")} EGP` : formatStorefrontCurrency(value, currency);
  const discount =
    card.badge ??
    (card.comparePrice && card.comparePrice > card.price
      ? `-${Math.round(((card.comparePrice - card.price) / card.comparePrice) * 100)}%`
      : "");

  const href = buildStorefrontPath(
    location.pathname,
    `/product/${encodeURIComponent(card.slug || card.id)}`,
    location.search,
  );

  const quickAdd = (event: React.MouseEvent) => {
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

  if (variant === "list") {
    return (
      <Link
        to={href}
        className="ab-plist-card ab-reveal ab-visible"
        aria-label={card.name}
      >
        <div className="ab-plist-badge-stack">
          {discount ? <span className="ab-plist-badge ab-sale-badge">{discount}</span> : null}
        </div>
        <div className="ab-plist-media">
          <img className="ab-plist-img-primary" src={card.image} alt={card.name} loading="lazy" />
          {card.hoverImage ? (
            <img className="ab-plist-img-hover" src={card.hoverImage} alt={card.name} loading="lazy" />
          ) : null}
          <button className="ab-plist-add-btn" type="button" aria-label="Add to cart" onClick={quickAdd}>
            <QuickAddIcon />
          </button>
        </div>
        <div className="ab-plist-info">
          <p className="ab-plist-name">{card.name}</p>
          <div className="ab-plist-price-row">
            {card.comparePrice && card.comparePrice > card.price ? (
              <span className="ab-price-old">{priceLabel(card.comparePrice)}</span>
            ) : null}
            <span className="ab-plist-price ab-price-sale">{priceLabel(card.price)}</span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link to={href} className="ab-pgrid-card ab-reveal ab-visible" aria-label={card.name}>
      <div className="ab-pgrid-badge-stack">
        {discount ? <span className="ab-pgrid-badge ab-sale-badge">{discount}</span> : null}
      </div>
      <div className="ab-pgrid-media">
        <img className="ab-pgrid-img-primary" src={card.image} alt={card.name} loading="lazy" />
        {card.hoverImage ? (
          <img className="ab-pgrid-img-hover" src={card.hoverImage} alt={card.name} loading="lazy" />
        ) : null}
        <button className="ab-pgrid-add-btn" type="button" aria-label="Add to cart" onClick={quickAdd}>
          <QuickAddIcon />
        </button>
      </div>
      <div className="ab-pgrid-info">
        <p className="ab-pgrid-name">{card.name}</p>
        <div className="ab-pgrid-price-row">
          {card.comparePrice && card.comparePrice > card.price ? (
            <span className="ab-price-old">{priceLabel(card.comparePrice)}</span>
          ) : null}
          <span className="ab-pgrid-price ab-price-sale">{priceLabel(card.price)}</span>
        </div>
      </div>
    </Link>
  );
};
