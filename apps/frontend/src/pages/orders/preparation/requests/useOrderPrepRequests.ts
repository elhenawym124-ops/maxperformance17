import { useCallback, useEffect, useState } from "react";
import { socketService } from "../../../../services/socketService";
import { fetchOrderPrepRequests } from "./api";
import type { PrepRequest } from "./types";

interface Options {
  skip?: boolean;
  /** Changing this value refetches (e.g. the order object after a save). */
  refreshKey?: unknown;
}

/** Requests of one order for the order details page. `enabled` false hides everything. */
export const useOrderPrepRequests = (orderNumber: string | undefined, options: Options = {}) => {
  const { skip = false, refreshKey } = options;
  const [enabled, setEnabled] = useState(false);
  const [requests, setRequests] = useState<PrepRequest[]>([]);

  const refetch = useCallback(async () => {
    if (!orderNumber || skip) return;
    try {
      const data = await fetchOrderPrepRequests(orderNumber);
      setEnabled(data?.enabled === true);
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch {
      setEnabled(false);
      setRequests([]);
    }
  }, [orderNumber, skip]);

  useEffect(() => {
    void refetch();
  }, [refetch, refreshKey]);

  useEffect(() => {
    if (!orderNumber || skip) return undefined;
    const onEvent = () => void refetch();
    socketService.on("preparation:request", onEvent);
    return () => {
      socketService.off("preparation:request", onEvent);
    };
  }, [orderNumber, skip, refetch]);

  const pending = enabled ? requests.find((r) => r.status === "PENDING") : undefined;
  const newest = enabled
    ? [...requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    : undefined;
  const rejected = !pending && newest?.status === "REJECTED" ? newest : undefined;

  return { enabled, pending, rejected, refetch };
};
