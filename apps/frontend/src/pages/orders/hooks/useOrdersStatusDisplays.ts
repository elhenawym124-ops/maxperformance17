import { useMemo, useCallback } from "react";
import type { Order } from "../../../types/orders";
import type { OrdersFilters } from "../ordersFilterTypes";
import { getOrderStatusDisplay, getStatusDisplay } from "../../../utils/statusRegistry";
import { isReturnStatusCode, isTurboReturnStatus } from "../utils/returnHelper";
import { intersectBulkStatuses } from "../utils/bulkCompanyHelpers";

export interface StatusOptionItem {
  code: string;
  name: string;
  color?: string;
}

export interface UseOrdersStatusDisplaysParams {
  orderStatuses: StatusOptionItem[];
  paymentStatuses: StatusOptionItem[];
  orderStatusMap: Map<string, StatusOptionItem>;
  paymentStatusMap: Map<string, StatusOptionItem>;
  orderStatusesByCompany?: Map<string, StatusOptionItem[]>;
  orderStatusMapByCompany?: Map<string, Map<string, StatusOptionItem>>;
  paymentStatusMapByCompany?: Map<string, Map<string, StatusOptionItem>>;
  selectedOrders?: string[];
  filters: OrdersFilters;
  showIncompleteInOrders: boolean;
  normalizeStatusCode: (code: string) => string;
  t: (key: string, defaultValue?: string) => string;
}

export function useOrdersStatusDisplays({
  orderStatuses,
  paymentStatuses,
  orderStatusMap,
  paymentStatusMap,
  orderStatusesByCompany,
  orderStatusMapByCompany,
  paymentStatusMapByCompany,
  selectedOrders,
  filters,
  showIncompleteInOrders,
  normalizeStatusCode,
  t,
}: UseOrdersStatusDisplaysParams) {
  const getStatusBadgeStyle = useCallback(
    (status: string, companyId?: string | null): React.CSSProperties | undefined => {
      const map = (companyId && orderStatusMapByCompany?.get(companyId)) || orderStatusMap;
      const configuredColor = map.get(
        normalizeStatusCode(status),
      )?.color;

      if (!configuredColor) {
        return undefined;
      }

      return {
        backgroundColor: `${configuredColor}20`,
        color: configuredColor,
        border: `1px solid ${configuredColor}`,
      };
    },
    [orderStatusMap, orderStatusMapByCompany, normalizeStatusCode],
  );

  const getUnifiedStatusDisplay = useCallback(
    (order: Order, translate?: (key: string) => string) => {
      const tr = translate || t;
      const isCarrierReturn = isTurboReturnStatus(order.turboShipmentStatus);
      const display = getOrderStatusDisplay(order);

      if (isCarrierReturn && !isReturnStatusCode(order.status)) {
        const returnLabel = display.secondary?.label
          ? display.secondary.label.replace(/^🚚\s*/, "")
          : "مرتجع بالشركة (تربو)";
        return {
          text: returnLabel,
          labelKey: display.secondary?.labelKey || "orders.turboReturnedToCompany",
          className:
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold bg-destructive/10 text-destructive border border-destructive dark:bg-destructive/15 dark:text-destructive",
          style: undefined,
        };
      }

      const effectiveStatusKey =
        (order as any).effectiveStatus ||
        (order as any).customStatusCode ||
        order.status ||
        "";
      const customStyle = getStatusBadgeStyle(effectiveStatusKey, order.companyId);
      const map = (order.companyId && orderStatusMapByCompany?.get(order.companyId)) || orderStatusMap;
      const configuredStatus = map.get(
        normalizeStatusCode(effectiveStatusKey),
      );
      const registryText = display.primary.labelKey
        ? tr(display.primary.labelKey) || display.primary.label
        : display.primary.label;
      const text =
        !display.primary.labelKey && configuredStatus?.name
          ? configuredStatus.name
          : registryText;

      return {
        text,
        labelKey: display.primary.labelKey,
        className: `inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${display.primary.colorClass}`,
        dotClass: display.primary.dotClass,
        style: customStyle,
      };
    },
    [getStatusBadgeStyle, orderStatusMap, orderStatusMapByCompany, normalizeStatusCode, t],
  );

  const getPaymentStatusColor = useCallback((status: string) => {
    switch (status) {
      case "completed":
      case "paid":
        return "bg-success/10 text-success dark:bg-success/15 dark:text-success";
      case "pending":
        return "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning";
      case "failed":
        return "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive";
      case "unavailable":
        return "bg-muted text-foreground dark:dark:bg-muted dark:dark:text-muted-foreground";
      default:
        return "bg-muted text-foreground dark:dark:bg-muted dark:dark:text-muted-foreground";
    }
  }, []);

  const getPaymentStatusText = useCallback(
    (status: string, companyId?: string | null) => {
      const normalizedStatus = normalizeStatusCode(status);
      const map = (companyId && paymentStatusMapByCompany?.get(companyId)) || paymentStatusMap;
      const configuredStatus = map.get(normalizedStatus);
      if (configuredStatus?.name) {
        return configuredStatus.name;
      }

      switch (normalizedStatus) {
        case "COMPLETED":
        case "PAID":
          return t("orders.completed");
        case "PENDING":
          return t("orders.pendingPayment");
        case "FAILED":
          return t("orders.failed");
        case "UNAVAILABLE":
          return t("orders.notSpecified");
        default:
          return status;
      }
    },
    [normalizeStatusCode, paymentStatusMap, paymentStatusMapByCompany, t],
  );

  const getPaymentStatusBadgeStyle = useCallback(
    (status: string, companyId?: string | null): React.CSSProperties | undefined => {
      const map = (companyId && paymentStatusMapByCompany?.get(companyId)) || paymentStatusMap;
      const configuredColor = map.get(
        normalizeStatusCode(status),
      )?.color;

      if (!configuredColor) {
        return undefined;
      }

      return {
        backgroundColor: `${configuredColor}20`,
        color: configuredColor,
        border: `1px solid ${configuredColor}`,
      };
    },
    [paymentStatusMap, paymentStatusMapByCompany, normalizeStatusCode],
  );

  const getPaymentStatusDotStyle = useCallback(
    (status: string, companyId?: string | null): React.CSSProperties | undefined => {
      const map = (companyId && paymentStatusMapByCompany?.get(companyId)) || paymentStatusMap;
      const configuredColor = map.get(
        normalizeStatusCode(status),
      )?.color;
      if (!configuredColor) return undefined;
      return { backgroundColor: configuredColor };
    },
    [paymentStatusMap, paymentStatusMapByCompany, normalizeStatusCode],
  );

  const filterableOrderStatuses = useMemo(() => {
    const list = orderStatuses.filter((s) => normalizeStatusCode(s.code) !== "TRASH");
    if (showIncompleteInOrders) {
      const existingCodes = new Set(list.map((s) => normalizeStatusCode(s.code)));
      if (!existingCodes.has("INCOMPLETE")) {
        list.push({
          code: "INCOMPLETE",
          name: getStatusDisplay("INCOMPLETE").label,
        });
      }
      if (!existingCodes.has("LOST")) {
        list.push({
          code: "LOST",
          name: getStatusDisplay("LOST").label,
        });
      }
    }
    filters.status.forEach((raw) => {
      const activeFilter = normalizeStatusCode(raw);
      if (!activeFilter || activeFilter === "TRASH" || activeFilter === "TRASH_ORDER") {
        return;
      }
      const exists = list.some((s) => normalizeStatusCode(s.code) === activeFilter);
      if (!exists) {
        list.push({
          code: activeFilter,
          name: getStatusDisplay(activeFilter).label,
        });
      }
    });
    return list;
  }, [orderStatuses, filters.status, showIncompleteInOrders, normalizeStatusCode]);

  const filterablePaymentStatuses = useMemo(() => {
    const list = [...paymentStatuses];
    filters.paymentStatus.forEach((raw) => {
      const activeFilter = normalizeStatusCode(raw);
      if (!activeFilter) return;
      const exists = list.some((s) => normalizeStatusCode(s.code) === activeFilter);
      if (!exists) {
        list.push({
          code: activeFilter,
          name: getPaymentStatusText(activeFilter.toLowerCase()),
        });
      }
    });
    return list;
  }, [paymentStatuses, filters.paymentStatus, normalizeStatusCode, getPaymentStatusText]);

  const bulkUpdatableStatuses = useMemo(
    () =>
      intersectBulkStatuses(
        selectedOrders ?? [],
        orderStatusesByCompany,
        orderStatuses,
        normalizeStatusCode,
      ),
    [selectedOrders, orderStatusesByCompany, orderStatuses, normalizeStatusCode],
  );

  const getOrderSourceText = useCallback(
    (order: Order) => {
      const isStorefront =
        order.sourceType === "storefront" ||
        order.extractionMethod === "storefront" ||
        order.orderSource === "STOREFRONT" ||
        order.orderSource === "GUEST_CART" ||
        order.metadata?.source === "storefront" ||
        order.metadata?.isGuestOrder === true;

      if (isStorefront) return t("orders.sourceStorefront", "المتجر");

      const isWoo =
        order.sourceType === "woocommerce" ||
        order.sourceType === "woocommerce_webhook" ||
        order.sourceType === "woo" ||
        order.syncedFromWoo === true;

      if (isWoo) return t("orders.sourceWooCommerce", "وو كومرس");

      if (order.sourceType === "pos") return t("orders.sourcePOS", "نقطة بيع");

      if (
        order.sourceType === "affiliate_direct" ||
        order.orderSource === "AFFILIATE_DIRECT" ||
        (typeof order.orderNumber === "string" && order.orderNumber.includes("-AFF-"))
      ) {
        return t("orders.sourceAffiliateDirect", "أوردر من شركة مرتبطة");
      }

      if (
        order.sourceType === "manual" ||
        order.extractionMethod === "manual" ||
        order.extractionMethod === "manual_order_modal" ||
        order.extractionMethod === "manual_admin"
      ) {
        return t("orders.sourceManual", "يدوي");
      }

      if (order.sourceType === "import" || order.extractionMethod === "import") {
        return t("orders.sourceImport", "استيراد");
      }

      if (order.extractionMethod === "ai_enhanced") return t("orders.enhancedExtraction", "استخراج محسن");
      if (order.extractionMethod === "ai_basic") return t("orders.basicExtraction", "استخراج بسيط");
      if (order.sourceType === "ai_conversation" || order.conversationId) {
        return t("orders.sourceAutoConversation", "محادثة تلقائية");
      }

      if (
        order.isWholesale ||
        order.orderSource === "WHOLESALE" ||
        order.sourceType === "wholesale"
      ) {
        return "موزع جملة";
      }

      if (order.sourceType === "regular" || order.orderSource === "REGULAR") {
        return t("orders.sourceRegular", "أوردر عادي");
      }

      if (typeof order.metadata?.source === "string" && order.metadata.source) {
        return order.metadata.source;
      }
      return t("orders.sourceUnknown", "غير محدد");
    },
    [t],
  );

  return {
    getStatusBadgeStyle,
    getUnifiedStatusDisplay,
    getPaymentStatusColor,
    getPaymentStatusText,
    getPaymentStatusBadgeStyle,
    getPaymentStatusDotStyle,
    filterableOrderStatuses,
    filterablePaymentStatuses,
    bulkUpdatableStatuses,
    getOrderSourceText,
  };
}
