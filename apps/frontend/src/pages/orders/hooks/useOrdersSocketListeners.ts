import React, { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import type { LiveSource } from "../../../services/companyFeed";
import { transformOrder } from "../utils/orderTransformer";
import type { Order, RawOrder } from "../utils/orderTransformer";
import type { OrdersFilters } from "../ordersFilterTypes";

const FEED_REFETCH_THROTTLE_MS = 2000;

export type SocketOrderUpdate = Partial<Order> & {
  orderNumber: string;
  _refetch?: boolean;
};

export interface UseOrdersSocketListenersParams {
  socket: Socket | null;
  isConnected: boolean;
  feed?: LiveSource | null;
  hasMultipleCompanies?: boolean;
  page: number;
  limit: number;
  filtersRef: React.MutableRefObject<OrdersFilters>;
  ordersRef: React.MutableRefObject<Order[]>;
  fetchOrdersRef: React.MutableRefObject<() => Promise<void>>;
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  setTotalOrders: React.Dispatch<React.SetStateAction<number>>;
}

export function useOrdersSocketListeners({
  socket,
  isConnected,
  feed,
  hasMultipleCompanies = false,
  page,
  limit,
  filtersRef,
  ordersRef,
  fetchOrdersRef,
  setOrders,
  setTotalOrders,
}: UseOrdersSocketListenersParams): void {
  const lastRefetchAtRef = useRef(0);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (hasMultipleCompanies) {
      if (!feed) return;
      const scheduleRefetch = () => {
        const wait = lastRefetchAtRef.current + FEED_REFETCH_THROTTLE_MS - Date.now();
        if (wait <= 0) {
          lastRefetchAtRef.current = Date.now();
          void fetchOrdersRef.current();
          return;
        }
        if (refetchTimerRef.current) return;
        refetchTimerRef.current = setTimeout(() => {
          refetchTimerRef.current = null;
          lastRefetchAtRef.current = Date.now();
          void fetchOrdersRef.current();
        }, wait);
      };

      feed.on("order:created", scheduleRefetch);
      feed.on("order:updated", scheduleRefetch);
      feed.on("order:updated_bulk", scheduleRefetch);
      feed.on("order:deleted_bulk", scheduleRefetch);

      return () => {
        if (refetchTimerRef.current) {
          clearTimeout(refetchTimerRef.current);
          refetchTimerRef.current = null;
        }
        feed.off("order:created", scheduleRefetch);
        feed.off("order:updated", scheduleRefetch);
        feed.off("order:updated_bulk", scheduleRefetch);
        feed.off("order:deleted_bulk", scheduleRefetch);
      };
    }

    if (!socket || !isConnected) return;

    const hasActiveFilters = () => {
      const f = filtersRef.current;
      return Boolean(
        f.status.length > 0 ||
        f.paymentStatus.length > 0 ||
        f.sourceType.length > 0 ||
        (Array.isArray(f.confirmationSource) && f.confirmationSource.length > 0) ||
        f.merchantId.length > 0 ||
        f.affiliateId.length > 0 ||
        f.fulfillmentSource.length > 0 ||
        f.merchantOperationStatus.length > 0 ||
        f.merchantSettlementStatus.length > 0 ||
        f.search ||
        f.startDate ||
        f.endDate ||
        f.onlyUnseen ||
        f.onlyPostPurchaseOffer,
      );
    };

    // Listen for new orders
    const handleNewOrder = (newOrder: RawOrder) => {
      if (page !== 1) return;
      if (hasActiveFilters()) {
        void fetchOrdersRef.current();
        return;
      }
      const transformed = transformOrder(newOrder);
      if (ordersRef.current.some((o) => o.orderNumber === transformed.orderNumber)) {
        return;
      }
      setOrders((prev) => [transformed, ...prev].slice(0, limit));
      setTotalOrders((prev) => prev + 1);
    };

    // Listen for order updates
    const handleOrderUpdate = (updatedData: SocketOrderUpdate) => {
      if (updatedData._refetch) {
        void fetchOrdersRef.current();
        return;
      }

      setOrders((prev) =>
        prev.map((order) => {
          if (order.orderNumber === updatedData.orderNumber) {
            return { ...order, ...updatedData };
          }
          return order;
        }),
      );
    };

    // Listen for bulk updates
    const handleBulkUpdate = () => {
      void fetchOrdersRef.current();
    };

    const handleBulkDelete = () => {
      void fetchOrdersRef.current();
    };

    socket.on("order:created", handleNewOrder);
    socket.on("order:updated", handleOrderUpdate);
    socket.on("order:updated_bulk", handleBulkUpdate);
    socket.on("order:deleted_bulk", handleBulkDelete);

    return () => {
      socket.off("order:created", handleNewOrder);
      socket.off("order:updated", handleOrderUpdate);
      socket.off("order:updated_bulk", handleBulkUpdate);
      socket.off("order:deleted_bulk", handleBulkDelete);
    };
  }, [
    socket,
    isConnected,
    feed,
    hasMultipleCompanies,
    page,
    limit,
    filtersRef,
    ordersRef,
    fetchOrdersRef,
    setOrders,
    setTotalOrders,
  ]);
}
