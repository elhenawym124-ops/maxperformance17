import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { getVariantAttributes } from "../../utils/variants";
import { DawnProductCard, readDawnSetting, useDawnText } from "./DawnProductCard";
import "./dawn.css";

type DawnShopProps = {
  section?: { variant?: string };
  settings?: Record<string, unknown>;
};

const PAGE_SIZE = 16;

const Chevron: React.FC = () => (
  <svg viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Arrow: React.FC<{ dir: "next" | "prev" }> = ({ dir }) => (
  <svg viewBox="0 0 14 10" fill="none" aria-hidden="true">
    <path
      d={dir === "next" ? "M9 1l4 4-4 4M13 5H1" : "M5 1L1 5l4 4M1 5h12"}
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CATEGORY_TITLES: Record<string, string> = {
  bags: "شنط",
  shoes: "أحذية",
  "mini-bags": "شنط ميني",
  "shoulder-bags": "شنط كتف",
};

type PriceBand = {
  value: string;
  label: string;
  min: number;
  max: number | null;
};

const DEFAULT_PRICE_BANDS: PriceBand[] = [
  { value: "under-3000", label: "أقل من ٣٠٠٠ ج.م", min: 0, max: 3000 },
  { value: "3000-4500", label: "٣٠٠٠ – ٤٥٠٠ ج.م", min: 3000, max: 4500 },
  { value: "over-4500", label: "أكثر من ٤٥٠٠ ج.م", min: 4500, max: null },
];

const readCategoryTitles = (settings?: Record<string, unknown>): Record<string, string> => {
  const value = settings?.["categoryTitles"];
  if (!value || typeof value !== "object" || Array.isArray(value)) return CATEGORY_TITLES;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, label]) => typeof label === "string" && label.trim())
    .map(([key, label]) => [key.toLowerCase(), String(label).trim()] as const);
  return { ...CATEGORY_TITLES, ...Object.fromEntries(entries) };
};

const readPriceBands = (settings?: Record<string, unknown>): PriceBand[] => {
  const value = settings?.["priceBands"];
  if (!Array.isArray(value)) return DEFAULT_PRICE_BANDS;
  const bands = value
    .map((band) => {
      if (!band || typeof band !== "object" || Array.isArray(band)) return null;
      const record = band as Record<string, unknown>;
      const bandValue = typeof record.value === "string" ? record.value.trim() : "";
      const label = typeof record.label === "string" ? record.label.trim() : "";
      const min = Number(record.min);
      const max = record.max === null || record.max === undefined ? null : Number(record.max);
      if (!bandValue || !label || !Number.isFinite(min) || (max !== null && !Number.isFinite(max))) {
        return null;
      }
      return { value: bandValue, label, min, max };
    })
    .filter((band): band is PriceBand => Boolean(band));
  return bands.length ? bands : DEFAULT_PRICE_BANDS;
};

type SortValue = "featured" | "best" | "az" | "price-asc" | "price-desc";

const closeDetails = (event: React.MouseEvent<HTMLButtonElement>) => {
  const details = event.currentTarget.closest("details");
  details?.removeAttribute("open");
};

export const DawnShop: React.FC<DawnShopProps> = ({ settings }) => {
  const { dir, t } = useDawnText();
  const [searchParams] = useSearchParams();
  const categoryParam = (searchParams.get("category") || "").trim().toLowerCase();
  const filterKey = readDawnSetting(settings, "filterAttributeKey", "Color");
  const filterLabel = readDawnSetting(
    settings,
    "filterAttributeLabel",
    filterKey === "Color" ? t("اللون", "Color") : filterKey,
  );
  const shopTitle = readDawnSetting(settings, "title", t("كل المنتجات", "All products"));
  const categoryTitles = useMemo(() => readCategoryTitles(settings), [settings]);
  const priceBands = useMemo(() => readPriceBands(settings), [settings]);

  const { products, isLoading } = useProducts({
    limit: 60,
    category: categoryParam || undefined,
  });

  const [availability, setAvailability] = useState("all");
  const [priceBand, setPriceBand] = useState("all");
  const [color, setColor] = useState("all");
  const [sort, setSort] = useState<SortValue>("featured");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [availability, priceBand, color, sort, categoryParam]);

  const colors = useMemo(() => {
    const set = new Set<string>();
    products.forEach((product) => {
      const variants = product.productVariants || product.variants || [];
      variants.forEach((variant) => {
        const attributes = getVariantAttributes(variant);
        if (attributes[filterKey]) set.add(attributes[filterKey]);
      });
    });
    return [...set].slice(0, 24);
  }, [products, filterKey]);

  const filtered = useMemo(() => {
    let list = products;

    if (categoryParam) {
      list = list.filter((product) => {
        const category = product.category as
          | { id?: string; name?: string; slug?: string }
          | undefined;
        const values = [category?.id, category?.name, category?.slug, product.categoryId]
          .filter((value): value is string => Boolean(value && String(value).trim()))
          .map((value) => String(value).toLowerCase());
        return values.some(
          (value) => value === categoryParam || value.includes(categoryParam),
        );
      });
    }

    if (availability !== "all") {
      list = list.filter((product) => {
        const stock = Number((product as Record<string, unknown>)["stock"]);
        const out =
          (product as Record<string, unknown>)["demoBadge"] === "sold-out" ||
          (product as Record<string, unknown>)["isSoldOut"] === true ||
          (Number.isFinite(stock) && stock <= 0);
        return availability === "out" ? out : !out;
      });
    }

    if (priceBand !== "all") {
      const band = priceBands.find((item) => item.value === priceBand);
      if (band) {
        list = list.filter((product) => {
          const price = Number(product.price) || 0;
          return price >= band.min && (band.max === null || price <= band.max);
        });
      }
    }

    if (color !== "all") {
      list = list.filter((product) => {
        const variants = product.productVariants || product.variants || [];
        return variants.some((variant) => getVariantAttributes(variant)[filterKey] === color);
      });
    }

    if (sort === "az") {
      list = [...list].sort((left, right) => left.name.localeCompare(right.name, "ar"));
    } else if (sort === "price-asc") {
      list = [...list].sort((left, right) => Number(left.price) - Number(right.price));
    } else if (sort === "price-desc") {
      list = [...list].sort((left, right) => Number(right.price) - Number(left.price));
    } else if (sort === "best") {
      list = [...list].sort(
        (left, right) =>
          Number((right as Record<string, unknown>)["sold"] || 0) -
          Number((left as Record<string, unknown>)["sold"] || 0),
      );
    }

    return list;
  }, [products, categoryParam, availability, priceBand, color, sort, priceBands, filterKey]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const title = categoryParam
    ? categoryTitles[categoryParam] ||
      products.find((product) => product.category?.name)?.category?.name ||
      shopTitle
    : shopTitle;

  return (
    <div className="dawn-shop" dir={dir}>
      <div className="dawn-wrap">
        <h1 className="dawn-shop__title">{title}</h1>

        <div className="dawn-shop__toolbar">
          <div className="dawn-filters">
            <span className="dawn-filters__label">{t("فلتر:", "Filter:")}</span>

            <details className="dawn-filter">
              <summary>
                <span>{t("التوفر", "Availability")}</span>
                <Chevron />
              </summary>
              <div className="dawn-filter__panel">
                {[
                  ["all", t("الكل", "All")],
                  ["in", t("متوفر", "In stock")],
                  ["out", t("غير متوفر", "Out of stock")],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`dawn-filter__option${availability === value ? " is-active" : ""}`}
                    onClick={(event) => {
                      setAvailability(value);
                      closeDetails(event);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </details>

            <details className="dawn-filter">
              <summary>
                <span>{t("السعر", "Price")}</span>
                <Chevron />
              </summary>
              <div className="dawn-filter__panel">
                <button
                  type="button"
                  className={`dawn-filter__option${priceBand === "all" ? " is-active" : ""}`}
                  onClick={(event) => {
                    setPriceBand("all");
                    closeDetails(event);
                  }}
                >
                  {t("الكل", "All")}
                </button>
                {priceBands.map((band) => (
                  <button
                    key={band.value}
                    type="button"
                    className={`dawn-filter__option${priceBand === band.value ? " is-active" : ""}`}
                    onClick={(event) => {
                      setPriceBand(band.value);
                      closeDetails(event);
                    }}
                  >
                    {band.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="dawn-filter">
              <summary>
                <span>{filterLabel}</span>
                <Chevron />
              </summary>
              <div className="dawn-filter__panel">
                <button
                  type="button"
                  className={`dawn-filter__option${color === "all" ? " is-active" : ""}`}
                  onClick={(event) => {
                    setColor("all");
                    closeDetails(event);
                  }}
                >
                  {t("الكل", "All")}
                </button>
                {colors.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`dawn-filter__option${color === value ? " is-active" : ""}`}
                    onClick={(event) => {
                      setColor(value);
                      closeDetails(event);
                    }}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </details>
          </div>

          <div className="dawn-sort">
            <span className="dawn-sort__label">{t("ترتيب حسب:", "Sort by:")}</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortValue)}
              aria-label={t("ترتيب المنتجات", "Sort products")}
            >
              <option value="featured">{t("المميز", "Featured")}</option>
              <option value="best">{t("الأكثر مبيعًا", "Best selling")}</option>
              <option value="az">{t("أبجديًا، أ-ي", "Alphabetically")}</option>
              <option value="price-asc">{t("السعر، من الأقل للأعلى", "Price, low to high")}</option>
              <option value="price-desc">{t("السعر، من الأعلى للأقل", "Price, high to low")}</option>
            </select>
            <span className="dawn-shop__count">
              {filtered.length} {t("منتج", "products")}
            </span>
          </div>
        </div>

        {isLoading ? (
          <ul className="dawn-grid dawn-grid--four" aria-busy="true">
            {Array.from({ length: 8 }).map((_, index) => (
              <li key={index} className="dawn-card" aria-hidden="true">
                <span className="dawn-card__media" />
              </li>
            ))}
          </ul>
        ) : visible.length > 0 ? (
          <>
            <ul className="dawn-grid dawn-grid--four">
              {visible.map((product, index) => (
                <li key={product.id || product.slug || index}>
                  <DawnProductCard product={product} priority={index < 4} />
                </li>
              ))}
            </ul>

            {totalPages > 1 ? (
              <nav className="dawn-pagination" aria-label={t("تصفح الصفحات", "Pages")}>
                <button
                  type="button"
                  className="dawn-pagination__btn"
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  aria-label={t("السابق", "Previous")}
                >
                  <Arrow dir="prev" />
                </button>
                {Array.from({ length: totalPages }).map((_, index) => {
                  const pageNumber = index + 1;
                  return (
                    <button
                      key={pageNumber}
                      type="button"
                      className={`dawn-pagination__btn${pageNumber === currentPage ? " is-active" : ""}`}
                      onClick={() => setPage(pageNumber)}
                      aria-current={pageNumber === currentPage ? "page" : undefined}
                    >
                      {pageNumber}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="dawn-pagination__btn"
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage === totalPages}
                  aria-label={t("التالي", "Next")}
                >
                  <Arrow dir="next" />
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          <p className="dawn-shop__empty">
            {t("مفيش منتجات مطابقة للفلاتر دي.", "No products match these filters.")}
          </p>
        )}
      </div>
    </div>
  );
};

export default DawnShop;
