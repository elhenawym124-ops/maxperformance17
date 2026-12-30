import { findByCode, shopCode, sizeAsProduct } from "../pos-page/posCodes";
import type { Product } from "../pos-page/types";

const shirt: Product = {
  id: "shirt", name: "قميص", price: 250, images: [], category: "ملابس", stock: 7, sku: "SHIRT", barcode: "", trackInventory: true,
  variants: [
    { id: "m", name: "M", sku: "SHIRT-M", barcode: "6221033101234", price: null, stock: 2, trackInventory: true },
    { id: "l", name: "L", sku: null, barcode: null, price: 280, stock: 0, trackInventory: false },
  ],
};
const bag: Product = { ...shirt, id: "bag", name: "شنطة", sku: "shirt-m", barcode: "", variants: [] };
const find = (...codes: string[]) => findByCode([bag, shirt], codes)?.id ?? null;

describe("posCodes", () => {
  it("makes the number the desktop cashier printed", () => {
    // The same line is in apps/pos-desktop/src/shared/labels.test.ts.
    expect(shopCode("cmy6kwju1000pju41r4smp2e6")).toBe("228812483374");
  });

  it("finds a size, a product, or a label", () => {
    expect(find("6221033101234")).toBe("shirt_m");
    expect(find("SHIRT-M")).toBe("shirt_m");
    expect(find("shirt")).toBe("shirt");
    expect(find(shopCode("l"))).toBe("shirt_l");
    expect(find(shopCode("bag"))).toBe("bag");
    expect(find("nothing", "SHIRT")).toBe("shirt");
    expect(find("999999", "")).toBeNull();
  });

  it("sells a size at its own price and stock", () => {
    expect(sizeAsProduct(shirt, "m")).toMatchObject({ productId: "shirt", variantId: "m", name: "قميص - M", price: 250, stock: 2 });
    expect(sizeAsProduct(shirt, "l")).toMatchObject({ price: 280, stock: 7 });
    expect(sizeAsProduct(shirt, "gone")).toBeNull();
  });
});
