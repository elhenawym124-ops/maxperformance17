import { useCallback, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useCurrency } from "../../../hooks/useCurrency";
import { useDateFormat } from "../../../hooks/useDateFormat";
import useSocket from "../../../hooks/useSocket";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useCompany } from "../../../contexts/CompanyContext";
import { getStatusDisplay } from "../../../utils/statusRegistry";
import { isCapacitorNative } from "../../../config/environment";

import { useOrdersInitialState } from "./useOrdersInitialState";
import { useOrdersOperations } from "./useOrdersOperations";
import { useOrdersLookupData } from "./useOrdersLookupData";
import { useOrdersFetchOperations } from "./useOrdersFetchOperations";
import { useOrdersUrlSync } from "./useOrdersUrlSync";
import { useOrdersOperationPermissions } from "./useOrdersOperationPermissions";
import { useOrdersTableSettings } from "./useOrdersTableSettings";
import { useOrdersSocketListeners } from "./useOrdersSocketListeners";
import { useOrdersFilterStats } from "./useOrdersFilterStats";
import { useOrdersViewDecorators } from "./useOrdersViewDecorators";
import { useOrdersSectionsProps } from "./useOrdersSectionsProps";
import {
  exportOrdersToExcel,
  type OrdersExportHelpers,
} from "../utils/ordersExport";
import {
  openNativeDownload,
  uploadOrdersExportForNativeDownload,
} from "../utils/ordersNativeExport";
import { getOrderAmount } from "../utils/ordersTableHelpers";

import {
  normalizeStatusCode,
  isCancellationStatus,
  DEFAULT_ORDER_STATUSES,
  DEFAULT_PAYMENT_STATUSES,
  getApiErrorMessage,
} from "../ordersCompat";

export const useOrdersPageController = () => {
  const { user } = useAuth();
  const { company } = useCompany();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const companyId = user?.companyId || company?.id || "default";

  const {
    orders,
    setOrders,
    ordersRef,
    loading,
    setLoading,
    ordersLoadError,
    setOrdersLoadError,
    isAdmin,
    isMerchant,
    canSelectOrders,
    selectedOrder,
    setSelectedOrder,
    showOrderModal,
    setShowOrderModal,
    page,
    setPage,
    limit,
    setLimit,
    totalOrders,
    setTotalOrders,
    totalPages,
    setTotalPages,
    selectedOrders,
    setSelectedOrders,
    showAdvancedFilters,
    setShowAdvancedFilters,
    filters,
    setFilters,
    effectiveFilters,
    filtersRef,
    showIncompleteInOrders,
    setShowIncompleteInOrders,
    setLastUpdatedAt,
  } = useOrdersInitialState({
    searchParams,
    companyId,
    userRole: user?.role,
  });

  const {
    orderStatuses,
    paymentStatuses,
    orderStatusMap,
    paymentStatusMap,
    merchantOptions,
    affiliateOptions,
    storeOptions,
    affiliateOptionsError,
    retryAffiliateOptions,
    merchantSettlementSummary,
    merchantSettlementLoading,
    merchantSettlementError,
    hasActiveTurbo,
    hasActiveQpExpress,
    hasActiveBosta,
    hasActiveMega,
  } = useOrdersLookupData({
    companyId,
    isAdmin,
    isMerchant,
    canSelectOrders,
    merchantFilterId: filters.merchantId?.[0] || "",
    merchantFilterLength: filters.merchantId?.length || 0,
    affiliateFilterId: Array.isArray(filters.affiliateId)
      ? filters.affiliateId.join(",")
      : (filters.affiliateId || ""),
    defaultOrderStatuses: DEFAULT_ORDER_STATUSES,
    defaultPaymentStatuses: DEFAULT_PAYMENT_STATUSES,
    normalizeStatusCode,
    getApiErrorMessage,
  });

  const { fetchOrders, fetchOrdersRef } = useOrdersFetchOperations({
    companyId,
    page,
    limit,
    filters,
    effectiveFilters,
    isMerchant,
    ordersRef,
    setOrders,
    setTotalPages,
    setTotalOrders,
    setSelectedOrders,
    setPage,
    setLoading,
    setOrdersLoadError,
    setLastUpdatedAt,
    setShowIncompleteInOrders,
  });

  useOrdersUrlSync({
    filters,
    setFilters,
    page,
    setPage,
    limit,
    setLimit,
    searchParams,
    setSearchParams,
  });

  const isTrashView =
    Array.isArray(filters.status) &&
    filters.status.some((s) => s.toLowerCase() === "trash");

  const {
    tableDensity,
    changeTableDensity,
    columnsToRender,
    tableColumnCount,
  } = useOrdersTableSettings({
    companyOrdersTableColumns: company?.settings?.ordersTableColumns,
    canSelectOrders,
  });

  const fieldClassName =
    "theme-native-control w-full rounded-xl border border-border/80 bg-card px-3 py-2 text-sm text-foreground transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

  const {
    showOrderSourceFilter,
    showMerchantOperationFilters,
    showAffiliateOperationFilter,
    showUnifiedOperationFilters,
  } = useOrdersOperationPermissions({
    user,
    company,
    isAdmin,
    isMerchant,
    filters,
    merchantOptions,
    affiliateOptions,
  });

  const { t } = useTranslation();
  const { formatPrice } = useCurrency();
  const { formatDate } = useDateFormat();

  const {
    activeFilterCount,
    advancedFilterCount,
    hasCustomDateFilters,
  } = useOrdersFilterStats(filters);

  const { socket, isConnected } = useSocket();

  useOrdersSocketListeners({
    socket,
    isConnected,
    page,
    limit,
    filtersRef,
    ordersRef,
    fetchOrdersRef,
    setOrders,
    setTotalOrders,
  });

  const operations = useOrdersOperations({
    orders,
    setOrders,
    filters,
    setFilters,
    page,
    setPage,
    totalPages,
    limit,
    setLimit,
    selectedOrders,
    setSelectedOrders,
    setShowAdvancedFilters,
    isTrashView,
    fetchOrders,
    user,
    navigate,
    t,
    getStatusDisplay,
    normalizeStatusCode,
    isCancellationStatus,
    getApiErrorMessage,
    selectedOrder,
    setSelectedOrder,
  });

  const decorators = useOrdersViewDecorators({
    t,
    formatDate,
    formatPrice,
    orderStatuses,
    paymentStatuses,
    orderStatusMap,
    paymentStatusMap,
    filters,
    showIncompleteInOrders,
    normalizeStatusCode,
    navigate,
    setSelectedOrder,
    setShowOrderModal,
    handleMarkAsViewed: operations.handleMarkAsViewed,
    setOrders,
  });

  const [isExporting, setIsExporting] = useState(false);

  const {
    getCustomerDisplayName,
    getUnifiedStatusDisplay,
    getPaymentStatusText,
    getAffiliateDisplayName,
    getOrderSourceText,
  } = decorators;

  const handleExportExcel = useCallback(async () => {
    if (isExporting || operations.displayedOrders.length === 0) return;
    setIsExporting(true);
    try {
      const exportHelpers: OrdersExportHelpers = {
        formatDate,
        getCustomerDisplayName,
        getOrderStatusText: (order) =>
          getUnifiedStatusDisplay(order, t).text || order.status || "",
        getPaymentStatusText: (order) =>
          getPaymentStatusText(
            (order.paymentStatus || "pending").toLowerCase(),
          ) ||
          order.paymentStatus ||
          "",
        getAffiliateDisplayName,
        getOrderSourceText,
        getOrderAmount,
      };

      if (isCapacitorNative()) {
        const downloadUrl = await uploadOrdersExportForNativeDownload(
          operations.displayedOrders,
          exportHelpers,
        );
        openNativeDownload(downloadUrl);
        toast.success(
          t("orders.exportExcelDone", {
            count: operations.displayedOrders.length,
          }),
        );
        return;
      }

      exportOrdersToExcel(operations.displayedOrders, exportHelpers);
    } catch (error) {
      console.error("Failed to export orders to Excel:", error);
      toast.error(t("orders.exportFailed"));
    } finally {
      setIsExporting(false);
    }
  }, [
    isExporting,
    operations.displayedOrders,
    formatDate,
    getCustomerDisplayName,
    getUnifiedStatusDisplay,
    getPaymentStatusText,
    getAffiliateDisplayName,
    getOrderSourceText,
    t,
  ]);

  const { toolbarSectionProps, tableSectionProps, modalsContainerProps } =
    useOrdersSectionsProps({
      filters,
      advancedFilterCount,
      activeFilterCount,
      ordersLoadError,
      showAdvancedFilters,
      setShowAdvancedFilters,
      fieldClassName,
      merchantOptions,
      affiliateOptions,
      storeOptions,
      affiliateOptionsError,
      onRetryAffiliates: retryAffiliateOptions,
      showOrderSourceFilter,
      showUnifiedOperationFilters,
      showMerchantOperationFilters,
      showAffiliateOperationFilter,
      hasCustomDateFilters,
      fetchOrders,
      onExportExcel: handleExportExcel,
      isExporting,
      hasOrders: operations.displayedOrders.length > 0,
      isAdmin,
      isMerchant,
      merchantSettlementSummary,
      merchantSettlementLoading,
      merchantSettlementError,
      formatPrice,
      canSelectOrders,
      selectedOrders,
      isTrashView,
      setSelectedOrders,
      hasActiveTurbo,
      hasActiveQpExpress,
      hasActiveBosta,
      hasActiveMega,
      loading,
      columnsToRender,
      tableColumnCount,
      tableDensity,
      page,
      totalPages,
      totalOrders,
      limit,
      changeTableDensity,
      orderStatuses,
      orders,
      setOrders,
      selectedOrder,
      setSelectedOrder,
      showOrderModal,
      setShowOrderModal,
      operations,
      decorators,
    });

  return { toolbarSectionProps, tableSectionProps, modalsContainerProps };
};
