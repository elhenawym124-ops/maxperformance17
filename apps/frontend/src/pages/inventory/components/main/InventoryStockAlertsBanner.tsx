import React from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { StockAlert } from "./types";

interface InventoryStockAlertsBannerProps {
  alerts: StockAlert[];
}

export const InventoryStockAlertsBanner: React.FC<InventoryStockAlertsBannerProps> = ({
  alerts,
}) => {
  if (alerts.length === 0) return null;

  const getAlertPriorityColor = (priority: string) => {
    switch (priority) {
      case "critical":
        return "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/15 dark:text-destructive dark:border-destructive/60";
      case "high":
        return "bg-warning/10 text-warning border-warning dark:bg-warning/15 dark:text-warning dark:border-warning/60";
      case "medium":
        return "bg-warning/10 text-warning border-warning dark:bg-warning/15 dark:text-warning dark:border-warning/60";
      default:
        return "bg-primary/10 text-primary border-primary dark:bg-primary/15 dark:text-primary dark:border-primary/60";
    }
  };

  return (
    <div className="mb-4">
      <h2 className="text-base font-bold text-foreground mb-3 flex items-center">
        <ExclamationTriangleIcon className="h-5 w-5 text-warning me-2" />
        تنبيهات المخزون ({alerts.length})
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {alerts.slice(0, 6).map((alert) => (
          <div
            key={alert.id}
            className={`border rounded-xl p-3.5 shadow-2xs ${getAlertPriorityColor(alert.priority)}`}
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-sm dark:text-muted-foreground">
                  {alert.productName}
                </h3>
                <p className="text-xs mt-1 dark:text-muted-foreground">
                  {alert.message}
                </p>
                <p className="text-xs mt-2 dark:text-muted-foreground tabular-nums font-mono">
                  المخزون الحالي: {alert.currentStock} | نقطة الطلب: {alert.reorderPoint}
                </p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/60 dark:bg-black/30">
                {alert.priority === "critical"
                  ? "حرج"
                  : alert.priority === "high"
                  ? "عالي"
                  : alert.priority === "medium"
                  ? "متوسط"
                  : "منخفض"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
