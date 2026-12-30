import type { ReactNode } from "react";
import type { ModifierOptionItem } from "../ItemModifierModal";

/** A size, a colour, or both. */
export interface ProductVariant {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  /** null = the product's own price. */
  price: number | null;
  stock: number;
  trackInventory: boolean;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  images: string[];
  category: string;
  categoryId?: string;
  stock: number;
  sku: string;
  barcode?: string;
  trackInventory?: boolean;
  variants?: ProductVariant[];
  /** Set on a chosen size: the product it is a size of, and the size. */
  productId?: string;
  variantId?: string;
}

export interface CartItem extends Product {
  cartItemId?: string;
  qty: number;
  sentQty?: number;
  selectedModifiers?: ModifierOptionItem[];
  itemNotes?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
}

export interface ShiftData {
  startTime: Date;
  totalSales: number;
  totalOrders: number;
  totalItems: number;
  cashPayments: number;
  orders: Array<{ orderNumber: string; total: number; paymentMethod: string }>;
}

export interface LastOrder {
  orderNumber: string;
  items: CartItem[];
  subtotal: number;
  tax: number;
  total: number;
  discount?: number;
  discountType?: string;
  customer: Customer | null;
  date: Date;
  paymentMethod: string;
  cashReceived?: number;
  change?: number;
  splitDetails?: { cash: number; card: number };
}

export interface OpenTab {
  id: string;
  name: string;
  items: CartItem[];
  customer: Customer | null;
  createdAt: string;
  subtotal?: number;
  total?: number;
  kotPrintedAt?: string | null;
}

export interface PosApiProduct {
  id: string;
  name: string;
  price: number | string;
  sku?: string | null;
  barcode?: string | null;
  category?: { id?: string; name?: string | null } | null;
  mainImage?: unknown;
  image?: unknown;
  images?: unknown;
  stock?: number | string | null;
  trackInventory?: boolean | null;
  variants?: ProductVariant[] | null;
}

export interface PosProductImageProps {
  candidates: string[];
  alt: string;
  className: string;
  fallback: ReactNode;
  requestedWidth: number;
  responsiveWidths?: number[];
  responsiveSizes?: string;
  imageQuality?: number;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
}

export const safeJsonParse = <T,>(str: string | null, def: T): T => {
  try {
    return str ? (JSON.parse(str) as T) : def;
  } catch {
    return def;
  }
};
