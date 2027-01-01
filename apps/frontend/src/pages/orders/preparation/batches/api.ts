import { apiClient } from "../../../../services/apiClient";
import type { BatchesData, BatchOrder, ScanResult } from "./types";

const BASE = "/orders-new/preparation/requests";

export const fetchBatches = async (): Promise<BatchesData> => {
  const res = await apiClient.get<{ data: BatchesData }>(`${BASE}/batches`);
  return res.data?.data;
};

export const fetchBatchOrders = async (id: string): Promise<BatchOrder[]> => {
  const res = await apiClient.get<{ data: { orders: BatchOrder[] } }>(
    `${BASE}/batches/${encodeURIComponent(id)}`,
  );
  return res.data?.data?.orders ?? [];
};

export const postHandover = async (code: string): Promise<ScanResult> => {
  const res = await apiClient.post<{ data: ScanResult }>(`${BASE}/handover`, { code });
  return res.data?.data;
};
