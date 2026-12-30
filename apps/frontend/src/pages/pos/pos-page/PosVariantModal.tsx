import React from "react";
import { X } from "lucide-react";
import { Product } from "./types";
import { sizeAsProduct } from "./posCodes";

interface PosVariantModalProps {
  product: Product | null;
  onPick: (size: Product) => void;
  onClose: () => void;
}

export const PosVariantModal: React.FC<PosVariantModalProps> = ({
  product,
  onPick,
  onClose,
}) => {
  if (!product) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="bg-card border border-border/70 rounded-xl shadow-2xl max-w-md w-full p-4 sm:p-5 max-h-[85vh] flex flex-col"
      >
        <div className="flex justify-between items-center gap-2 mb-4">
          <h3 className="font-bold text-foreground text-base truncate">
            {product.name}
          </h3>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="p-1 text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 overflow-y-auto">
          {(product.variants || []).map((size) => {
            const tracked = size.trackInventory;
            const outOfStock = tracked && size.stock <= 0;
            const price = size.price ?? product.price;

            return (
              <button
                key={size.id}
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  const picked = sizeAsProduct(product, size.id);
                  if (picked) onPick(picked);
                }}
                className={`p-3 rounded-lg border text-start transition-colors flex flex-col gap-1 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
                  outOfStock
                    ? "border-destructive/20 bg-destructive/10 text-destructive"
                    : "border-border/70 bg-muted/30 hover:border-primary hover:bg-primary/5"
                }`}
              >
                <span className="font-semibold text-sm text-foreground truncate w-full">
                  {size.name}
                </span>
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="font-mono text-xs font-bold tabular-nums text-primary">
                    {price.toLocaleString("en-US")}
                  </span>
                  {tracked && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        outOfStock ? "text-destructive" : "text-muted-foreground"
                      }`}
                    >
                      {size.stock}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
