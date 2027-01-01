import { useCallback, useMemo } from "react";
import type { Order } from "../utils/orderTransformer";
import type { OrderStatusDefinition } from "../ordersConstants";
import type { OrdersModalsContainerProps } from "../components/OrdersModalsContainer";
import type { ConfirmSourceDialogProps } from "../components/ConfirmSourceDialog";
import { orderKey } from "../utils/orderCompany";

export interface UseOrdersModalsContainerPropsOptions {
  selectedOrder: Order | null;
  setSelectedOrder: (order: Order | null) => void;
  showOrderModal: boolean;
  setShowOrderModal: (val: boolean) => void;
  isMerchant: boolean;
  selectedOrderIsMerchant?: boolean;
  orderStatuses: OrderStatusDefinition[];
  orderStatusesByCompany?: Map<string, OrderStatusDefinition[]>;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  selectedInvoice: any | null;
  setSelectedInvoice: (invoice: any | null) => void;
  confirmSourceDialog?: ConfirmSourceDialogProps;
}

export function useOrdersModalsContainerProps({
  selectedOrder,
  setSelectedOrder,
  showOrderModal,
  setShowOrderModal,
  isMerchant,
  selectedOrderIsMerchant,
  orderStatuses,
  orderStatusesByCompany,
  orders: _orders,
  setOrders,
  selectedInvoice,
  setSelectedInvoice,
  confirmSourceDialog,
}: UseOrdersModalsContainerPropsOptions): OrdersModalsContainerProps {
  const onOrderUpdate = useCallback(
    (updatedOrder: Order) => {
      const merged: Order =
        selectedOrder && !updatedOrder.companyId && selectedOrder.companyId
          ? {
              ...updatedOrder,
              companyId: selectedOrder.companyId,
              companyName: updatedOrder.companyName ?? selectedOrder.companyName,
            }
          : updatedOrder;
      const targetKey = orderKey(merged);
      setSelectedOrder(merged);
      setOrders((prev) =>
        prev.map((o) => (orderKey(o) === targetKey ? merged : o)),
      );
    },
    [selectedOrder, setSelectedOrder, setOrders],
  );

  const resolvedOrderStatuses = useMemo(() => {
    if (selectedOrder?.companyId && orderStatusesByCompany?.has(selectedOrder.companyId)) {
      return orderStatusesByCompany.get(selectedOrder.companyId) ?? orderStatuses;
    }
    return orderStatuses;
  }, [selectedOrder?.companyId, orderStatusesByCompany, orderStatuses]);

  return useMemo<OrdersModalsContainerProps>(
    () => ({
      selectedOrder,
      setSelectedOrder,
      showOrderModal,
      setShowOrderModal,
      isMerchant: selectedOrderIsMerchant ?? isMerchant,
      orderStatuses: resolvedOrderStatuses,
      onOrderUpdate,
      selectedInvoice,
      setSelectedInvoice,
      confirmSourceDialog,
    }),
    [
      selectedOrder,
      setSelectedOrder,
      showOrderModal,
      setShowOrderModal,
      selectedOrderIsMerchant,
      isMerchant,
      resolvedOrderStatuses,
      onOrderUpdate,
      selectedInvoice,
      setSelectedInvoice,
      confirmSourceDialog,
    ],
  );
}
