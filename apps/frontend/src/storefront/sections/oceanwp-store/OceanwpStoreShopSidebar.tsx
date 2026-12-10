import React from "react";
import { Link } from "react-router-dom";
import { OceanwpStoreStars } from "./OceanwpStoreStars";
import { OWS_COPY, type OwsLocale } from "./oceanwpStoreData";
import {
  formatOwsPrice,
  type OwsCategoryModel,
  type OwsProductModel,
} from "./oceanwpStoreHelpers";

export interface OwsShopSidebarProps {
  locale: OwsLocale;
  currency: string;
  isPreview: boolean;
  categories: OwsCategoryModel[];
  allCount: number;
  topRated: OwsProductModel[];
  activeCategory?: string;
  href: (route: string) => string;
}

export const OceanwpStoreShopSidebar: React.FC<OwsShopSidebarProps> = ({
  locale,
  currency,
  isPreview,
  categories,
  allCount,
  topRated,
  activeCategory = "",
  href,
}) => {
  const copy = OWS_COPY[locale];
  const categoryLink = (slug: string) =>
    href(slug ? `/shop?category=${encodeURIComponent(slug)}` : "/shop");

  return (
    <aside className="shop-sidebar">
      <div className="widget">
        <h3 className="widget-title">{copy.shop.filterPrice}</h3>
        <div className="price-filter">
          <div className="price-filter__track">
            <span className="price-filter__fill" />
            <span className="price-filter__handle price-filter__handle--min" />
            <span className="price-filter__handle price-filter__handle--max" />
          </div>
        </div>
        <div className="price-filter__values">
          <span>
            {copy.shop.price}: {formatOwsPrice(20, currency, isPreview)} — {formatOwsPrice(170, currency, isPreview)}
          </span>
          <button className="btn" type="button">{copy.shop.filter}</button>
        </div>
      </div>

      <div className="widget">
        <h3 className="widget-title">{copy.shop.categories}</h3>
        <ul className="category-list">
          <li className={!activeCategory ? "is-active" : ""}>
            <Link to={categoryLink("")}>{copy.shop.allProducts}</Link>
            <span className="count">{allCount}</span>
          </li>
          {categories.map((category) => (
            <li key={category.slug} className={activeCategory === category.slug ? "is-active" : ""}>
              <Link to={categoryLink(category.slug)}>{category.label}</Link>
              <span className="count">{category.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="widget">
        <h3 className="widget-title">{copy.shop.topRated}</h3>
        <ul className="mini-products">
          {topRated.map((product) => (
            <li key={product.id}>
              <Link className="mini-products__thumb" to={href(`/product/${encodeURIComponent(product.slug)}`)}>
                <img src={product.image} alt={product.name} loading="lazy" />
              </Link>
              <div className="mini-products__info">
                <Link className="mini-products__title" to={href(`/product/${encodeURIComponent(product.slug)}`)}>
                  {product.name}
                </Link>
                <OceanwpStoreStars rating={product.rating} />
                <span className="price">
                  {product.comparePrice ? <del>{formatOwsPrice(product.comparePrice, currency, isPreview)}</del> : null}{" "}
                  {formatOwsPrice(product.price, currency, isPreview)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
};
