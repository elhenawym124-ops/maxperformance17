import { useState, useEffect, useMemo } from "react";
import { companyAwareApi } from "../../../services/companyAwareApi";
import { getImageCandidates } from "../../../utils/imageUrl";
import { Product, PosApiProduct } from "./types";
import { shopCode } from "./posCodes";

interface UsePosProductsOptions {
  t: (key: string) => string;
}

export function usePosProducts({ t }: UsePosProductsOptions) {
  const [rows, setRows] = useState<PosApiProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(t("posPage.all"));

  useEffect(() => {
    const load = async () => {
      try {
        const all: PosApiProduct[] = [];
        let cursor = "";
        do {
          const res = await companyAwareApi.get<any>(
            `/pos/catalog${cursor ? `?cursor=${cursor}` : ""}`,
          );
          all.push(...(res.data?.data?.products || []));
          cursor = res.data?.data?.nextCursor || "";
        } while (cursor);
        setRows(all);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const products = useMemo<Product[]>(
    () =>
      rows.map((p) => {
        const variants = Array.isArray(p.variants)
          ? p.variants.map((v) => ({
              id: v.id,
              name: v.name,
              sku: v.sku ?? null,
              barcode: v.barcode ?? null,
              price: v.price == null ? null : Number(v.price),
              stock: Number(v.stock || 0),
              trackInventory: v.trackInventory !== false,
            }))
          : [];
        const hasVariants = variants.length > 0;
        const trackInventory =
          p.trackInventory !== false &&
          (!hasVariants || variants.every((v) => v.trackInventory));
        const stock =
          hasVariants && trackInventory
            ? variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
            : Number(p.stock || 0);

        return {
          id: p.id,
          name: p.name,
          price: Number(p.price),
          sku: p.sku || "",
          barcode: p.barcode || "",
          category: p.category?.name || t("posPage.notSpecified"),
          categoryId: p.category?.id,
          images: getImageCandidates(p.mainImage, p.image, p.images),
          stock,
          trackInventory,
          variants,
        };
      }),
    [rows, t],
  );
  const categories = useMemo(
    () => [t("posPage.all"), ...new Set(products.map((p) => p.category))],
    [products, t],
  );

  const filtered = useMemo(() => {
    const trimmed = searchQuery.trim();
    const q = trimmed.toLowerCase();
    const isShopCode = /^2\d{11}$/.test(trimmed);
    return products.filter((p) => {
      if (selectedCategory !== t("posPage.all") && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.barcode?.toLowerCase().includes(q) ||
        Boolean(
          p.variants?.some(
            (v) =>
              v.name.toLowerCase().includes(q) ||
              v.sku?.toLowerCase().includes(q) ||
              v.barcode?.toLowerCase().includes(q),
          ),
        ) ||
        (isShopCode &&
          (shopCode(p.id) === trimmed ||
            Boolean(p.variants?.some((v) => shopCode(v.id) === trimmed))))
      );
    });
  }, [products, searchQuery, selectedCategory, t]);

  return {
    products,
    loading,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    categories,
    filtered,
  };
}
