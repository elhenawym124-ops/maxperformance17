import type { Product } from "../hooks/useProducts";
import { OWS_DEMO_PRODUCTS } from "../sections/oceanwp-store/oceanwpStoreData";

// Shared preview catalogue for the OceanWP Store theme. It is reused by the
// marketplace preview cart so cart/checkout pages have a realistic sample line
// item before the merchant connects real inventory.
export const OCEANWP_STORE_PREVIEW_PRODUCTS: Product[] = OWS_DEMO_PRODUCTS;

export const OCEANWP_STORE_PREVIEW_CATEGORIES = [
  { id: "women", name: "Women", slug: "women", description: "Women" },
  { id: "men", name: "Men", slug: "men", description: "Men" },
];
