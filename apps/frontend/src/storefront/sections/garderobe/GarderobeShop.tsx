import React, { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { formatStorefrontCurrency } from "../../utils/currency";
import { getStorefrontLocale } from "../../i18n";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { GarderobeCard, type GarderobeCardModel } from "./GarderobeCard";
import { GARDEROBE_PREVIEW_PRODUCTS, getGarderobeCopy } from "./garderobeData";
import "./garderobe.css";

type ShopCard = GarderobeCardModel & {
  ratingValue: number;
  categoryKey: string;
};

const GarderobeShop: React.FC = () => {
  const location = useLocation();
  const locale = getStorefrontLocale(location.search);
  const copy = getGarderobeCopy(locale);
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";
  const params = new URLSearchParams(location.search);
  const activeCategory = (params.get("category") || "").toLowerCase();

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) => formatStorefrontCurrency(value, currency);

  const { products: liveProducts } = useProducts({ limit: 100 }, null, { enabled: !isPreview });

  const cards = useMemo<ShopCard[]>(() => {
    if (isPreview) {
      return GARDEROBE_PREVIEW_PRODUCTS.map((item) => ({
        id: item.id,
        slug: item.slug,
        name: locale === "ar" ? item.nameAr : item.name,
        price: item.price,
        comparePrice: item.comparePrice,
        image: item.image,
        category: locale === "ar" ? item.categoryAr : item.category,
        categoryKey: item.category.toLowerCase(),
        rating: item.rating,
        ratingValue: item.rating,
        reviews: item.reviews,
        badge: item.badge,
      }));
    }
    return (liveProducts || []).map((item) => {
      const categoryName =
        (item.category as { name?: string } | undefined)?.name ||
        (item as { categoryName?: string }).categoryName ||
        "";
      return {
        id: item.id,
        slug: item.slug || item.id,
        name: item.name,
        price: Number(item.price) || 0,
        comparePrice: Number(item.comparePrice) || undefined,
        image: getPrimaryProductImage(item) || "",
        hoverImage: item.images?.[1] || undefined,
        category: categoryName,
        categoryKey: categoryName.toLowerCase(),
        rating: Number((item as { rating?: number }).rating) || undefined,
        ratingValue: Number((item as { rating?: number }).rating) || 0,
        reviews: Number((item as { reviewCount?: number }).reviewCount) || undefined,
      };
    });
  }, [isPreview, liveProducts, locale]);

  const maxPrice = useMemo(
    () => Math.max(70, ...cards.map((card) => Math.ceil(card.price || 0))),
    [cards],
  );
  const [minPrice, setMinPrice] = useState(0);
  const [maxPriceValue, setMaxPriceValue] = useState<number | null>(null);
  const [sort, setSort] = useState("featured");
  const effectiveMaxPrice = maxPriceValue ?? maxPrice;

  const categories = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    cards.forEach((card) => {
      if (!card.category) return;
      const existing = map.get(card.categoryKey);
      map.set(card.categoryKey, {
        label: card.category,
        count: (existing?.count || 0) + 1,
      });
    });
    return Array.from(map.entries()).map(([key, value]) => ({ key, ...value }));
  }, [cards]);

  const filtered = useMemo(() => {
    const result = cards.filter((card) => {
      const inCategory =
        !activeCategory || card.categoryKey === activeCategory || card.categoryKey.includes(activeCategory);
      const inPrice = card.price >= minPrice && card.price <= effectiveMaxPrice;
      return inCategory && inPrice;
    });
    if (sort === "price-asc") result.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") result.sort((a, b) => b.price - a.price);
    if (sort === "name-asc") result.sort((a, b) => a.name.localeCompare(b.name));
    return result;
  }, [activeCategory, cards, effectiveMaxPrice, minPrice, sort]);

  const topRated = useMemo(
    () =>
      [...cards]
        .sort((a, b) => (b.ratingValue || 0) - (a.ratingValue || 0))
        .slice(0, 3),
    [cards],
  );

  const resetFilters = () => {
    setMinPrice(0);
    setMaxPriceValue(null);
    setSort("featured");
  };

  return (
    <div className="garderobe-scope garderobe-shop-page">
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link to={href("/")}>{copy.homeCrumb}</Link>
            <span className="sep">/</span>
            <span aria-current="page">{copy.shopCrumb}</span>
          </nav>
          <h1>{copy.shopTitle}</h1>
        </div>
      </section>

      <section className="shop-section">
        <div className="container shop-layout">
          <aside className="shop-sidebar" aria-label={copy.filters}>
            <div className="filter-block">
              <h2 className="filter-title">{copy.filters}</h2>
              <ul className="category-filter">
                <li>
                  <Link
                    to={href("/shop")}
                    className={!activeCategory ? "is-active" : ""}
                    aria-pressed={!activeCategory}
                  >
                    {copy.allPieces} <span className="count">{String(cards.length).padStart(2, "0")}</span>
                  </Link>
                </li>
                {categories.map((category) => (
                  <li key={category.key}>
                    <Link
                      to={href(`/shop?category=${encodeURIComponent(category.key)}`)}
                      className={activeCategory === category.key ? "is-active" : ""}
                      aria-pressed={activeCategory === category.key}
                    >
                      {category.label} <span className="count">{String(category.count).padStart(2, "0")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="filter-block">
              <h2 className="filter-title">{copy.filterByPrice}</h2>
              <div className="price-slider">
                <span className="price-slider__track" aria-hidden="true" />
                <span
                  className="price-slider__fill"
                  aria-hidden="true"
                  style={{
                    insetInlineStart: `${(minPrice / maxPrice) * 100}%`,
                    insetInlineEnd: `${100 - (effectiveMaxPrice / maxPrice) * 100}%`,
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={maxPrice}
                  step={1}
                  value={minPrice}
                  onChange={(event) => {
                    const next = Math.min(Number(event.target.value), maxPriceValue);
                    setMinPrice(next);
                  }}
                  aria-label={copy.minPrice}
                />
                <input
                  type="range"
                  min={0}
                  max={maxPrice}
                  step={1}
                  value={effectiveMaxPrice}
                  onChange={(event) => {
                    const next = Math.max(Number(event.target.value), minPrice);
                    setMaxPriceValue(next);
                  }}
                  aria-label={copy.maxPrice}
                />
              </div>
              <div className="price-values">
                <span>{priceLabel(minPrice)}</span>
                <span>{priceLabel(effectiveMaxPrice)}</span>
              </div>
              <button className="filter-reset" type="button" onClick={resetFilters}>
                {copy.resetFilters}
              </button>
            </div>

            <div className="filter-block filter-block--rated">
              <h2 className="filter-title">{copy.topRated}</h2>
              <div className="mini-list">
                {topRated.map((card) => (
                  <article className="mini-product" key={`top-${card.id}`}>
                    <Link
                      className="mini-product__media"
                      to={href(`/product/${encodeURIComponent(card.slug || card.id)}`)}
                      aria-label={card.name}
                    >
                      <img src={card.image} alt={card.name} loading="lazy" />
                    </Link>
                    <div>
                      <Link
                        className="mini-product__name"
                        to={href(`/product/${encodeURIComponent(card.slug || card.id)}`)}
                      >
                        {card.name}
                      </Link>
                      <span className="mini-product__price">{priceLabel(card.price)}</span>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </aside>

          <div className="shop-main">
            <div className="shop-toolbar">
              <p className="shop-results">
                {copy.showing} {filtered.length} / {cards.length} {copy.pieces}
              </p>
              <div className="shop-sort">
                <label htmlFor="garderobe-sort">{copy.sortBy}</label>
                <select id="garderobe-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="featured">{copy.sortFeatured}</option>
                  <option value="price-asc">{copy.sortPriceAsc}</option>
                  <option value="price-desc">{copy.sortPriceDesc}</option>
                  <option value="name-asc">{copy.sortNameAsc}</option>
                </select>
              </div>
            </div>

            <div className="shop-grid">
              {filtered.map((card) => (
                <GarderobeCard
                  key={`shop-${card.id}`}
                  card={card}
                  locale={locale}
                  className="shop-card"
                />
              ))}
            </div>

            {filtered.length === 0 ? <p className="shop-empty">{copy.noProducts}</p> : null}
          </div>
        </div>
      </section>
    </div>
  );
};

export default GarderobeShop;
