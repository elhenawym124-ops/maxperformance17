import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import type { Product } from "../../hooks/useProducts";
import { useProducts } from "../../hooks/useProducts";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { BY_PRODUCTS, type ByProduct } from "./beyoursData";
import { BEYOURS_PREVIEW_PRODUCTS } from "./beyoursPreviewData";

export const useBeyoursCatalog = (limit = 48) => {
  const location = useLocation();
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const { products: liveProducts, isLoading } = useProducts(
    { limit },
    null,
    { enabled: !isPreview },
  );

  const products: Product[] = isPreview ? BEYOURS_PREVIEW_PRODUCTS : liveProducts || [];

  const withData = useMemo(
    () =>
      products.map((product) => {
        const slug = product.slug || product.id;
        const data = BY_PRODUCTS.find((item) => item.slug === slug);
        return { product, data };
      }),
    [products],
  );

  return { products, withData, isPreview, isLoading };
};

export const findBeyoursData = (slug?: string | null): ByProduct | undefined =>
  BY_PRODUCTS.find((item) => item.slug === slug);
