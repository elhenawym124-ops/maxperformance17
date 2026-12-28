import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontTheme } from "../../engine/ThemeProvider";
import { useStorefrontLocale } from "../../i18n";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import {
  CHANTILLY_PREVIEW_CATEGORIES,
  CHANTILLY_PREVIEW_PRODUCTS,
  CHANTILLY_THEME_ID,
  type ChantillyCategory,
  type ChantillyColorSwatch,
} from "../../preview/chantillyPreviewData";
import type { Product } from "../../hooks/useProducts";
import type { ChLocale } from "./chantillyData";

const CATEGORY_ALIASES: Record<string, string> = {
  bikinis: "bikinis",
  bikini: "bikinis",
  "swim bottoms": "bikinis",
  bottoms: "bikinis",
  "one pieces": "one-pieces",
  "one-pieces": "one-pieces",
  "one piece": "one-pieces",
  "one-piece": "one-pieces",
  swimwear: "one-pieces",
  "swim tops": "swim-tops",
  "swim-tops": "swim-tops",
  tops: "swim-tops",
  beachwear: "beachwear",
  "cover-ups": "beachwear",
  coverups: "beachwear",
};

const toCategorySlug = (value?: string | null) => {
  const key = String(value || "").trim().toLowerCase();
  if (!key) return "";
  if (CATEGORY_ALIASES[key]) return CATEGORY_ALIASES[key];
  if (key.includes("bikini")) return "bikinis";
  if (key.includes("one") && key.includes("piece")) return "one-pieces";
  if (key.includes("top")) return "swim-tops";
  if (key.includes("cover") || key.includes("beach") || key.includes("tunic")) return "beachwear";
  return "";
};

export const chLocalizedProductName = (product: Product, locale: ChLocale) =>
  (locale === "ar" && (product as any).chNameAr) || product.name;

export const chLocalizedProductDescription = (product: Product, locale: ChLocale) =>
  (locale === "ar" && (product as any).chDescriptionAr) ||
  product.description ||
  "";

export const chProductColors = (product: Product): ChantillyColorSwatch[] => {
  const stored = (product as any).chColors as ChantillyColorSwatch[] | undefined;
  if (Array.isArray(stored) && stored.length) return stored;
  const variants = (product.variants || product.productVariants || []) as Array<Record<string, any>>;
  const seen = new Set<string>();
  const colors: ChantillyColorSwatch[] = [];
  variants.forEach((variant) => {
    const attrs = (variant['attributes'] || variant['attributeValues'] || {}) as Record<string, any>;
    const name = String(attrs['Color'] || attrs['color'] || attrs["اللون"] || "").trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    colors.push({ name });
  });
  if (!colors.length) colors.push({ name: "Black", hex: "#141414" }, { name: "White", hex: "#f7f4ed" });
  return colors.slice(0, 4);
};

export const chProductSizes = (product: Product): string[] => {
  const stored = (product as any).chSizes;
  if (Array.isArray(stored) && stored.length) return stored;
  const variants = (product.variants || product.productVariants || []) as Array<Record<string, any>>;
  const seen = new Set<string>();
  const sizes: string[] = [];
  variants.forEach((variant) => {
    const attrs = (variant['attributes'] || variant['attributeValues'] || {}) as Record<string, any>;
    const name = String(attrs['Size'] || attrs['size'] || attrs["المقاس"] || "").trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    sizes.push(name);
  });
  return sizes.length ? sizes : ["XS", "S", "M", "L", "XL"];
};

export const chProductRating = (product: Product) =>
  Number((product as any).chRating ?? (product as any).rating) || 0;

export const chProductReviews = (product: Product) =>
  Number((product as any).chReviewCount ?? (product as any).reviewCount ?? (product as any).reviewsCount) || 0;

export const chProductBadge = (product: Product): "new" | "sale" | "soldout" | "preorder" | null => {
  const extra = product as any;
  if (extra.chSoldOut) return "soldout";
  if (extra.chNewArrival) return "new";
  if (extra.chPreOrder) return "preorder";
  if (Number(product.comparePrice) > Number(product.price)) return "sale";
  return null;
};

export const chProductCategories = (product: Product): string[] => {
  const stored = (product as any).chCategories;
  if (Array.isArray(stored) && stored.length) return stored;
  const primary = toCategorySlug(product.category?.id || product.category?.name || product.categoryId);
  return primary ? [primary] : [];
};

export const formatChantillyPrice = (
  value: number | string | null | undefined,
  currency: string,
  isPreview: boolean,
  locale: ChLocale,
): string => {
  const amount = Number(value) || 0;
  if (isPreview) {
    const formatted = amount.toFixed(2).replace(".", ",");
    return `€${formatted}`;
  }
  return formatStorefrontCurrency(amount, currency, locale === "ar" ? "ar-EG" : "en-US");
};

export const formatChantillyAttributes = (
  attributes: Record<string, string> | null | undefined,
  locale: ChLocale,
): string => {
  if (!attributes) return "";
  const keyLabels: Record<string, string> = {
    color: locale === "ar" ? "اللون" : "Color",
    size: locale === "ar" ? "المقاس" : "Size",
    "اللون": "اللون",
    "المقاس": "المقاس",
  };
  return Object.entries(attributes)
    .map(([key, value]) => `${keyLabels[key.toLowerCase()] || key}: ${value}`)
    .join(" · ");
};

export const useChantillyCountdown = () => {
  const deadline = useMemo(() => {
    const date = new Date();
    date.setHours(23, 59, 59, 999);
    return date.getTime();
  }, []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const diff = Math.max(0, deadline - now);
  const totalSeconds = Math.floor(diff / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};

export const useChantillyCatalog = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { theme } = useStorefrontTheme();
  const { locale } = useStorefrontLocale(theme.defaultLocale);
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    previewThemeId === CHANTILLY_THEME_ID &&
    resolvePreviewSource(location.search) === "marketplace";

  const { products: liveProducts, isLoading } = useProducts(
    { limit: 100 },
    null,
    { enabled: !isPreview },
  );

  const currency =
    (settings as any)?.storefront?.settings?.currency ||
    (settings as any)?.company?.currency ||
    "EGP";

  const products = useMemo<Product[]>(() => {
    const source = isPreview ? CHANTILLY_PREVIEW_PRODUCTS : liveProducts || [];
    return source.map((product) => {
      const primary = chProductCategories(product)[0] || "bikinis";
      const categoryName =
        CHANTILLY_PREVIEW_CATEGORIES.find((category) => category.id === primary)?.name ||
        product.category?.name ||
        "Bikinis";
      return {
        ...product,
        categoryId: primary,
        category: { id: primary, name: categoryName },
      };
    });
  }, [isPreview, liveProducts]);

  const categories = useMemo<ChantillyCategory[]>(() => {
    if (isPreview) {
      return CHANTILLY_PREVIEW_CATEGORIES.map((category) => ({
        ...category,
        name: locale === "ar" ? category.nameAr : category.name,
      }));
    }
    return CHANTILLY_PREVIEW_CATEGORIES.map((category) => ({
      ...category,
      name: locale === "ar" ? category.nameAr : category.name,
    }));
  }, [isPreview, locale]);

  const href = useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const price = useCallback(
    (value: number | string | null | undefined) =>
      formatChantillyPrice(value, currency, isPreview, locale as ChLocale),
    [currency, isPreview, locale],
  );

  return {
    isPreview,
    isLoading,
    locale: locale as ChLocale,
    currency,
    products,
    categories,
    href,
    price,
  };
};

export const filterChantillyProducts = (products: Product[], category?: string | null) => {
  const key = String(category || "").trim().toLowerCase();
  if (!key) return products;
  return products.filter((product) => chProductCategories(product).includes(key));
};
