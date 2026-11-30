import React from "react";
import { MerchantLinkFormState, ProductOption } from "./types";

interface MerchantLinkProductCardProps {
  isDark: boolean;
  linkForm: MerchantLinkFormState;
  setLinkForm: React.Dispatch<React.SetStateAction<MerchantLinkFormState>>;
  availableProducts: ProductOption[];
  linkedProductIds: Set<string>;
  productsLoading: boolean;
  linkingProduct: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export const MerchantLinkProductCard: React.FC<
  MerchantLinkProductCardProps
> = ({
  linkForm,
  setLinkForm,
  availableProducts,
  linkedProductIds,
  productsLoading,
  linkingProduct,
  onSubmit,
}) => {
  const inputClass = "w-full px-4 py-2 border border-input rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-primary transition";

  return (
    <div className="rounded-lg border border-border/70 shadow-sm p-6 bg-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-foreground">
            ربط منتج بالتاجر
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            اختر منتجًا من منتجات الشركة وحدد سعر التاجر والمخزون الحالي.
          </p>
        </div>
        <span
          className={`text-xs px-3 py-1 rounded-full tabular-nums ${
            productsLoading
              ? "bg-muted text-muted-foreground"
              : "bg-success/10 text-success"
          }`}
        >
          {productsLoading ? "جارٍ تحميل المنتجات" : `${availableProducts.length} منتج`}
        </span>
      </div>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label
            className="block text-sm font-medium mb-2 text-foreground"
          >
            المنتج
          </label>
          <select
            value={linkForm.productId}
            onChange={(e) =>
              setLinkForm({ ...linkForm, productId: e.target.value })
            }
            className={inputClass}
            disabled={productsLoading || linkingProduct}
          >
            <option value="">اختر منتجًا لربطه</option>
            {availableProducts.map((productOption) => (
              <option key={productOption.id} value={productOption.id}>
                {productOption.name}
                {linkedProductIds.has(productOption.id) ? " - مرتبط حاليًا" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              className="block text-sm font-medium mb-2 text-foreground"
            >
              سعر التاجر
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={linkForm.merchantPrice}
              onChange={(e) =>
                setLinkForm({
                  ...linkForm,
                  merchantPrice: e.target.value,
                })
              }
              className={`${inputClass} tabular-nums`}
              placeholder="مثال: 150"
              disabled={linkingProduct}
            />
          </div>

          <div>
            <label
              className="block text-sm font-medium mb-2 text-foreground"
            >
              المخزون الحالي
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={linkForm.stock}
              onChange={(e) =>
                setLinkForm({
                  ...linkForm,
                  stock: e.target.value,
                })
              }
              className={`${inputClass} tabular-nums`}
              placeholder="0"
              disabled={linkingProduct}
            />
          </div>
        </div>

        <div>
          <label
            className="block text-sm font-medium mb-2 text-foreground"
          >
            Merchant SKU
          </label>
          <input
            type="text"
            value={linkForm.merchantSku}
            onChange={(e) =>
              setLinkForm({ ...linkForm, merchantSku: e.target.value })
            }
            className={inputClass}
            placeholder="اختياري"
            disabled={linkingProduct}
          />
        </div>

        <label className="inline-flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={linkForm.syncEnabled}
            onChange={(e) =>
              setLinkForm({
                ...linkForm,
                syncEnabled: e.target.checked,
              })
            }
            className="w-4 h-4 text-primary border-border rounded focus:ring-primary"
            disabled={linkingProduct}
          />
          <span className="text-foreground">
            تفعيل المزامنة لهذا المنتج
          </span>
        </label>

        <button
          type="submit"
          disabled={linkingProduct || productsLoading}
          className="w-full bg-primary text-primary-foreground px-6 py-3 rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition font-medium"
        >
          {linkingProduct ? "جارٍ الربط..." : "ربط المنتج بالتاجر"}
        </button>
      </form>
    </div>
  );
};
