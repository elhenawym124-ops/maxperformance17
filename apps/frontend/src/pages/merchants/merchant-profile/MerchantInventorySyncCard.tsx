import React from "react";
import { SyncInventoryResult } from "./types";

interface MerchantInventorySyncCardProps {
  isDark: boolean;
  syncableProductsCount: number;
  totalProductsCount: number;
  lastSyncSummary: SyncInventoryResult | null;
  syncingInventory: boolean;
  onSync: () => void;
}

export const MerchantInventorySyncCard: React.FC<
  MerchantInventorySyncCardProps
> = ({
  syncableProductsCount,
  totalProductsCount,
  lastSyncSummary,
  syncingInventory,
  onSync,
}) => {
  return (
    <div className="rounded-lg border border-border/70 shadow-sm p-6 bg-card">
      <h2 className="text-xl font-semibold text-foreground">
        مزامنة المخزون
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        شغّل المزامنة اليدوية لتحديث آخر مزامنة لكل منتج مربوط بهذا التاجر.
      </p>

      <div className="mt-6 rounded-lg border border-border/70 p-4 bg-muted/40">
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">
            المنتجات القابلة للمزامنة:{" "}
            <span className="tabular-nums font-semibold text-foreground">
              {syncableProductsCount}
            </span>
          </p>
          <p className="text-muted-foreground">
            آخر عملية يدوية:{" "}
            <span className="tabular-nums text-foreground">
              {lastSyncSummary?.timestamp
                ? new Date(lastSyncSummary.timestamp).toLocaleString("ar-EG")
                : "لم يتم تنفيذ مزامنة في هذه الجلسة"}
            </span>
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onSync}
        disabled={syncingInventory || totalProductsCount === 0}
        className={`mt-6 w-full px-6 py-3 rounded-lg font-medium transition ${
          syncingInventory || totalProductsCount === 0
            ? "bg-muted-foreground/40 text-muted-foreground cursor-not-allowed"
            : "bg-success text-success-foreground hover:bg-success/90 active:scale-[0.98]"
        }`}
      >
        {syncingInventory ? "جارٍ تنفيذ المزامنة..." : "تشغيل مزامنة المخزون الآن"}
      </button>

      {lastSyncSummary && (
        <p className="mt-4 text-sm tabular-nums text-muted-foreground">
          تمت مزامنة {lastSyncSummary.synced ?? 0} منتج في آخر عملية.
        </p>
      )}
    </div>
  );
};
