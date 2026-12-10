import React, { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { buildStorefrontPath } from "../../utils/paths";
import { OceanwpStoreCard } from "./OceanwpStoreCard";
import { Icon } from "./OceanwpStoreIcon";
import { OceanwpStoreShopSidebar } from "./OceanwpStoreShopSidebar";
import { OceanwpStorePageHeader } from "./OceanwpStorePageHeader";
import { OWS_COPY, type OwsLocale } from "./oceanwpStoreData";
import { useOwsCatalog } from "./oceanwpStoreHelpers";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

const SORT_KEYS = ["default", "popularity", "rating", "latest", "price-asc", "price-desc"] as const;
type SortKey = (typeof SORT_KEYS)[number];

export const OceanwpStoreShop: React.FC = () => {
  const location = useLocation();
  const { isPreview, locale, currency, products, categories, topRated } = useOwsCatalog();
  const copy = OWS_COPY[locale as OwsLocale];
  const params = new URLSearchParams(location.search);
  const activeCategory = (params.get("category") || "").toLowerCase();
  const [sort, setSort] = useState<SortKey>((params.get("sort") as SortKey) || "default");
  const [view, setView] = useState<"grid" | "list">("grid");

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const filtered = useMemo(() => {
    const base = activeCategory
      ? products.filter((product) =>
          product.categories.some((category) => {
            const label = category.label.trim().toLowerCase();
            const raw = label.replace(/&/g, "and").replace(/[^a-z0-9\u0600-\u06ff]+/g, "-");
            return (
              label === activeCategory ||
              raw === activeCategory ||
              category.to.toLowerCase().includes(`category=${encodeURIComponent(activeCategory)}`)
            );
          }),
        )
      : products;
    const result = [...base];
    if (sort === "price-asc") result.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") result.sort((a, b) => b.price - a.price);
    if (sort === "latest") result.reverse();
    if (sort === "rating") result.sort((a, b) => b.rating - a.rating);
    if (sort === "popularity") result.sort((a, b) => b.rating - a.rating || b.price - a.price);
    return result;
  }, [activeCategory, products, sort]);

  const sortLabels: Record<SortKey, string> = {
    default: copy.shop.defaultSorting,
    popularity: copy.shop.popularity,
    rating: copy.shop.rating,
    latest: copy.shop.latest,
    "price-asc": copy.shop.priceAsc,
    "price-desc": copy.shop.priceDesc,
  };

  const categoryLink = (slug: string) => href(slug ? `/shop?category=${encodeURIComponent(slug)}` : "/shop");

  return (
    <div className="ows-theme ows-shop-page" dir={locale === "ar" ? "rtl" : "ltr"}>
      <OceanwpStorePageHeader
        title={copy.shop.title}
        subtitle={copy.shop.subtitle}
        home={copy.shop.crumbHome}
        trail={[{ label: copy.shop.crumbShop }]}
        href={href}
      />

      <div className="container shop-layout">
        <OceanwpStoreShopSidebar
          locale={locale as OwsLocale}
          currency={currency}
          isPreview={isPreview}
          categories={categories}
          allCount={products.length}
          topRated={topRated}
          activeCategory={activeCategory}
          href={href}
        />

        <div className="shop-main">
          <div className="shop-main__toolbar">
            <div className="toolbar-left">
              <div className="view-switcher" aria-label="View style">
                <button
                  className={`view-btn ${view === "grid" ? "is-active" : ""}`.trim()}
                  type="button"
                  onClick={() => setView("grid")}
                  aria-label="Grid view"
                >
                  <Icon name="grid" />
                </button>
                <button
                  className={`view-btn ${view === "list" ? "is-active" : ""}`.trim()}
                  type="button"
                  onClick={() => setView("list")}
                  aria-label="List view"
                >
                  <Icon name="list" />
                </button>
              </div>
              <label className="screen-reader-text" htmlFor="ows-shop-sort">
                {copy.shop.defaultSorting}
              </label>
              <select id="ows-shop-sort" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                {SORT_KEYS.map((key) => (
                  <option key={key} value={key}>{sortLabels[key]}</option>
                ))}
              </select>
            </div>
            <div className="toolbar-count ows-view-count">
              <span>{locale === "ar" ? "عرض:" : "VIEW:"}</span>
              <button type="button" className="is-active">12</button>
              <span className="ows-view-sep">/</span>
              <button type="button">24</button>
              <span className="ows-view-sep">/</span>
              <button type="button">ALL</button>
            </div>
          </div>

          {filtered.length ? (
            <ul className={`shop-grid ${view === "list" ? "is-list" : ""}`.trim()}>
              {filtered.map((product) => (
                <OceanwpStoreCard
                  key={product.id}
                  product={product}
                  locale={locale as OwsLocale}
                  isPreview={isPreview}
                  currency={currency}
                />
              ))}
            </ul>
          ) : (
            <div className="no-results">{copy.shop.empty}</div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OceanwpStoreShop;
