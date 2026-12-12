import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { BY_BRANDS, BY_COLLECTIONS, byPick } from "./beyoursData";
import { BeyoursCard } from "./BeyoursCard";
import { ByIcon, useByHref, useByLocale } from "./beyoursShared";
import { useBeyoursCatalog } from "./useBeyoursCatalog";
import "./beyours.css";

const MEDIA = "/assets/themes/tpl-033-skincare-derme-editorial/media";

type SortKey = "featured" | "price-asc" | "price-desc" | "new";

export const BeyoursShop: React.FC = () => {
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const href = useByHref();
  const { settings } = useStorefrontSettings();
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const { withData } = useBeyoursCatalog(48);
  const [params, setParams] = useSearchParams();
  const category = params.get("category") || "all";
  const [sort, setSort] = useState<SortKey>("featured");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filtered = useMemo(() => {
    const list = withData.filter(({ data }) => (category === "all" ? true : data?.category === category));
    if (sort === "price-asc") return [...list].sort((a, b) => Number(a.product.price) - Number(b.product.price));
    if (sort === "price-desc") return [...list].sort((a, b) => Number(b.product.price) - Number(a.product.price));
    return list;
  }, [withData, category, sort]);

  const setCategory = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("category");
    else next.set("category", value);
    setParams(next, { replace: true });
    setFiltersOpen(false);
  };

  return (
    <div className="by-theme by-shop" dir={isAr ? "rtl" : "ltr"}>
      <section className="by-shophero">
        <img src={`${MEDIA}/statement.jpg`} alt="" />
        <div className="by-shophero__shade" />
        <div className="by-shell by-shophero__content">
          <span className="by-eyebrow">{isAr ? "المجموعة" : "COLLECTION"}</span>
          <h1 className="by-display">{isAr ? "العناية بالبشرة" : "SKINCARE"}</h1>
        </div>
      </section>

      <section className="by-shopintro">
        <div className="by-shell">
          <p>
            {isAr
              ? "تنظيف لطيف وعميق يهيّئ البشرة لامتصاص المكوّنات الفعّالة، دون الإخلال بتوازن الحموضة أو الترطيب."
              : "Gentle but thorough cleansing optimally prepares the skin to absorb nourishing and protective active ingredients, without upsetting its natural pH or moisture balance."}
          </p>
        </div>
      </section>

      <section className="by-shopbrands">
        <div className="by-shell by-shopbrands__rail">
          {BY_BRANDS.slice(0, 4).map((brand, index) => (
            <a className="by-shopbrand" href={href("/shop")} key={brand.name}>
              <img src={`${MEDIA}/category-${index + 1}.jpg`} alt="" loading="lazy" />
              <span>{brand.name}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="by-section by-shopgrid">
        <div className="by-shell">
          <div className="by-section__head by-section__head--title">
            <h2 className="by-display">{isAr ? "اختيارات المحرر" : "EDITOR'S PICKS"}</h2>
            <div className="by-shopgrid__toolbar">
              <button type="button" className="by-filterbtn" onClick={() => setFiltersOpen((value) => !value)}>
                <ByIcon name="menu" size={16} /> {isAr ? "فلترة" : "Filter"}
              </button>
              <label className="by-sort">
                <span>{isAr ? "ترتيب" : "Sort"}</span>
                <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                  <option value="featured">{isAr ? "المميزة" : "Featured"}</option>
                  <option value="new">{isAr ? "الأحدث" : "Newest"}</option>
                  <option value="price-asc">{isAr ? "السعر: الأقل أولاً" : "Price, low to high"}</option>
                  <option value="price-desc">{isAr ? "السعر: الأعلى أولاً" : "Price, high to low"}</option>
                </select>
              </label>
            </div>
          </div>

          <div className="by-shopgrid__chips">
            {[
              { id: "all", label: { ar: "الكل", en: "All" } },
              { id: "cleanse", label: { ar: "تنظيف", en: "Cleanse" } },
              { id: "treat", label: { ar: "علاج", en: "Treat" } },
              { id: "protect", label: { ar: "حماية", en: "Protect" } },
            ].map((chip) => (
              <button
                type="button"
                key={chip.id}
                className={category === chip.id ? "is-active" : ""}
                onClick={() => setCategory(chip.id)}
              >
                {byPick(chip.label, locale)}
              </button>
            ))}
            <span className="by-shopgrid__count">
              {filtered.length} {isAr ? "منتج" : "products"}
            </span>
          </div>

          {filtersOpen ? (
            <div className="by-shopgrid__filters">
              <div>
                <h3>{isAr ? "نوع البشرة" : "SKIN TYPE"}</h3>
                {["dry", "oily", "sensitive", "normal"].map((item) => (
                  <label key={item}>
                    <input type="checkbox" /> {item}
                  </label>
                ))}
              </div>
              <div>
                <h3>{isAr ? "السعر" : "PRICE"}</h3>
                <input type="range" min={0} max={6000} defaultValue={6000} />
              </div>
              <div>
                <h3>{isAr ? "الماركة" : "BRAND"}</h3>
                {BY_BRANDS.slice(0, 4).map((brand) => (
                  <label key={brand.name}>
                    <input type="checkbox" /> {brand.name}
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="by-grid by-grid--4 by-shopgrid__grid">
            {filtered.map(({ product, data }, index) => (
              <BeyoursCard
                key={product.id}
                product={product}
                data={data}
                currency={currency}
                locale={locale}
                index={index}
              />
            ))}
          </div>

          {!filtered.length ? (
            <p className="by-shopgrid__empty">
              {isAr ? "لا توجد منتجات في هذا التصنيف بعد." : "No products in this category yet."}
            </p>
          ) : null}

          <div className="by-collections__strip">
            {BY_COLLECTIONS.slice(0, 3).map((collection) => (
              <a href={href(`/shop?collection=${collection.slug}`)} key={collection.slug}>
                <img src={collection.image} alt="" loading="lazy" />
                <span>{byPick(collection.title, locale)}</span>
                <ByIcon name="arrow" size={16} />
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default BeyoursShop;
