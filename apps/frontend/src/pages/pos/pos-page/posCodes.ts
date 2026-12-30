import type { Product } from "./types";

/**
 * The number the desktop cashier prints on the label of a product with no usable code of its own, made from its id.
 * Same as `shopCode` in apps/pos-desktop/src/shared/labels.ts. Never change it: labels already on goods depend on it.
 */
export function shopCode(id: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const char of id) {
    a = Math.imul(a ^ char.charCodeAt(0), 2654435761);
    b = Math.imul(b ^ char.charCodeAt(0), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `2${String((4294967296 * (b & 0x1fffff) + (a >>> 0)) % 1e11).padStart(11, "0")}`;
}

/** A size of a product, as something that can go in the cart by itself. */
export function sizeAsProduct(product: Product, sizeId: string): Product | null {
  const size = product.variants?.find((row) => row.id === sizeId);
  if (!size) return null;
  return {
    ...product,
    variants: undefined,
    // The server reads the product from the part before "_".
    id: `${product.id}_${size.id}`,
    productId: product.id,
    variantId: size.id,
    name: `${product.name} - ${size.name}`,
    price: size.price ?? product.price,
    stock: size.trackInventory ? size.stock : product.stock,
    sku: size.sku || "",
    barcode: size.barcode || "",
  };
}

/** What a code belongs to: a size, else a product. A size's own code wins, then our label numbers. */
export function findByCode(products: Product[], codes: string[]): Product | null {
  for (const code of codes) {
    const wanted = code.trim().toLowerCase();
    if (!wanted) continue;
    const is = (value?: string | null) => value?.trim().toLowerCase() === wanted;
    const find = (matches: (row: { id: string; sku?: string | null; barcode?: string | null }) => boolean) => {
      for (const product of products) {
        const size = product.variants?.find(matches);
        if (size) return sizeAsProduct(product, size.id);
      }
      return products.find(matches) ?? null;
    };
    const found = find((row) => is(row.barcode) || is(row.sku))
      ?? (/^2\d{11}$/.test(wanted) ? find((row) => shopCode(row.id) === wanted) : null)
      ?? products.find((row) => row.id === code.trim());
    if (found) return found;
  }
  return null;
}
