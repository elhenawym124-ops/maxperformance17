import { useCallback } from "react";
import { toast } from "sonner";
import { companyApi } from "../../../services/companyApi";
import type { Order } from "../utils/orderTransformer";
import { normalizeOrderStatus, normalizePaymentStatus } from "../utils/orderTransformer";
import { orderKey } from "../utils/orderCompany";
import { parseOrderRef } from "../utils/orderCompanyAccess";

export interface UseOrdersSingleMutationsParams {
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  selectedOrder: Order | null;
  setSelectedOrder: React.Dispatch<React.SetStateAction<Order | null>>;
  normalizeStatusCode: (code: string) => string;
  isCancellationStatus: (status: string) => boolean;
  getApiErrorMessage: (error: unknown, fallback: string) => string;
  t: (key: string, params?: any) => string;
}

export function useOrdersSingleMutations({
  orders,
  setOrders,
  selectedOrder,
  setSelectedOrder,
  normalizeStatusCode,
  isCancellationStatus,
  getApiErrorMessage,
  t,
}: UseOrdersSingleMutationsParams) {
  const handleUpdateStatus = useCallback(
    async (ref: string, newStatus: string, explicitCompanyId?: string | null) => {
      const { key, companyId, orderNumber } = parseOrderRef(ref, explicitCompanyId);
      const api = companyApi(companyId);
      const normalizedStatus = normalizeStatusCode(newStatus);
      let notes = "";

      if (isCancellationStatus(normalizedStatus)) {
        const cancellationReason = window.prompt(t("orders.cancellationReasonPrompt"));
        if (cancellationReason === null) return;
        notes = cancellationReason.trim();
        if (!notes) {
          toast.error(t("orders.cancellationReasonRequired"));
          return;
        }
      }

      const previousRow = orders.find((o) => orderKey(o) === key);
      const previousSelectedStatus =
        selectedOrder && orderKey(selectedOrder) === key ? selectedOrder.status : undefined;
      const displayStatus = normalizeOrderStatus(normalizedStatus);

      setOrders((prev) =>
        prev.map((order) =>
          orderKey(order) === key ? { ...order, status: displayStatus } : order,
        ),
      );
      if (selectedOrder && orderKey(selectedOrder) === key) {
        setSelectedOrder({ ...selectedOrder, status: displayStatus });
      }

      const rollback = () => {
        if (previousRow) {
          setOrders((prev) =>
            prev.map((order) =>
              orderKey(order) === key ? { ...order, status: previousRow.status } : order,
            ),
          );
        }
        if (previousSelectedStatus !== undefined) {
          setSelectedOrder((prev) =>
            prev && orderKey(prev) === key ? { ...prev, status: previousSelectedStatus } : prev,
          );
        }
      };

      try {
        const response = await api.post(`/orders-new/simple/${orderNumber}/status`, {
          status: normalizedStatus,
          notes,
        });
        const data = response.data;
        if (!data.success) {
          rollback();
          toast.error(data.message || t("orders.statusUpdateFailed"));
        }
      } catch (error: unknown) {
        console.error("Error updating status:", error);
        rollback();
        const errorMessage = getApiErrorMessage(error, t("orders.updateError"));
        toast.error(t("orders.statusUpdateFailedMsg", { error: errorMessage }));
      }
    },
    [orders, selectedOrder, setOrders, setSelectedOrder, normalizeStatusCode, isCancellationStatus, getApiErrorMessage, t],
  );

  const handleUpdatePaymentStatus = useCallback(
    async (ref: string, newStatus: string, explicitCompanyId?: string | null) => {
      const { key, companyId, orderNumber } = parseOrderRef(ref, explicitCompanyId);
      const api = companyApi(companyId);
      const previousRow = orders.find((o) => orderKey(o) === key);
      const previousSelectedPayment =
        selectedOrder && orderKey(selectedOrder) === key
          ? selectedOrder.paymentStatus
          : undefined;
      const normalizedStatus = normalizePaymentStatus(newStatus, false);

      setOrders((prev) =>
        prev.map((order) =>
          orderKey(order) === key ? { ...order, paymentStatus: normalizedStatus } : order,
        ),
      );
      if (selectedOrder && orderKey(selectedOrder) === key) {
        setSelectedOrder({ ...selectedOrder, paymentStatus: normalizedStatus });
      }

      const rollback = () => {
        if (previousRow) {
          setOrders((prev) =>
            prev.map((order) =>
              orderKey(order) === key
                ? { ...order, paymentStatus: previousRow.paymentStatus }
                : order,
            ),
          );
        }
        if (previousSelectedPayment !== undefined) {
          setSelectedOrder((prev) =>
            prev && orderKey(prev) === key
              ? { ...prev, paymentStatus: previousSelectedPayment }
              : prev,
          );
        }
      };

      try {
        const response = await api.post(`/orders-new/simple/${orderNumber}/payment-status`, {
          paymentStatus: newStatus,
        });
        const data = response.data;
        if (!data.success) {
          rollback();
          toast.error(data.message || t("orders.paymentStatusUpdateFailed"));
        }
      } catch (error: unknown) {
        console.error("Error updating payment status:", error);
        rollback();
        const errorMessage = getApiErrorMessage(error, t("orders.paymentUpdateError"));
        toast.error(t("orders.paymentUpdateFailedMsg", { error: errorMessage }));
      }
    },
    [orders, selectedOrder, setOrders, setSelectedOrder, getApiErrorMessage, t],
  );

  const handleMarkAsViewed = useCallback(
    async (ref: string, explicitCompanyId?: string | null) => {
      const { key, companyId, orderNumber } = parseOrderRef(ref, explicitCompanyId);
      const api = companyApi(companyId);

      setOrders((prev) =>
        prev.map((o) =>
          orderKey(o) === key || (!companyId && o.id === orderNumber)
            ? { ...o, isViewed: true }
            : o,
        ),
      );
      setSelectedOrder((prev) =>
        prev && (orderKey(prev) === key || (!companyId && prev.id === orderNumber))
          ? { ...prev, isViewed: true }
          : prev,
      );

      try {
        await api.post(`/orders-new/simple/${orderNumber}/viewed`);
      } catch (error) {
        console.error("Error marking order as viewed:", error);
      }
    },
    [setOrders, setSelectedOrder],
  );

  return {
    handleUpdateStatus,
    handleUpdatePaymentStatus,
    handleMarkAsViewed,
  };
}
