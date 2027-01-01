import type React from "react";
import type { WorkCompanies } from "../../../hooks/useWorkCompanies";
import type { OrdersToolbarSectionProps } from "../components/OrdersToolbarSection";
import type { OrdersTableSectionProps } from "../components/OrdersTableSection";
import type { OrdersModalsContainerProps } from "../components/OrdersModalsContainer";
import type { OrdersFilters } from "../ordersFilterTypes";
import type { Order, AffiliateStoreOption } from "../utils/orderTransformer";
import type {
  OrderStatusDefinition,
  MerchantFilterOption,
  MerchantSettlementSummary,
} from "../ordersConstants";
import type { AffiliateFilterOption } from "../utils/orderTransformer";
import type { TableDensity } from "./useOrdersTableSettings";
import type { UseOrdersOperationsReturn } from "./useOrdersOperations";
import type { UseOrdersViewDecoratorsReturn } from "./useOrdersViewDecorators";
import { useOrdersToolbarSectionProps } from "./useOrdersToolbarSectionProps";
import { useOrdersTableSectionProps } from "./useOrdersTableSectionProps";
import { useOrdersModalsContainerProps } from "./useOrdersModalsContainerProps";
import type { ConfirmSourceDialogProps } from "../components/ConfirmSourceDialog";
import { useMemo } from "react";

export interface UseOrdersSectionsPropsOptions {
  work?: WorkCompanies;
  failedCompanies?: string[];
  filters: OrdersFilters;
  advancedFilterCount: number;
  activeFilterCount: number;
  ordersLoadError: string | null;
  showAdvancedFilters: boolean;
  setShowAdvancedFilters: React.Dispatch<React.SetStateAction<boolean>>;
  fieldClassName: string;
  merchantOptions: MerchantFilterOption[];
  affiliateOptions: AffiliateFilterOption[];
  storeOptions?: AffiliateStoreOption[];
  affiliateOptionsError?: string;
  onRetryAffiliates?: () => void;
  showOrderSourceFilter: boolean;
  showUnifiedOperationFilters: boolean;
  showMerchantOperationFilters: boolean;
  showAffiliateOperationFilter: boolean;
  hasCustomDateFilters: boolean;
  fetchOrders: () => void;
  onExportExcel?: () => void;
  isExporting?: boolean;
  hasOrders?: boolean;

  isAdmin: boolean;
  isMerchant: boolean;
  selectedOrderIsMerchant?: boolean;
  merchantSettlementSummary: MerchantSettlementSummary | null;
  merchantSettlementLoading: boolean;
  merchantSettlementError: string | null;
  formatPrice: (amount: number | null | undefined, currencyCode?: string) => string;

  canSelectOrders: boolean;
  canSelectOrder?: (order: Order) => boolean;
  selectedOrders: string[];
  isTrashView?: boolean;
  setSelectedOrders: (orders: string[]) => void;
  hasActiveTurbo: boolean;
  hasActiveQpExpress: boolean;
  hasActiveBosta: boolean;
  hasActiveMega?: boolean;
  loading: boolean;
  columnsToRender: string[];
  tableColumnCount: number;
  tableDensity: TableDensity;
  page: number;
  totalPages: number;
  totalOrders: number;
  limit: number;
  changeTableDensity: (density: TableDensity) => void;

  orderStatuses: OrderStatusDefinition[];
  orderStatusesByCompany?: Map<string, OrderStatusDefinition[]>;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  selectedOrder: Order | null;
  setSelectedOrder: (order: Order | null) => void;
  showOrderModal: boolean;
  setShowOrderModal: (val: boolean) => void;

  operations: UseOrdersOperationsReturn;
  decorators: UseOrdersViewDecoratorsReturn;
}

export interface UseOrdersSectionsPropsReturn {
  toolbarSectionProps: OrdersToolbarSectionProps;
  tableSectionProps: OrdersTableSectionProps;
  modalsContainerProps: OrdersModalsContainerProps;
}

export function useOrdersSectionsProps({
  work,
  failedCompanies,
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
  onRetryAffiliates,
  showOrderSourceFilter,
  showUnifiedOperationFilters,
  showMerchantOperationFilters,
  showAffiliateOperationFilter,
  hasCustomDateFilters,
  fetchOrders,
  onExportExcel,
  isExporting,
  hasOrders,
  isAdmin,
  isMerchant,
  selectedOrderIsMerchant,
  merchantSettlementSummary,
  merchantSettlementLoading,
  merchantSettlementError,
  formatPrice,
  canSelectOrders,
  canSelectOrder,
  selectedOrders,
  isTrashView,
  setSelectedOrders,
  hasActiveTurbo,
  hasActiveQpExpress,
  hasActiveBosta,
  hasActiveMega = false,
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
  orderStatusesByCompany,
  orders,
  setOrders,
  selectedOrder,
  setSelectedOrder,
  showOrderModal,
  setShowOrderModal,
  operations,
  decorators,
}: UseOrdersSectionsPropsOptions): UseOrdersSectionsPropsReturn {
  const toolbarSectionProps = useOrdersToolbarSectionProps({
    work,
    failedCompanies,
    filters,
    advancedFilterCount,
    ordersLoadError,
    showAdvancedFilters,
    setShowAdvancedFilters,
    fieldClassName,
    filterableOrderStatuses: decorators.filterableOrderStatuses,
    filterablePaymentStatuses: decorators.filterablePaymentStatuses,
    merchantOptions,
    affiliateOptions,
    storeOptions,
    affiliateOptionsError,
    onRetryAffiliates,
    showOrderSourceFilter,
    showUnifiedOperationFilters,
    showMerchantOperationFilters,
    showAffiliateOperationFilter,
    hasCustomDateFilters,
    getAffiliateDisplayName: decorators.getAffiliateDisplayName,
    handleFilterChange: operations.handleFilterChange,
    applySavedFilters: operations.applySavedFilters,
    clearAdvancedFilters: operations.clearAdvancedFilters,
    setQuickDate: operations.setQuickDate,
    fetchOrders,
    onExportExcel,
    isExporting,
    hasOrders: hasOrders ?? (Array.isArray(operations.displayedOrders) ? operations.displayedOrders.length > 0 : false),
    isAdmin,
    isMerchant,
    merchantSettlementSummary,
    merchantSettlementLoading,
    merchantSettlementError,
    formatPrice,
    getFulfillmentSourceText: decorators.getFulfillmentSourceText,
  });

  const tableSectionProps = useOrdersTableSectionProps({
    canSelectOrders,
    canSelectOrder,
    selectedOrders,
    bulkUpdatableStatuses: decorators.bulkUpdatableStatuses,
    isTrashView,
    bulkProcessing: operations.bulkProcessing,
    printingInvoices: operations.printingInvoices,
    setSelectedOrders,
    handleBulkStatusUpdate: operations.handleBulkStatusUpdate,
    handleBulkPrintInvoices: operations.handleBulkPrintInvoices,
    handleBulkDelete: operations.handleBulkDelete,
    hasActiveTurbo,
    hasActiveQpExpress,
    hasActiveBosta,
    hasActiveMega,
    handleBulkCreateTurboShipments: operations.handleBulkCreateTurboShipments,
    handleBulkResolveTurboAreas: operations.handleBulkResolveTurboAreas,
    handleBulkCreateQpExpressShipments: operations.handleBulkCreateQpExpressShipments,
    handleBulkCreateBostaShipments: operations.handleBulkCreateBostaShipments,
    handleBulkCreateMegaShipments: operations.handleBulkCreateMegaShipments,
    displayedOrders: operations.displayedOrders,
    loading,
    ordersLoadError,
    isMerchant,
    activeFilterCount,
    search: filters.search,
    columnsToRender,
    tableColumnCount,
    tableDensity,
    page,
    totalPages,
    totalOrders,
    limit,
    mobileListHelpers: decorators.mobileListHelpers,
    tableHelpers: decorators.tableHelpers,
    handleOpenOrder: decorators.handleOpenOrder,
    toggleOrderSelection: operations.toggleOrderSelection,
    toggleAllSelection: operations.toggleAllSelection,
    handleMarkAsViewed: operations.handleMarkAsViewed,
    clearAllFilters: operations.clearAllFilters,
    handleCustomerRatingChange: decorators.handleCustomerRatingChange,
    handlePageChange: operations.handlePageChange,
    handleLimitChange: operations.handleLimitChange,
    changeTableDensity,
  });

  const confirmSourceDialog = useMemo<ConfirmSourceDialogProps | undefined>(() => {
    if (operations.pendingConfirmBulkCount !== null) {
      return {
        open: true,
        count: operations.pendingConfirmBulkCount,
        busy: operations.bulkProcessing,
        onSelect: (source) => {
          void operations.confirmPendingBulkStatus(source);
        },
        onCancel: operations.cancelPendingBulkStatus,
      };
    }
    if (operations.pendingConfirmSingle !== null) {
      return {
        open: true,
        count: 1,
        busy: operations.singleConfirmProcessing,
        onSelect: (source) => {
          void operations.confirmPendingSingleStatus(source);
        },
        onCancel: operations.cancelPendingSingleStatus,
      };
    }
    return undefined;
  }, [
    operations.pendingConfirmBulkCount,
    operations.bulkProcessing,
    operations.confirmPendingBulkStatus,
    operations.cancelPendingBulkStatus,
    operations.pendingConfirmSingle,
    operations.singleConfirmProcessing,
    operations.confirmPendingSingleStatus,
    operations.cancelPendingSingleStatus,
  ]);

  const modalsContainerProps = useOrdersModalsContainerProps({
    selectedOrder,
    setSelectedOrder,
    showOrderModal,
    setShowOrderModal,
    isMerchant,
    selectedOrderIsMerchant,
    orderStatuses,
    orderStatusesByCompany,
    orders,
    setOrders,
    selectedInvoice: operations.selectedInvoice,
    setSelectedInvoice: operations.setSelectedInvoice,
    confirmSourceDialog,
  });

  return {
    toolbarSectionProps,
    tableSectionProps,
    modalsContainerProps,
  };
}
