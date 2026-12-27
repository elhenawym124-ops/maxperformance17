import { useState, useEffect, useMemo } from "react";
import { companyAwareApi } from "../../../services/companyAwareApi";
import { getImageCandidates } from "../../../utils/imageUrl";
import { Product, PosApiProduct } from "./types";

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
      rows.map((p) => ({
        id: p.id,
        name: p.name,
        price: Number(p.price),
        sku: p.sku || "",
        barcode: p.barcode || "",
        category: p.category?.name || t("posPage.notSpecified"),
        categoryId: p.category?.id,
        images: getImageCandidates(p.mainImage, p.image, p.images),
        stock: Number(p.stock || 0),
        trackInventory: p.trackInventory !== false,
      })),
    [rows, t],
  );
  const categories = useMemo(
    () => [t("posPage.all"), ...new Set(products.map((p) => p.category))],
    [products, t],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return products.filter((p) => {
      return (
        (p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q)) &&
        (selectedCategory === t("posPage.all") || p.category === selectedCategory)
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
