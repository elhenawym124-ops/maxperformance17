import React, { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { LUXURY_FASHION_PREVIEW_PRODUCTS } from "../../preview/luxuryFashionPreviewData";
import { LuxuryFashionCard, type LuxuryFashionCardModel } from "./LuxuryFashionCard";
import "./luxury-fashion.css";

const SORT_OPTIONS = ["Highest Rate", "Lowest Price", "Highest Price", "Newest"];

const LuxuryFashionShop: React.FC = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const category = (params.get("category") || "").toLowerCase();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview = Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const { products: liveProducts } = useProducts({ limit: 100 }, null, { enabled: !isPreview });
  const source = useMemo(
    () => (isPreview ? LUXURY_FASHION_PREVIEW_PRODUCTS : liveProducts) || [],
    [isPreview, liveProducts],
  );

  const cards = useMemo<LuxuryFashionCardModel[]>(
    () =>
      source.map((product) => ({
        id: product.id,
        slug: product.slug || product.id,
        name: product.name,
        price: Number(product.price) || 0,
        comparePrice: Number(product.comparePrice) || undefined,
        image: getPrimaryProductImage(product) || "",
        hoverImage: product.images?.[1] || undefined,
      })),
    [source],
  );

  const [sort, setSort] = useState(SORT_OPTIONS[0]);

  const filtered = useMemo(() => {
    const base = category
      ? cards.filter((card) => {
          const product = source.find((item) => item.id === card.id);
          const id = String(product?.category?.id || product?.categoryId || "").toLowerCase();
          const name = String(product?.category?.name || "").toLowerCase();
          return id === category || name === category;
        })
      : cards;
    const result = [...base];
    if (sort === "Lowest Price") result.sort((a, b) => a.price - b.price);
    if (sort === "Highest Price") result.sort((a, b) => b.price - a.price);
    if (sort === "Newest") result.sort((a, b) => (source.findIndex((p) => p.id === b.id) - source.findIndex((p) => p.id === a.id)));
    return result;
  }, [cards, category, sort, source]);

  const title = category === "women" ? "Women's Collections" : category === "men" ? "Men's Collections" : "Shop All";

  return (
    <div className="lf-theme lf-shop">
      <div className="container_class lf-shop-main">
        <div className="content_container !py-0">
          <nav className="ab-breadcrumbs" aria-label="Breadcrumb">
            <ol className="ab-breadcrumbs-list">
              <li className="ab-breadcrumbs-item">
                <Link to={href("/")}>Home</Link>
                <span className="ab-breadcrumbs-sep">/</span>
              </li>
              <li className="ab-breadcrumbs-item ab-breadcrumbs-current" aria-current="page">
                {title}
              </li>
            </ol>
          </nav>

          <div className="category_section_header mb-7 flex items-center justify-between pt-3">
            <h1 className="text-2xl font-bold text-heading category_section_header_title inline-flex pb-1">{title}</h1>
            <div className="lf-sort-wrap">
              <select
                className="lf-sort-select"
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                aria-label="Sort products"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="lf-shop-chips">
            {[
              { label: "All", value: "" },
              { label: "Women", value: "women" },
              { label: "Men", value: "men" },
            ].map((item) => (
              <Link
                key={item.label}
                to={href(item.value ? `/shop?category=${item.value}` : "/shop")}
                className={`lf-chip${category === item.value ? " is-active" : ""}`}
              >
                {item.label}
              </Link>
            ))}
          </div>

          <section className="ab-pgrid lf-shop-grid">
            <div className="ab-pgrid-wrap ab-pgrid-wrap--no-hero">
              {filtered.map((card) => (
                <LuxuryFashionCard key={`shop-${card.id}`} card={card} variant="grid" isPreview={isPreview} />
              ))}
            </div>
          </section>

          {filtered.length === 0 ? <p className="lf-shop-empty">No products in this collection yet.</p> : null}
        </div>
      </div>\n    </div>
  );
};

export default LuxuryFashionShop;
