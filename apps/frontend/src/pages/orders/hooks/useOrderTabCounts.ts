import { useEffect, useState } from "react";
import { apiClient } from "../../../services/apiClient";
import { companyApi } from "../../../services/companyApi";
import type { MyCompany } from "../../../hooks/useMyCompanies";

export interface OrderTabCounts {
  all?: number;
  unpaid?: number;
  unfulfilled?: number;
  completed?: number;
  cancelled?: number;
}

const fetchCountsForClient = async (
  client: ReturnType<typeof companyApi>,
  skipToast: boolean,
): Promise<OrderTabCounts> => {
  const cfg = skipToast ? { _skipErrorToast: true } : {};
  const summaryPromise = client
    .get("/analytics/status-summary", {
      params: { statuses: "CONFIRMED,PROCESSING,DELIVERED,CANCELLED" },
      ...cfg,
    })
    .then((res: any) => {
      const rows: Array<{ status: string; ordersCount: number }> = res.data?.data?.rows || [];
      const by = (codes: string[]) =>
        rows.filter((r) => codes.includes(r.status)).reduce((s, r) => s + (r.ordersCount || 0), 0);
      return {
        unfulfilled: by(["CONFIRMED", "PROCESSING"]),
        completed: by(["DELIVERED"]),
        cancelled: by(["CANCELLED"]),
      } as Partial<OrderTabCounts>;
    })
    .catch(() => ({}));

  const unpaidPromise = client
    .get("/orders-new/simple", { params: { paymentStatus: "PENDING", page: 1, limit: 1 }, ...cfg })
    .then((res: any) => ({ unpaid: Number(res.data?.pagination?.total) || undefined }))
    .catch(() => ({}));

  const allPromise = client
    .get("/orders-new/simple", { params: { page: 1, limit: 1 }, ...cfg })
    .then((res: any) => ({ all: Number(res.data?.pagination?.total) || undefined }))
    .catch(() => ({}));

  const [summary, unpaid, all] = await Promise.all([summaryPromise, unpaidPromise, allPromise]);
  return { ...summary, ...unpaid, ...all };
};

const sumOptional = (values: Array<number | undefined>): number | undefined => {
  const defined = values.filter((v): v is number => typeof v === "number");
  return defined.length > 0 ? defined.reduce((a, b) => a + b, 0) : undefined;
};

/** Global per-tab order counts, summed across shown companies when in multi-company mode. */
export const useOrderTabCounts = (
  refreshTrigger = 0,
  shownCompanies?: MyCompany[],
): OrderTabCounts => {
  const [counts, setCounts] = useState<OrderTabCounts>({});
  const shownKey = shownCompanies?.map((c) => c.id).join(",") || "";

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (!shownCompanies || shownCompanies.length === 0) {
        void fetchCountsForClient(apiClient as unknown as ReturnType<typeof companyApi>, false)
          .then((res) => { if (!cancelled) setCounts(res); })
          .catch(() => undefined);
        return;
      }

      void Promise.all(
        shownCompanies.map((c) => fetchCountsForClient(companyApi(c.id), true)),
      )
        .then((list) => {
          if (cancelled) return;
          setCounts({
            all: sumOptional(list.map((x) => x.all)),
            unpaid: sumOptional(list.map((x) => x.unpaid)),
            unfulfilled: sumOptional(list.map((x) => x.unfulfilled)),
            completed: sumOptional(list.map((x) => x.completed)),
            cancelled: sumOptional(list.map((x) => x.cancelled)),
          });
        })
        .catch(() => undefined);
    }, 1000);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [refreshTrigger, shownKey]);

  return counts;
};

export default useOrderTabCounts;
