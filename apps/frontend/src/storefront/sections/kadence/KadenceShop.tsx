import React, { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { KADENCE_PREVIEW_PRODUCTS } from "../../preview/kadencePreviewData";
import type { Product } from "../../hooks/useProducts";
import { KadenceCard } from "./KadenceCard";
import "./kadence.css";

const GridIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="2" y="2" width="6.2" height="6.2" />
    <rect x="11.8" y="2" width="6.2" height="6.2" />
    <rect x="2" y="11.8" width="6.2" height="6.2" />
    <rect x="11.8" y="11.8" width="6.2" height="6.2" />
  </svg>
);
const ListIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="2" y="3" width="16" height="3" />
    <rect x="2" y="8.5" width="16" height="3" />
    <rect x="2" y="14" width="16" height="3" />
  </svg>
);

export const KadenceShop: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { locale } = useStorefrontLocale("ar");
  const isAr = locale !== "en";
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const { products: liveProducts, isLoading } = useProducts({ limit: 60 }, null, { enabled: !isPreview });
  const source: Product[] = isPreview ? KADENCE_PREVIEW_PRODUCTS : liveProducts || [];
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";

  const [sort, setSort] = useState("default");
  const [view, setView] = useState<"grid" | "list">("grid");

  const products = useMemo(() => {
    const next = [...source];
    if (sort === "price-asc") next.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "price-desc") next.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === "newest") next.reverse();
    return next;
  }, [source, sort]);

  return (
    <div className="kd-theme kd-shop" dir={isAr ? "rtl" : "ltr"}>
      <div className="kd-container kd-shop__inner">
        <div className="kd-shop__toolbar">
          <p className="kd-shop__count">
            {isAr ? `عرض كل ${products.length} منتجات` : `Showing all ${products.length} results`}
          </p>
          <div className="kd-shop__tools">
            <label className="kd-shop__sort">
              <span className="sr-only">{isAr ? "ترتيب" : "Sort"}</span>
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="default">{isAr ? "ترتيب افتراضي" : "Default sorting"}</option>
                <option value="price-asc">{isAr ? "السعر: من الأقل" : "Price: low to high"}</option>
                <option value="price-desc">{isAr ? "السعر: من الأعلى" : "Price: high to low"}</option>
                <option value="newest">{isAr ? "الأحدث" : "Newest"}</option>
              </select>
            </label>
            <div className="kd-shop__view" role="group" aria-label={isAr ? "عرض" : "View"}>
              <button
                type="button"
                className={view === "grid" ? "is-active" : ""}
                aria-label={isAr ? "شبكة" : "Grid"}
                onClick={() => setView("grid")}
              >
                <GridIcon />
              </button>
              <button
                type="button"
                className={view === "list" ? "is-active" : ""}
                aria-label={isAr ? "قائمة" : "List"}
                onClick={() => setView("list")}
              >
                <ListIcon />
              </button>
            </div>
          </div>
        </div>

        {isLoading && !isPreview ? (
          <p className="kd-shop__loading">{isAr ? "جاري تحميل المنتجات…" : "Loading products…"}</p>
        ) : products.length ? (
          <div className={`kd-shop__grid${view === "list" ? " kd-shop__grid--list" : ""}`}>
            {products.map((product) => (
              <KadenceCard key={product.id} product={product} currency={currency} locale={locale} list={view === "list"} />
            ))}
          </div>
        ) : (
          <div className="kd-shop__empty">
            <p>{isAr ? "مفيش منتجات متاحة حاليًا." : "No products available yet."}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default KadenceShop;
