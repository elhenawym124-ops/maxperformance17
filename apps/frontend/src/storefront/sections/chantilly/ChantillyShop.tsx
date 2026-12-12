import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useChantillyCatalog, filterChantillyProducts } from "./chantillyHelpers";
import { ChantillyCard } from "./ChantillyCard";
import { CH_SHOP_COPY, CH_SHOP_TILES, CH_STORY_IMAGE, chPick } from "./chantillyData";
import "./chantilly.css";

type SortKey = "featured" | "price-asc" | "price-desc" | "new";

export const ChantillyShop: React.FC = () => {
  const location = useLocation();
  const { locale, products, price, href, categories } = useChantillyCatalog();
  const params = new URLSearchParams(location.search);
  const category = (params.get("category") || "").toLowerCase();
  const sortParam = (params.get("sort") || "featured") as SortKey;
  const [sort, setSort] = useState<SortKey>(sortParam);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [category, sort]);

  const filtered = useMemo(() => {
    const base = filterChantillyProducts(products, category);
    const result = [...base];
    if (sort === "price-asc") result.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "price-desc") result.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === "featured") {
      const order = ["sunsets-seaaq-77-forever-tankini", "sunsets-blck-51-muse-halter", "sunsets-seaaq-24b-bali-bottom", "swim-systems-momir-t525-bridget-bandeau"];
      result.sort((a, b) => {
        const ai = order.indexOf(String(a.slug));
        const bi = order.indexOf(String(b.slug));
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    }
    return result;
  }, [category, products, sort]);

  const perPage = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pageItems = filtered.slice((page - 1) * perPage, page * perPage);
  const categoryLabel = categories.find((item) => item.id === category)?.name;

  return (
    <div className="ch-theme ch-shop" dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="ch-page-head ch-container">
        <h1>{categoryLabel || chPick(CH_SHOP_COPY.title, locale)}</h1>
        <p>{chPick(CH_SHOP_COPY.description, locale)}</p>
      </header>

      <section className="ch-shop-tiles ch-container--wide">
        {CH_SHOP_TILES.map((tile) => (
          <Link key={tile.id} to={href(tile.to)} className="ch-shop-tile">
            <img src={tile.image} alt={chPick(tile.title, locale)} loading="lazy" />
            <div className="ch-shop-tile__shade" />
            <div>
              <h2>{chPick(tile.title, locale)}</h2>
              <span>{locale === "ar" ? "تسوقي المجموعة" : "Shop Collection"}</span>
            </div>
          </Link>
        ))}
      </section>

      <div className="ch-toolbar ch-container--wide">
        <button type="button" className="ch-filter-btn" onClick={() => setFilterOpen((open) => !open)} aria-expanded={filterOpen}>
          <span className="ch-filter-icon">☰</span> {chPick(CH_SHOP_COPY.filter, locale)}
        </button>
        <p>{filtered.length} {chPick(CH_SHOP_COPY.products, locale)}</p>
        <label className="ch-sort">
          <span className="ch-sr-only">{chPick(CH_SHOP_COPY.sort, locale)}</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            aria-label={chPick(CH_SHOP_COPY.sort, locale)}
          >
            <option value="featured">{locale === "ar" ? "مميز" : "Featured"}</option>
            <option value="price-asc">{locale === "ar" ? "السعر: من الأقل" : "Price, low to high"}</option>
            <option value="price-desc">{locale === "ar" ? "السعر: من الأعلى" : "Price, high to low"}</option>
            <option value="new">{locale === "ar" ? "الأحدث" : "Date, new to old"}</option>
          </select>
        </label>
      </div>

      {filterOpen ? (
        <div className="ch-filter-row ch-container--wide">
          <Link className={!category ? "is-active" : ""} to={href("/shop")}>{locale === "ar" ? "الكل" : "All"}</Link>
          {categories.map((item) => (
            <Link key={item.id} className={category === item.id ? "is-active" : ""} to={href(`/shop?category=${item.id}`)}>
              {locale === "ar" ? item.nameAr : item.name}
            </Link>
          ))}
        </div>
      ) : null}

      <section className="ch-grid ch-container--wide">
        {pageItems.map((product) => (
          <ChantillyCard key={product.id} product={product} locale={locale} price={price} href={href} variant="grid" />
        ))}
      </section>

      {pageItems.length === 0 ? <p className="ch-empty ch-container">{chPick(CH_SHOP_COPY.empty, locale)}</p> : null}

      {totalPages > 1 ? (
        <nav className="ch-pagination" aria-label="Pagination">
          {page > 1 ? (
            <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))}>{locale === "ar" ? "السابق" : "Prev"}</button>
          ) : null}
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => (
            <button key={number} type="button" className={page === number ? "is-active" : ""} onClick={() => setPage(number)}>{number}</button>
          ))}
          {page < totalPages ? (
            <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>{locale === "ar" ? "التالي" : "Next"}</button>
          ) : null}
        </nav>
      ) : null}

      <section className="ch-story-banner">
        <img src={CH_STORY_IMAGE} alt="" loading="lazy" />
        <div className="ch-story-banner__shade" />
        <div className="ch-story-banner__content">
          <h2>{chPick(CH_SHOP_COPY.storyTitle, locale)}</h2>
          <Link to={href("/shop?category=one-pieces")} className="ch-btn ch-btn--outline-light">
            {chPick(CH_SHOP_COPY.storyCta, locale)}
          </Link>
        </div>
      </section>
    </div>
  );
};

export default ChantillyShop;
