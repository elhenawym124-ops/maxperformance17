export type ReorderView = "product" | "warehouse" | "preorder";

export type StockStatus = "low" | "out" | "safe" | "untracked";

export interface ReorderWarehouse {
  inventoryId: string;
  warehouseId: string;
  warehouseName: string;
  available: number;
  reserved: number;
  quantity: number;
  reorderPoint: number;
  minStock: number;
  batchNumber: string | null;
}

export interface ReorderItem {
  productId: string;
  inventoryId?: string;
  name: string;
  sku: string;
  image: string | null;
  categoryName: string;
  trackInventory: boolean;
  isPreOrder: boolean;
  preOrderDate: string | null;
  preOrderMessage: string | null;
  status: StockStatus;
  urgency?: string;
  available: number;
  reserved: number;
  quantity: number;
  reorderPoint: number;
  minStock: number;
  dailyAvgSales?: number;
  daysUntilStockout?: number;
  suggestedReorder?: number;
  warehouseName?: string;
  warehouses?: ReorderWarehouse[];
}

export interface ReorderResponse {
  success: boolean;
  data?: {
    items: ReorderItem[];
    pagination: { total: number; page: number; limit: number; pages: number };
    summary: ReorderSummary;
  };
  message?: string;
}

export interface ReorderSummary {
  totalProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  preOrderCount: number;
  untrackedCount: number;
  safeCount: number;
  atRiskValue: number;
}

export const STATUS_META: Record<
  StockStatus,
  { label: string; className: string; dot: string }
> = {
  low: { label: "مخزون منخفض", className: "text-warning bg-warning/10 border-warning", dot: "bg-warning" },
  out: { label: "نفد المخزون", className: "text-destructive bg-destructive/10 border-destructive", dot: "bg-destructive" },
  safe: { label: "متوفر", className: "text-success bg-success/10 border-success", dot: "bg-success" },
  untracked: { label: "بدون تتبع", className: "text-foreground bg-muted border-border", dot: "bg-muted" },
};
