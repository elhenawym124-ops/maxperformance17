import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "../../services/apiClient";
import type { MyCompaniesOrdersData } from "../hr/my-companies-dashboard/types";

export type WorkKey = "messages" | "orders" | "approvals" | "tasks";

export interface WorkItem {
  id: string;
  title: string | null;
  detail?: string | null;
  at: string | null;
  late?: boolean;
  companyId: string;
  companyName: string;
}

export interface WorkData {
  /** False when the person may do this kind of work in none of their companies. */
  allowed: boolean;
  total: number;
  companies: Array<{ id: string; name: string; count: number }>;
  items: WorkItem[];
  /** Companies that could not be read. */
  missing: string[];
}

const RELOAD_MS = 120_000;
export const ORDER_DAYS = 30;

/** Orders come from the shared orders screen's own list, so both always agree. */
const readOrders = async (): Promise<WorkData> => {
  const from = new Date(Date.now() - ORDER_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { data } = await apiClient.get<{ data: MyCompaniesOrdersData }>("/my-companies/orders", {
    params: { status: "PENDING", startDate: from, limit: 8 },
    _skipErrorToast: true,
  });
  const { canView, totalOrders, totalsByCompany, orders } = data.data;
  return {
    allowed: canView !== false,
    total: totalOrders,
    companies: totalsByCompany.map(({ companyId, companyName, count }) => ({ id: companyId, name: companyName, count })),
    items: orders.map((order) => ({
      id: order.orderNumber,
      title: order.customerName,
      detail: order.orderNumber,
      at: order.createdAt,
      companyId: order.companyId,
      companyName: order.companyName,
    })),
    missing: [],
  };
};

const read = async (key: WorkKey): Promise<WorkData> => {
  if (key === "orders") return readOrders();
  const { data } = await apiClient.get<{ data: WorkData }>(`/my-work/${key}`, { _skipErrorToast: true });
  return data.data;
};

/** One kind of work over all companies, read again every two minutes while the page is on screen. */
export function useWorkSection(key: WorkKey) {
  const [data, setData] = useState<WorkData | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const round = useRef(0);

  const refresh = useCallback(async () => {
    round.current += 1;
    const asked = round.current;
    setLoading(true);
    try {
      const answer = await read(key);
      if (asked !== round.current) return;
      setData(answer);
      setFailed(false);
    } catch {
      if (asked !== round.current) return;
      setFailed(true);
    }
    setLoading(false);
  }, [key]);

  useEffect(() => {
    const whenShown = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    const timer = window.setInterval(whenShown, RELOAD_MS);
    document.addEventListener("visibilitychange", whenShown);
    return () => {
      round.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", whenShown);
    };
  }, [refresh]);

  return { data, failed, loading, refresh };
}

export type WorkSectionState = ReturnType<typeof useWorkSection>;
