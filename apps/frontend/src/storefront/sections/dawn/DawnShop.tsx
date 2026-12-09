import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { getVariantAttributes } from "../../utils/variants";
import { DawnProductCard } from "./DawnProductCard";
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

type SortValue = "featured" | "best" | "az" | "price-asc" | "price-desc";

const closeDetails = (event: React.MouseEvent<HTMLButtonElement>) => {
  const details = event.currentTarget.closest("details");
  details?.removeAttribute("open");
};

export const DawnShop: React.FC<DawnShopProps> = () => {
  const [searchParams] = useSearchParams();
  const categoryParam = (searchParams.get("category") || "").trim().toLowerCase();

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
        if (attributes.Color) set.add(attributes.Color);
      });
    });
    return [...set].slice(0, 24);
  }, [products]);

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
      list = list.filter((product) => {
        const price = Number(product.price) || 0;
        if (priceBand === "under-3000") return price < 3000;
        if (priceBand === "3000-4500") return price >= 3000 && price <= 4500;
        if (priceBand === "over-4500") return price > 4500;
        return true;
      });
    }

    if (color !== "all") {
      list = list.filter((product) => {
        const variants = product.productVariants || product.variants || [];
        return variants.some((variant) => getVariantAttributes(variant).Color === color);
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
  }, [products, categoryParam, availability, priceBand, color, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const title = categoryParam
    ? CATEGORY_TITLES[categoryParam] ||
      products.find((product) => product.category?.name)?.category?.name ||
      "المتجر"
    : "كل المنتجات";

  return (
    <div className="dawn-shop" dir="rtl">
      <div className="dawn-wrap">
        <h1 className="dawn-shop__title">{title}</h1>

        <div className="dawn-shop__toolbar">
          <div className="dawn-filters">
            <span className="dawn-filters__label">فلتر:</span>

            <details className="dawn-filter">
              <summary>
                <span>التوفر</span>
                <Chevron />
              </summary>
              <div className="dawn-filter__panel">
                {[
                  ["all", "الكل"],
                  ["in", "متوفر"],
                  ["out", "غير متوفر"],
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
                <span>السعر</span>
                <Chevron />
              </summary>
              <div className="dawn-filter__panel">
                {[
                  ["all", "الكل"],
                  ["under-3000", "أقل من ٣٠٠٠ ج.م"],
                  ["3000-4500", "٣٠٠٠ – ٤٥٠٠ ج.م"],
                  ["over-4500", "أكثر من ٤٥٠٠ ج.م"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`dawn-filter__option${priceBand === value ? " is-active" : ""}`}
                    onClick={(event) => {
                      setPriceBand(value);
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
                <span>اللون</span>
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
                  الكل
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
            <span className="dawn-sort__label">ترتيب حسب:</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortValue)}
              aria-label="ترتيب المنتجات"
            >
              <option value="featured">المميز</option>
              <option value="best">الأكثر مبيعًا</option>
              <option value="az">أبجديًا، أ-ي</option>
              <option value="price-asc">السعر، من الأقل للأعلى</option>
              <option value="price-desc">السعر، من الأعلى للأقل</option>
            </select>
            <span className="dawn-shop__count">
              {filtered.length} {filtered.length === 1 ? "منتج" : "منتج"}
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
              <nav className="dawn-pagination" aria-label="تصفح الصفحات">
                <button
                  type="button"
                  className="dawn-pagination__btn"
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  aria-label="السابق"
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
                  aria-label="التالي"
                >
                  <Arrow dir="next" />
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          <p className="dawn-shop__empty">مفيش منتجات مطابقة للفلاتر دي.</p>
        )}
      </div>
    </div>
  );
};

export default DawnShop;
