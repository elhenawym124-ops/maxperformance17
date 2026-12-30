import { useState, useEffect, useCallback, useRef } from "react";
import { useCompanyApi } from "../../../../contexts/RecordCompany";
import { getPrimaryImageUrl } from "../../../../utils/imageUrl";
import { tToast } from "../../../../utils/i18n-toast";
import { Product, ProductVariant } from "./types";

export const useQuickOrderProducts = (isOpen: boolean) => {
  const apiClient = useCompanyApi();
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const productListRef = useRef<HTMLDivElement>(null);
  const skipNextSearchRef = useRef(false);

  const fetchProducts = useCallback(
    async (query: string = "", targetPage: number = 1, append = false) => {
      try {
        if (append) setLoadingMoreProducts(true);
        else setLoadingProducts(true);
        const params: Record<string, string | number> = {
          page: targetPage,
          limit: 30,
        };
        if (query.trim()) {
          params.search = query.trim();
        }

        const response = await apiClient.get("/products", { params });
        const data = response.data || {};
        const rawList = Array.isArray(data.data)
          ? data.data
          : Array.isArray(data.data?.products)
            ? data.data.products
            : null;

        if (data.success && rawList) {
          const mappedProducts: Product[] = rawList.map(
            (p: Record<string, unknown>) => ({
              id: String(p.id),
              name: String(p.name),
              price: Number(p.price),
              stock: Number(p.stock),
              sku: String(p.sku || ""),
              trackInventory: p.trackInventory as boolean | undefined,
              image: getPrimaryImageUrl(p.mainImage, p.image, p.images),
              variants: (
                (p.variants || p.productVariants || []) as Record<
                  string,
                  unknown
                >[]
              ).map((v) => ({
                ...v,
                image: getPrimaryImageUrl(v.image, v.images),
                trackInventory: v.trackInventory as boolean | undefined,
              })) as unknown as ProductVariant[],
            }),
          );

          setProducts((prev) =>
            append ? [...prev, ...mappedProducts] : mappedProducts,
          );

          const total =
            data.pagination?.total ??
            data.data?.total ??
            mappedProducts.length;
          const totalPages =
            data.pagination?.totalPages ??
            data.data?.totalPages ??
            Math.max(1, Math.ceil(total / 30));
          setHasMoreProducts(
            targetPage < totalPages && mappedProducts.length > 0,
          );
        }
      } catch (error) {
        console.error("Error fetching products:", error);
        tToast.error("QuickOrderModal.failed_fetch_fdd8");
      } finally {
        setLoadingProducts(false);
        setLoadingMoreProducts(false);
      }
    },
    [apiClient],
  );

  useEffect(() => {
    if (isOpen) {
      skipNextSearchRef.current = true;
      setSearchQuery("");
      setProductPage(1);
      setHasMoreProducts(false);
      fetchProducts("", 1);
    }
  }, [isOpen, fetchProducts]);

  useEffect(() => {
    if (!isOpen) return;
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const timeoutId = setTimeout(() => {
      setProductPage(1);
      if (productListRef.current) {
        productListRef.current.scrollTop = 0;
      }
      fetchProducts(searchQuery, 1);
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchQuery, fetchProducts, isOpen]);

  const loadMoreProducts = useCallback(() => {
    if (loadingProducts || loadingMoreProducts || !hasMoreProducts) return;
    const nextPage = productPage + 1;
    setProductPage(nextPage);
    fetchProducts(searchQuery, nextPage, true);
  }, [
    loadingProducts,
    loadingMoreProducts,
    hasMoreProducts,
    productPage,
    searchQuery,
    fetchProducts,
  ]);

  const handleProductListScroll = useCallback(() => {
    const el = productListRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 150) {
      loadMoreProducts();
    }
  }, [loadMoreProducts]);

  return {
    searchQuery,
    setSearchQuery,
    viewMode,
    setViewMode,
    products,
    loadingProducts,
    hasMoreProducts,
    loadingMoreProducts,
    productListRef,
    loadMoreProducts,
    handleProductListScroll,
  };
};
