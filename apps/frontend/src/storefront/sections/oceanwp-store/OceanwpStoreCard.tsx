import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { Icon } from "./OceanwpStoreIcon";
import { OceanwpStoreStars } from "./OceanwpStoreStars";
import {
  formatOwsPrice,
  getOwsProductRoute,
  type OwsProductModel,
} from "./oceanwpStoreHelpers";
import type { OwsLocale } from "./oceanwpStoreData";

export const OceanwpStoreCard: React.FC<{
  product: OwsProductModel;
  locale: OwsLocale;
  isPreview: boolean;
  currency: string;
  className?: string;
}> = ({ product, locale, isPreview, currency, className = "" }) => {
  const location = useLocation();
  const addItem = useCartStore((state) => state.addItem);
  const [added, setAdded] = useState(false);
  const href = getOwsProductRoute(product, location.pathname, location.search);
  const cartHref = buildStorefrontPath(location.pathname, "/cart", location.search);
  const saleLabel = locale === "ar" ? "خصم!" : "Sale!";
  const addLabel = locale === "ar" ? "أضف للسلة" : "Add to cart";
  const viewCartLabel = locale === "ar" ? "عرض السلة" : "View cart";
  const quickViewLabel = locale === "ar" ? "نظرة سريعة" : "Quick View";

  const addToCart = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    addItem(
      {
        productId: product.id,
        name: product.name,
        price: product.price,
        comparePrice: product.comparePrice,
        imageUrl: product.image,
        quantity: 1,
      },
      { openCart: false },
    );
    setAdded(true);
  };

  const actionLabel =
    product.action === "select"
      ? locale === "ar"
        ? "اختر الخيارات"
        : "Select options"
      : product.action === "view"
        ? locale === "ar"
          ? "عرض المنتجات"
          : "View products"
        : product.action === "buy"
          ? locale === "ar"
            ? "اشترِ المنتج"
            : "Buy product"
          : addLabel;

  return (
    <li className={`product-card ${className}`.trim()} data-slug={product.slug}>
      <div className="product-media">
        <Link className="product-media__link" to={href} aria-label={product.name}>
          {product.comparePrice && product.comparePrice > product.price ? (
            <span className="product-sale">{saleLabel}</span>
          ) : null}
          <img
            className="img-main"
            src={product.image}
            alt={product.name}
            width={265}
            height={331}
            loading="lazy"
          />
          {product.hoverImage ? (
            <img
              className="img-alt"
              src={product.hoverImage}
              alt=""
              aria-hidden="true"
              loading="lazy"
            />
          ) : null}
        </Link>
        <Link className="quick-view" to={href} aria-label={quickViewLabel}>
          <Icon name="eye" />
          <span>{quickViewLabel}</span>
        </Link>
      </div>
      <div className="product-card__info">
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
        <h3 className="product-title">
          <Link to={href}>{product.name}</Link>
        </h3>
        <span className="price">
          {product.comparePrice && product.comparePrice > product.price ? (
            <del>{formatOwsPrice(product.comparePrice, currency, isPreview)}</del>
          ) : null}{" "}
          {formatOwsPrice(product.price, currency, isPreview)}
        </span>
        <OceanwpStoreStars rating={product.rating} />
        {product.action === "add" || product.action === "buy" ? (
          added ? (
            <Link className="add-to-cart is-added" to={cartHref}>
              {viewCartLabel}
            </Link>
          ) : (
            <button className="add-to-cart" type="button" onClick={addToCart}>
              {actionLabel}
            </button>
          )
        ) : (
          <Link className="add-to-cart" to={href}>
            {actionLabel}
          </Link>
        )}
      </div>
    </li>
  );
};
