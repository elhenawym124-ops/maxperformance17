import i18n from "../../i18n";

export interface OrderStatusDefinition {
  code: string;
  name: string;
  nameEn?: string;
  color?: string;
}

export interface MerchantFilterOption {
  id: string;
  name: string;
  email?: string;
  fulfillmentMode?: string;
}

export interface MerchantInventorySummary {
  linkedProducts?: number;
  availableForSale?: number;
  merchantProductStock?: number;
  physicalQuantity?: number;
  physicalAvailable?: number;
  reservedQuantity?: number;
  stockLocation?: string;
  stockLocationLabel?: string;
  warehouseNames?: string[];
}

import type {
  MerchantOperationsTotals,
  MerchantOperationsSummary,
} from "./utils/ordersTableHelpers";

export type { MerchantOperationsTotals, MerchantOperationsSummary };

export interface MerchantPayout {
  id: string;
  amount: string | number;
  currency?: string;
  status: string;
  paymentMethod?: string;
  createdAt: string;
  processedAt?: string | null;
}

export interface MerchantPayoutSummary {
  balances?: {
    availableAmount?: number;
    availableCommissionsCount?: number;
    confirmedAmount?: number;
    pendingPayoutAmount?: number;
    paidAmount?: number;
  };
  payouts?: MerchantPayout[];
}

export interface MerchantSettlementSummary {
  merchant?: MerchantFilterOption & {
    inventorySummary?: MerchantInventorySummary | null;
    operationsSummary?: MerchantOperationsSummary | null;
  };
  inventorySummary?: MerchantInventorySummary | null;
  operationsSummary?: MerchantOperationsSummary | null;
  payoutSummary?: MerchantPayoutSummary | null;
}

export const normalizeStatusCode = (value: string | null | undefined) =>
  String(value || "").trim().toUpperCase();

export const isCancellationStatus = (value: string | null | undefined) => {
  const normalizedStatus = normalizeStatusCode(value);
  return normalizedStatus === "CANCELLED" || normalizedStatus === "CANCELED";
};

export const DEFAULT_ORDER_STATUSES: OrderStatusDefinition[] = [
  { code: "PENDING", name: i18n.t("orders.pending"), color: "var(--color-warning)" },
  { code: "DRAFT", name: i18n.t("orders.draft"), color: "var(--color-muted-foreground)" },
  { code: "CONFIRMED", name: i18n.t("orders.confirmed"), color: "var(--color-info)" },
  { code: "SCHEDULED", name: i18n.t("orders.scheduled"), color: "var(--color-warning)" },
  { code: "ON_HOLD", name: i18n.t("orders.onHold"), color: "var(--color-warning)" },
  { code: "PROCESSING", name: i18n.t("orders.processing"), color: "var(--color-primary)" },
  { code: "SHIPPED", name: i18n.t("orders.shipped"), color: "var(--color-info)" },
  { code: "DELIVERED", name: i18n.t("orders.delivered"), color: "var(--color-success)" },
  { code: "CANCELLED", name: i18n.t("orders.cancelled"), color: "var(--color-destructive)" },
  { code: "DUPLICATE_ORDER", name: i18n.t("orders.duplicate"), color: "var(--color-warning)" },
  { code: "REFUNDED", name: i18n.t("orders.refunded"), color: "var(--color-muted-foreground)" },
  {
    code: "PARTIALLY_REFUNDED",
    name: i18n.t("orders.partiallyRefunded"),
    color: "var(--color-muted-foreground)",
  },
  { code: "RETURNED", name: i18n.t("orders.returned"), color: "var(--color-destructive)" },
  {
    code: "PARTIALLY_RETURNED",
    name: i18n.t("orders.partiallyReturned"),
    color: "var(--color-destructive)",
  },
  {
    code: "PARTIALLY_DELIVERED",
    name: i18n.t("orders.partiallyDelivered"),
    color: "var(--color-warning)",
  },
  { code: "EXCHANGED", name: i18n.t("orders.exchanged"), color: "var(--color-primary)" },
  { code: "TRASH", name: i18n.t("orders.trash"), color: "var(--color-muted-foreground)" },
  {
    code: "STOCK_SHORTAGE",
    name: i18n.t("orders.stockShortage"),
    color: "var(--color-warning)",
  },
  {
    code: "SHORTAGE_FAILED",
    name: i18n.t("orders.shortageFailed"),
    color: "var(--color-primary)",
  },
  // Turbo shipment statuses 1..13
  {
    code: "turbo_saved",
    name: "تربو: محفوظة قبل الشحن (كود 1)",
    color: "var(--color-primary)",
  },
  {
    code: "turbo_sent",
    name: "تربو: مرسلة لشركة تربو (كود 2)",
    color: "var(--color-info)",
  },
  {
    code: "processing",
    name: "تربو: قيد التنفيذ بالفرع (كود 3)",
    color: "var(--color-primary)",
  },
  {
    code: "out_for_delivery",
    name: "تربو: مسلمة للمندوب (كود 4)",
    color: "var(--color-info)",
  },
  {
    code: "returned_to_company",
    name: "تربو: مرتجعات بالشركة (كود 5)",
    color: "var(--color-destructive)",
  },
  {
    code: "cancelled",
    name: "تربو: ملغي من الشحن (كود 6)",
    color: "var(--color-destructive)",
  },
  {
    code: "delivered",
    name: "تربو: تم التسليم (كود 7)",
    color: "var(--color-success)",
  },
  {
    code: "remitted",
    name: "تربو: تم التوريد وتحصيل المبلغ (كود 8)",
    color: "var(--color-success)",
  },
  {
    code: "archived",
    name: "تربو: شحنة محذوفة (كود 9)",
    color: "var(--color-muted-foreground)",
  },
  {
    code: "returned_resent",
    name: "تربو: معاد إرسالها (كود 10)",
    color: "var(--color-info)",
  },
  {
    code: "returned_missing",
    name: "تربو: مرتجع مفقود (كود 11)",
    color: "var(--color-destructive)",
  },
  {
    code: "returned_destroyed",
    name: "تربو: مرتجع معدوم (كود 12)",
    color: "var(--color-destructive)",
  },
  {
    code: "delayed",
    name: "تربو: مؤجلة مع المندوب (كود 13)",
    color: "var(--color-warning)",
  },
];

export const DEFAULT_PAYMENT_STATUSES: OrderStatusDefinition[] = [
  {
    code: "PENDING",
    name: i18n.t("orders.paymentStatuses.pending"),
    color: "var(--color-warning)",
  },
  {
    code: "COMPLETED",
    name: i18n.t("orders.paymentStatuses.completed"),
    color: "var(--color-success)",
  },
  {
    code: "PARTIALLY_PAID",
    name: i18n.t("orders.paymentStatuses.partiallyPaid"),
    color: "var(--color-info)",
  },
  {
    code: "FAILED",
    name: i18n.t("orders.paymentStatuses.failed"),
    color: "var(--color-destructive)",
  },
  {
    code: "ON_HOLD",
    name: i18n.t("orders.paymentStatuses.onHold"),
    color: "var(--color-warning)",
  },
  {
    code: "REFUNDED",
    name: i18n.t("orders.paymentStatuses.refunded"),
    color: "var(--color-muted-foreground)",
  },
  {
    code: "PARTIALLY_REFUNDED",
    name: i18n.t("orders.paymentStatuses.partiallyRefunded"),
    color: "var(--color-muted-foreground)",
  },
];

export const FILTERABLE_STATUS_CODES = [
  "PENDING",
  "CONFIRMED",
  "SCHEDULED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "DUPLICATE_ORDER",
  "RETURNED",
  "PARTIALLY_RETURNED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "STOCK_SHORTAGE",
  "SHORTAGE_FAILED",
] as const;

export const BULK_UPDATABLE_STATUS_CODES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "DUPLICATE_ORDER",
  "RETURNED",
  "PARTIALLY_RETURNED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "SHORTAGE_FAILED",
] as const;
