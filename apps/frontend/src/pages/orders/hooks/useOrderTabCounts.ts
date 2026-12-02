import { useEffect, useState } from "react";
import { apiClient } from "../../../services/apiClient";

export interface OrderTabCounts {
  all?: number;
  unpaid?: number;
  unfulfilled?: number;
  completed?: number;
  cancelled?: number;
}

/**
 * Global per-tab order counts (Shopify-caliber): fetched once per mount,
 * unaffected by the active table filters. Any failure degrades silently -
 * tabs simply render without counts.
 *
 * The three requests behind these numbers are heavy (they scan the whole
 * orders table). They are deliberately deferred so they never compete with
 * the first page of the orders list for DB/CPU - the table renders first and
 * the tab counters fill in a moment later.
 */
export const useOrderTabCounts = (refreshTrigger = 0): OrderTabCounts => {
  const [counts, setCounts] = useState<OrderTabCounts>({});

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    timer = setTimeout(() => {
      if (cancelled) return;

      const summaryPromise = apiClient
        .get("/analytics/status-summary", {
          params: { statuses: "CONFIRMED,PROCESSING,DELIVERED,CANCELLED" },
        })
        .then((res: any) => {
          const rows: Array<{ status: string; ordersCount: number }> =
            res.data?.data?.rows || [];
          const by = (codes: string[]) =>
            rows
              .filter((r) => codes.includes(r.status))
              .reduce((s, r) => s + (r.ordersCount || 0), 0);
          return {
            unfulfilled: by(["CONFIRMED", "PROCESSING"]),
            completed: by(["DELIVERED"]),
            cancelled: by(["CANCELLED"]),
          } as Partial<OrderTabCounts>;
        })
        .catch(() => ({}));

      const unpaidPromise = apiClient
        .get("/orders-new/simple", { params: { paymentStatus: "PENDING", page: 1, limit: 1 } })
        .then((res: any) => ({
          unpaid: Number(res.data?.pagination?.total) || undefined,
        }))
        .catch(() => ({}));

      const allPromise = apiClient
        .get("/orders-new/simple", { params: { page: 1, limit: 1 } })
        .then((res: any) => ({
          all: Number(res.data?.pagination?.total) || undefined,
        }))
        .catch(() => ({}));

      Promise.all([summaryPromise, unpaidPromise, allPromise])
        .then(([summary, unpaid, all]) => {
          if (!cancelled) setCounts({ ...summary, ...unpaid, ...all });
        })
        .catch(() => {
          /* silent - tabs render without counts */
        });
    }, 1000);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [refreshTrigger]);

  return counts;
};

export default useOrderTabCounts;
