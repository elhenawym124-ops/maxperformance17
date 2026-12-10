import React from "react";
import { Link, useLocation } from "react-router-dom";
import type { Product } from "../../hooks/useProducts";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { formatStorefrontCurrency } from "../../utils/currency";
import { getPrimaryProductImage } from "../../utils/productImages";

type KadenceCardProps = {
  product: Product;
  currency: string;
  locale: "ar" | "en";
  list?: boolean;
};

const localizedName = (product: Product, locale: "ar" | "en") =>
  locale === "ar"
    ? String((product as Product & { nameAr?: string }).nameAr || product.name)
    : product.name;

export const KadenceCard: React.FC<KadenceCardProps> = ({ product, currency, locale, list }) => {
  const location = useLocation();
  const addItem = useCartStore((state) => state.addItem);
  const slug = product.slug || product.id;
  const href = buildStorefrontPath(location.pathname, `/product/${encodeURIComponent(slug)}`, location.search);
  const image = getPrimaryProductImage(product) || "";
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || 0;

  const quickAdd = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    addItem(
      {
        productId: product.id,
        name: localizedName(product, locale),
        price,
        comparePrice: comparePrice > price ? comparePrice : undefined,
        imageUrl: image,
        quantity: 1,
      },
      { openCart: true },
    );
  };

  return (
    <article className={`kd-card${list ? " kd-card--list" : ""}`} dir={locale === "en" ? "ltr" : "rtl"}>
      <Link to={href} className="kd-card__media" aria-label={localizedName(product, locale)}>
        <img src={image} alt={localizedName(product, locale)} loading="lazy" />
      </Link>
      <div className="kd-card__body">
        <Link to={href} className="kd-card__title">
          {localizedName(product, locale)}
        </Link>
        <div className="kd-card__price">
          <span>{formatStorefrontCurrency(price, currency)}</span>
          {comparePrice > price ? <del>{formatStorefrontCurrency(comparePrice, currency)}</del> : null}
        </div>
        <button type="button" className="kd-card__add" onClick={quickAdd}>
          {locale === "en" ? "Add to cart" : "أضف للسلة"}
        </button>
      </div>
    </article>
  );
};

export default KadenceCard;
