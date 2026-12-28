import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { canOrderWithoutStock } from "../product-info/stockAvailability";
import type { Product } from "../../hooks/useProducts";

export const DawnArrowIcon: React.FC = () => (
  <svg viewBox="0 0 14 10" fill="none" aria-hidden="true" focusable="false">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M8.537.808a.5.5 0 01.817-.162l4 4a.5.5 0 010 .708l-4 4a.5.5 0 11-.708-.708L11.793 5.5H1a.5.5 0 010-1h10.793L8.646 1.354a.5.5 0 01-.109-.546z"
      fill="currentColor"
    />
  </svg>
);

/** Direction and inline copy for the active storefront language. */
export const useDawnText = () => {
  const { locale } = useStorefrontLocale();
  const isEnglish = locale === "en";
  return {
    dir: isEnglish ? ("ltr" as const) : ("rtl" as const),
    t: (ar: string, en: string) => (isEnglish ? en : ar),
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const resolveDawnProductHref = (
  pathname: string,
  search: string,
  product: { slug?: string | null; id?: string | null },
): string => {
  const key = product.slug || product.id || "";
  return buildStorefrontPath(pathname, `/product/${encodeURIComponent(String(key))}`, search);
};

export const DawnPrice: React.FC<{ product: Product }> = ({ product }) => {
  const { settings } = useStorefrontSettings();
  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    "EGP";
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || 0;
  const onSale = comparePrice > price && price > 0;

  return (
    <span className={`dawn-card__price${onSale ? " dawn-card__price--sale" : ""}`}>
      {onSale ? <s>{formatStorefrontCurrency(comparePrice, currency)}</s> : null}
      <span>{formatStorefrontCurrency(price, currency)}</span>
    </span>
  );
};

type StockRules = Parameters<typeof canOrderWithoutStock>[0];

/** Same answer as the order API: stock 0 only matters when the product cannot be ordered without it. */
export const isDawnSoldOut = (product: Product): boolean => {
  const { demoBadge, isSoldOut, stock } = product as Record<string, unknown>;
  if (String(demoBadge || "").trim() === "sold-out" || isSoldOut === true) return true;
  const rules = product as StockRules;
  const noStock = (value: unknown) => typeof value === "number" && value <= 0;
  const variants = product.productVariants || product.variants || [];
  return variants.length > 0
    ? variants.every((variant) => noStock(variant["stock"]) && !canOrderWithoutStock(rules, variant as StockRules))
    : noStock(stock) && !canOrderWithoutStock(rules);
};

interface DawnProductCardProps {
  product: Product;
  priority?: boolean;
  mediaClassName?: string;
  className?: string;
}

export const DawnProductCard: React.FC<DawnProductCardProps> = ({
  product,
  priority = false,
  mediaClassName,
  className,
}) => {
  const location = useLocation();
  const { t } = useDawnText();
  const images = Array.isArray(product.images)
    ? product.images.filter((src): src is string => typeof src === "string" && Boolean(src.trim()))
    : [];
  const primary = images[0] || "";
  const hover = images[1] || "";

  const demoBadge = String((product as Record<string, unknown>)["demoBadge"] || "").trim();
  const outOfStock = isDawnSoldOut(product);
  const comparePrice = Number(product.comparePrice) || 0;
  const price = Number(product.price) || 0;
  const onSale = comparePrice > price && price > 0;
  const badge = outOfStock
    ? t("نفدت الكمية", "Sold out")
    : onSale || demoBadge === "sale"
      ? t("خصم", "Sale")
      : "";
  const badgeClass = outOfStock ? "" : " dawn-badge--sale";

  return (
    <Link
      to={resolveDawnProductHref(location.pathname, location.search, product)}
      className={`dawn-card dawn-card--product${className ? ` ${className}` : ""}`}
    >
      <span className={`dawn-card__media${mediaClassName ? ` ${mediaClassName}` : ""}`}>
        {primary ? (
          <img
            className={`dawn-card__img dawn-card__img--main${hover ? " dawn-has-alt" : ""}`}
            src={primary}
            alt={product.name || ""}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
          />
        ) : null}
        {hover ? (
          <img
            className="dawn-card__img dawn-card__img--alt"
            src={hover}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : null}
        {badge ? <span className={`dawn-badge${badgeClass}`}>{badge}</span> : null}
      </span>
      <span className="dawn-card__body">
        <span className="dawn-card__title">{product.name}</span>
        <DawnPrice product={product} />
      </span>
    </Link>
  );
};

export const pickDawnProduct = (
  products: Product[],
  slug: string,
  fallbackIndex = 0,
): Product | undefined =>
  products.find((product) => product.slug === slug || product.id === slug) ||
  products[fallbackIndex];

export const readDawnSetting = (
  settings: Record<string, unknown> | undefined,
  key: string,
  fallback: string,
): string => {
  const value = settings?.[key];
  return typeof value === "string" && value.trim() ? value : fallback;
};

export const readDawnArray = <T,>(
  settings: Record<string, unknown> | undefined,
  key: string,
): T[] => {
  const value = settings?.[key];
  return Array.isArray(value) ? (value as T[]) : [];
};

export const isDawnRecord = isRecord;
