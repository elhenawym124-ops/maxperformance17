interface StockRules {
  trackInventory?: boolean | null;
  allowBackorders?: boolean | null;
}

interface ProductStockRules extends StockRules {
  isPreOrder?: boolean | null;
  preOrderDate?: string | null;
}

const sellsWithoutStock = (rules?: StockRules | null) =>
  rules?.trackInventory === false || rules?.allowBackorders === true;

/** Mirrors isBackorderPermitted in the order API (backend/utils/inventoryPolicyUtils.js). */
export const canOrderWithoutStock = (
  product?: ProductStockRules | null, // null while the product is loading
  variant?: StockRules | null,
): boolean => {
  const preOrderOpen =
    product?.isPreOrder === true &&
    !(product.preOrderDate && new Date(product.preOrderDate).getTime() < Date.now());
  return preOrderOpen || sellsWithoutStock(product) || sellsWithoutStock(variant);
};
