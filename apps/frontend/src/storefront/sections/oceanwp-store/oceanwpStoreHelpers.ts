import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useProducts, type Product } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontTheme } from "../../engine/ThemeProvider";
import { useStorefrontLocale } from "../../i18n";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import {
  OWS_DEMO_CATEGORIES,
  OWS_DEMO_PRODUCTS,
  OWS_THEME_ID,
  type OwsLocale,
} from "./oceanwpStoreData";

export interface OwsCategoryModel {
  label: string;
  slug: string;
  count: number;
}

export interface OwsProductModel {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  images: string[];
  thumbs: string[];
  categories: Array<{ label: string; to: string }>;
  action: "add" | "select" | "view" | "buy";
  rating: number;
  description: string;
  features: string[];
  raw: Product;
}

export const slugifyCategory = (value: string): string =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const useOwsCatalog = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { theme } = useStorefrontTheme();
  const { locale } = useStorefrontLocale(theme.defaultLocale);
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    previewThemeId === OWS_THEME_ID &&
    resolvePreviewSource(location.search) === "marketplace";

  const { products: liveProducts, isLoading } = useProducts(
    { limit: 100 },
    null,
    { enabled: !isPreview },
  );

  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    "EGP";

  const source = isPreview ? OWS_DEMO_PRODUCTS : liveProducts;

  const products = useMemo<OwsProductModel[]>(() => {
    return (source || []).map((product) => {
      const demo = isPreview ? (product.ows as Record<string, any> | undefined) : undefined;
      const name = (locale === "ar" && demo?.nameAr) || product.name;
      const primarySlug = demo?.category || product.category?.name || "";
      const secondSlug = demo?.secondCategory || "";
      const primaryCategory =
        locale === "ar" && demo?.categoryAr ? demo.categoryAr : primarySlug;
      const secondCategory =
        locale === "ar" && demo?.secondCategoryAr ? demo.secondCategoryAr : secondSlug;
      const categories: Array<{ label: string; to: string }> = [];
      if (primaryCategory) {
        categories.push({
          label: primaryCategory,
          to: buildStorefrontPath(
            location.pathname,
            `/shop?category=${encodeURIComponent(slugifyCategory(primarySlug || primaryCategory))}`,
            location.search,
          ),
        });
      }
      if (secondCategory) {
        categories.push({
          label: secondCategory,
          to: buildStorefrontPath(
            location.pathname,
            `/shop?category=${encodeURIComponent(slugifyCategory(secondSlug || secondCategory))}`,
            location.search,
          ),
        });
      }

      const action: OwsProductModel["action"] =
        demo?.action ||
        (Array.isArray(product.variants) && product.variants.length > 0
          ? "select"
          : "add");
      const images = (demo
        ? [demo.cardImage, demo.hoverImage].filter(Boolean)
        : product.images || []) as string[];
      const fallback = "/assets/themes/tpl-124-oceanwp-store/media/products/dress-265x331.png";
      const image = demo?.cardImage || getPrimaryProductImage(product) || images[0] || fallback;
      const rawImages = (product.images || []) as string[];
      const gallery = rawImages.length ? rawImages : [image];
      const thumbs = demo?.thumbs?.length ? demo.thumbs : gallery;

      return {
        id: product.id,
        slug: product.slug || product.id,
        name,
        price: Number(product.price) || 0,
        comparePrice:
          Number(product.comparePrice) > Number(product.price)
            ? Number(product.comparePrice)
            : undefined,
        image,
        hoverImage: demo?.hoverImage || rawImages[1] || undefined,
        images: gallery,
        thumbs,
        categories,
        action,
        rating: demo?.rating ?? (Number((product as { rating?: number }).rating) || 0),
        description:
          (locale === "ar" && demo?.descriptionAr) ||
          product.description ||
          "",
        features:
          (locale === "ar" && demo?.featuresAr) ||
          demo?.features ||
          [],
        raw: product,
      };
    });
  }, [isPreview, locale, location.pathname, location.search, source]);

  const categories = useMemo<OwsCategoryModel[]>(() => {
    if (isPreview) {
      return OWS_DEMO_CATEGORIES.map((category) => ({
        label: locale === "ar" ? category.labelAr : category.label,
        slug: category.slug,
        count: category.count,
      }));
    }
    const counts = new Map<string, { label: string; count: number }>();
    products.forEach((product) => {
      const name = product.categories[0]?.label || "";
      if (!name) return;
      const slug = slugifyCategory(name);
      const current = counts.get(slug);
      counts.set(slug, { label: name, count: (current?.count || 0) + 1 });
    });
    return Array.from(counts.entries())
      .map(([slug, value]) => ({ slug, ...value }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [isPreview, locale, products]);

  const topRated = useMemo(() => {
    if (isPreview) {
      const order = ["armor-twist", "slim-sweater", "flowy-blouse", "casual-dress"];
      return order
        .map((slug) => products.find((product) => product.slug === slug))
        .filter((product): product is OwsProductModel => Boolean(product));
    }
    return products.slice(0, 4);
  }, [isPreview, products]);

  const bestSelling = useMemo(() => products.slice(0, 4), [products]);
  const newArrivals = useMemo(() => products.slice(4, 8), [products]);

  return {
    isPreview,
    isLoading,
    locale: locale as OwsLocale,
    currency,
    products,
    categories,
    topRated,
    bestSelling,
    newArrivals,
  };
};

export const formatOwsPrice = (
  value: number | string | null | undefined,
  currency: string,
  isPreview: boolean,
): string => {
  const amount = Number(value) || 0;
  if (isPreview) {
    return `$${amount.toFixed(2)}`;
  }
  return formatStorefrontCurrency(amount, currency);
};

export const getDemoProductBySlug = (idOrSlug?: string): Product | undefined =>
  OWS_DEMO_PRODUCTS.find(
    (product) => product.slug === idOrSlug || product.id === idOrSlug,
  );

export const getOwsProductModel = (
  product: Product | undefined,
  locale: OwsLocale,
  isPreview: boolean,
  pathname: string,
  search: string,
): OwsProductModel | undefined => {
  if (!product) return undefined;
  const demo = isPreview ? (product.ows as Record<string, any> | undefined) : undefined;
  const name = (locale === "ar" && demo?.nameAr) || product.name;
  const primarySlug = demo?.category || product.category?.name || "";
  const secondSlug = demo?.secondCategory || "";
  const primaryCategory =
    locale === "ar" && demo?.categoryAr ? demo.categoryAr : primarySlug;
  const secondCategory =
    locale === "ar" && demo?.secondCategoryAr ? demo.secondCategoryAr : secondSlug;
  const categories: Array<{ label: string; to: string }> = [];
  if (primaryCategory) {
    categories.push({
      label: primaryCategory,
      to: buildStorefrontPath(
        pathname,
        `/shop?category=${encodeURIComponent(slugifyCategory(primarySlug || primaryCategory))}`,
        search,
      ),
    });
  }
  if (secondCategory) {
    categories.push({
      label: secondCategory,
      to: buildStorefrontPath(
        pathname,
        `/shop?category=${encodeURIComponent(slugifyCategory(secondSlug || secondCategory))}`,
        search,
      ),
    });
  }
  const rawImages = (product.images || []) as string[];
  const fallback = "/assets/themes/tpl-124-oceanwp-store/media/products/dress-504x673.png";
  const gallery = rawImages.length ? rawImages : [fallback];
  return {
    id: product.id,
    slug: product.slug || product.id,
    name,
    price: Number(product.price) || 0,
    comparePrice:
      Number(product.comparePrice) > Number(product.price)
        ? Number(product.comparePrice)
        : undefined,
    image: demo?.cardImage || gallery[0] || fallback,
    hoverImage: demo?.hoverImage || gallery[1] || undefined,
    images: gallery,
    thumbs: demo?.thumbs?.length ? demo.thumbs : gallery,
    categories,
    action: demo?.action || (product.variants?.length ? "select" : "add"),
    rating: demo?.rating ?? (Number((product as { rating?: number }).rating) || 0),
    description:
      (locale === "ar" && demo?.descriptionAr) ||
      product.description ||
      "",
    features:
      (locale === "ar" && demo?.featuresAr) ||
      demo?.features ||
      [],
    raw: product,
  };
};

export const getOwsProductRoute = (
  product: OwsProductModel,
  pathname: string,
  search: string,
): string =>
  buildStorefrontPath(
    pathname,
    `/product/${encodeURIComponent(product.slug || product.id)}`,
    search,
  );

export const getOwsShopRoute = (
  pathname: string,
  search: string,
  query = "",
): string =>
  buildStorefrontPath(pathname, `/shop${query ? `?${query}` : ""}`, search);
