import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useCurrency } from "../../../hooks/useCurrency";
import { useDateFormat } from "../../../hooks/useDateFormat";
import useSocket from "../../../hooks/useSocket";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useCompany } from "../../../contexts/CompanyContext";
import type { WorkCompanies } from "../../../hooks/useWorkCompanies";
import { companyApi } from "../../../services/companyApi";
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
import { exportOrdersToExcel, type OrdersExportHelpers } from "../utils/ordersExport";
import { openNativeDownload, uploadOrdersExportForNativeDownload } from "../utils/ordersNativeExport";
import { getOrderAmount } from "../utils/ordersTableHelpers";
import { orderNumbersByCompany } from "../utils/orderCompany";
import { canSelectInCompany, canSelectOrder, computeActiveCarrierFlags, isMerchantInCompany } from "../utils/orderCompanyAccess";
import {
  normalizeStatusCode,
  isCancellationStatus,
  DEFAULT_ORDER_STATUSES,
  DEFAULT_PAYMENT_STATUSES,
  getApiErrorMessage,
} from "../ordersCompat";
import type { Order } from "../utils/orderTransformer";

export const useOrdersPageController = (work?: WorkCompanies) => {
  const { user } = useAuth();
  const { company } = useCompany();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const companyId = user?.companyId || company?.id || "default";
  const hasMulti = Boolean(work?.mine.length);
  const shown = work?.shown ?? [];
  const cacheScope = useMemo(
    () => (hasMulti ? shown.map((c) => c.id).sort().join(",") : companyId),
    [hasMulti, shown, companyId],
  );
  const companyNames = useMemo(
    () => new Map((work?.mine ?? []).map((c) => [c.id, c.name])),
    [work?.mine],
  );
  const adminCompanies = useMemo(
    () => (hasMulti ? shown.filter((c) => canSelectInCompany(user, c.id)) : []),
    [hasMulti, shown, user],
  );
  const [failedCompanies, setFailedCompanies] = useState<string[]>([]);

  const state = useOrdersInitialState({
    searchParams,
    companyId,
    cacheScope,
    userRole: user?.role,
  });

  const {
    orders, setOrders, ordersRef, loading, setLoading, ordersLoadError, setOrdersLoadError,
    isAdmin, isMerchant, canSelectOrders, selectedOrder, setSelectedOrder, showOrderModal,
    setShowOrderModal, page, setPage, limit, setLimit, totalOrders, setTotalOrders,
    totalPages, setTotalPages, selectedOrders, setSelectedOrders, showAdvancedFilters,
    setShowAdvancedFilters, filters, setFilters, effectiveFilters, filtersRef,
    showIncompleteInOrders, setShowIncompleteInOrders, setLastUpdatedAt,
  } = state;

  const effectiveIsAdmin = hasMulti ? adminCompanies.length > 0 : isAdmin;
  const effectiveCanSelectOrders = hasMulti ? adminCompanies.length > 0 : canSelectOrders;
  const canSelectRow = useCallback(
    (order: Order) => (hasMulti ? canSelectOrder(user, order) : effectiveCanSelectOrders),
    [hasMulti, user, effectiveCanSelectOrders],
  );

  // Reset paging/selection and close quick-view when the selected company scope changes
  const prevScopeRef = useRef(work?.scope ?? "");
  useEffect(() => {
    if (!hasMulti || !work || work.scope === prevScopeRef.current) return;
    prevScopeRef.current = work.scope;
    setPage(1);
    setSelectedOrders([]);
    if (selectedOrder?.companyId && !shown.some((c) => c.id === selectedOrder.companyId)) {
      setShowOrderModal(false);
      setSelectedOrder(null);
    }
  }, [hasMulti, work, shown, selectedOrder, setPage, setSelectedOrders, setShowOrderModal, setSelectedOrder]);

  const lookups = useOrdersLookupData({
    companyId,
    shownCompanies: hasMulti ? shown : undefined,
    adminCompanies: hasMulti ? adminCompanies : undefined,
    selectableCompanies: hasMulti ? adminCompanies : undefined,
    isAdmin: effectiveIsAdmin,
    isMerchant: hasMulti ? false : isMerchant,
    canSelectOrders: effectiveCanSelectOrders,
    merchantFilterId: filters.merchantId?.[0] || "",
    merchantFilterLength: filters.merchantId?.length || 0,
    affiliateFilterId: Array.isArray(filters.affiliateId) ? filters.affiliateId.join(",") : (filters.affiliateId || ""),
    defaultOrderStatuses: DEFAULT_ORDER_STATUSES,
    defaultPaymentStatuses: DEFAULT_PAYMENT_STATUSES,
    normalizeStatusCode,
    getApiErrorMessage,
  });

  const carrierFlags = useMemo(() => {
    if (!hasMulti) {
      return {
        hasActiveTurbo: lookups.hasActiveTurbo,
        hasActiveQpExpress: lookups.hasActiveQpExpress,
        hasActiveBosta: lookups.hasActiveBosta,
        hasActiveMega: lookups.hasActiveMega,
      };
    }
    const selectedIds = [...orderNumbersByCompany(selectedOrders).keys()].filter(Boolean);
    const targetIds = selectedIds.length > 0 ? selectedIds : adminCompanies.map((c) => c.id);
    const carriers = targetIds.flatMap((id) => lookups.activeCarriersByCompany.get(id) ?? []);
    return computeActiveCarrierFlags(carriers);
  }, [hasMulti, selectedOrders, adminCompanies, lookups]);

  const { fetchOrders, fetchOrdersRef } = useOrdersFetchOperations({
    companyId,
    cacheScope,
    mineCompanies: hasMulti ? work?.mine : undefined,
    shownCompanies: hasMulti ? shown : undefined,
    user,
    page,
    limit,
    filters,
    effectiveFilters,
    isMerchant: hasMulti ? false : isMerchant,
    ordersRef,
    setOrders,
    setTotalPages,
    setTotalOrders,
    setSelectedOrders,
    setPage,
    setLoading,
    setOrdersLoadError,
    setFailedCompanies,
    setLastUpdatedAt,
    setShowIncompleteInOrders,
  });

  useOrdersUrlSync({ filters, setFilters, page, setPage, limit, setLimit, searchParams, setSearchParams });

  const isTrashView = Array.isArray(filters.status) && filters.status.some((s) => s.toLowerCase() === "trash");
  const { tableDensity, changeTableDensity, columnsToRender, tableColumnCount } = useOrdersTableSettings({
    companyOrdersTableColumns: company?.settings?.ordersTableColumns,
    canSelectOrders: effectiveCanSelectOrders,
  });

  const fieldClassName =
    "theme-native-control w-full rounded-xl border border-border/80 bg-card px-3 py-2 text-sm text-foreground transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

  const permissions = useOrdersOperationPermissions({
    user,
    company,
    adminCompanies: hasMulti ? adminCompanies : undefined,
    isAdmin: effectiveIsAdmin,
    isMerchant: hasMulti ? false : isMerchant,
    filters,
    merchantOptions: lookups.merchantOptions,
    affiliateOptions: lookups.affiliateOptions,
  });

  const { t } = useTranslation();
  const { formatPrice } = useCurrency();
  const { formatDate } = useDateFormat();
  const { activeFilterCount, advancedFilterCount, hasCustomDateFilters } = useOrdersFilterStats(filters);
  const { socket, isConnected } = useSocket();

  useOrdersSocketListeners({
    socket,
    isConnected,
    feed: work?.feed,
    hasMultipleCompanies: hasMulti,
    page,
    limit,
    filtersRef,
    ordersRef,
    fetchOrdersRef,
    setOrders,
    setTotalOrders,
  });

  const operations = useOrdersOperations({
    orders, setOrders, filters, setFilters, page, setPage, totalPages, limit, setLimit,
    selectedOrders, setSelectedOrders, setShowAdvancedFilters, canSelectOrder: canSelectRow,
    companyNames, isTrashView, fetchOrders, user, navigate, t, getStatusDisplay,
    normalizeStatusCode, isCancellationStatus, getApiErrorMessage, selectedOrder, setSelectedOrder,
  });

  const decorators = useOrdersViewDecorators({
    t,
    formatDate,
    formatPrice,
    orderStatuses: lookups.orderStatuses,
    paymentStatuses: lookups.paymentStatuses,
    orderStatusMap: lookups.orderStatusMap,
    paymentStatusMap: lookups.paymentStatusMap,
    orderStatusesByCompany: lookups.orderStatusesByCompany,
    orderStatusMapByCompany: lookups.orderStatusMapByCompany,
    paymentStatusMapByCompany: lookups.paymentStatusMapByCompany,
    selectedOrders,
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
  const { getCustomerDisplayName, getUnifiedStatusDisplay, getPaymentStatusText, getAffiliateDisplayName, getOrderSourceText } = decorators;

  const handleExportExcel = useCallback(async () => {
    if (isExporting || operations.displayedOrders.length === 0) return;
    setIsExporting(true);
    try {
      const exportHelpers: OrdersExportHelpers = {
        formatDate,
        getCustomerDisplayName,
        getOrderStatusText: (order) => getUnifiedStatusDisplay(order, t).text || order.status || "",
        getPaymentStatusText: (order) =>
          getPaymentStatusText((order.paymentStatus || "pending").toLowerCase(), order.companyId) ||
          order.paymentStatus || "",
        getAffiliateDisplayName,
        getOrderSourceText,
        getOrderAmount,
        includeCompanyColumn: hasMulti,
      };
      if (isCapacitorNative()) {
        const exportApi = hasMulti && shown.length === 1 ? companyApi(shown[0]!.id) : companyApi();
        const downloadUrl = await uploadOrdersExportForNativeDownload(operations.displayedOrders, exportHelpers, exportApi);
        openNativeDownload(downloadUrl);
        toast.success(t("orders.exportExcelDone", { count: operations.displayedOrders.length }));
        return;
      }
      exportOrdersToExcel(operations.displayedOrders, exportHelpers);
    } catch (error) {
      console.error("Failed to export orders to Excel:", error);
      toast.error(t("orders.exportFailed"));
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, operations.displayedOrders, formatDate, getCustomerDisplayName, getUnifiedStatusDisplay, getPaymentStatusText, getAffiliateDisplayName, getOrderSourceText, hasMulti, shown, t]);

  return useOrdersSectionsProps({
    work,
    failedCompanies,
    filters,
    advancedFilterCount,
    activeFilterCount,
    ordersLoadError,
    showAdvancedFilters,
    setShowAdvancedFilters,
    fieldClassName,
    merchantOptions: lookups.merchantOptions,
    affiliateOptions: lookups.affiliateOptions,
    // The company list at the top of the page takes the place of this filter.
    storeOptions: hasMulti ? [] : lookups.storeOptions,
    affiliateOptionsError: lookups.affiliateOptionsError,
    onRetryAffiliates: lookups.retryAffiliateOptions,
    ...permissions,
    hasCustomDateFilters,
    fetchOrders,
    onExportExcel: handleExportExcel,
    isExporting,
    hasOrders: operations.displayedOrders.length > 0,
    isAdmin: effectiveIsAdmin,
    isMerchant: hasMulti ? false : isMerchant,
    selectedOrderIsMerchant: selectedOrder?.companyId ? isMerchantInCompany(user, selectedOrder.companyId) : isMerchant,
    merchantSettlementSummary: lookups.merchantSettlementSummary,
    merchantSettlementLoading: lookups.merchantSettlementLoading,
    merchantSettlementError: lookups.merchantSettlementError,
    formatPrice,
    canSelectOrders: effectiveCanSelectOrders,
    canSelectOrder: canSelectRow,
    selectedOrders,
    isTrashView,
    setSelectedOrders,
    ...carrierFlags,
    loading,
    columnsToRender,
    tableColumnCount,
    tableDensity,
    page,
    totalPages,
    totalOrders,
    limit,
    changeTableDensity,
    orderStatuses: lookups.orderStatuses,
    orderStatusesByCompany: lookups.orderStatusesByCompany,
    orders,
    setOrders,
    selectedOrder,
    setSelectedOrder,
    showOrderModal,
    setShowOrderModal,
    operations,
    decorators,
  });
};
