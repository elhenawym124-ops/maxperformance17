import { apiClient } from "../../../../services/apiClient";
import type { PrepRequestCarrier, PrepRequestsData, RejectInput } from "./types";

const BASE = "/orders-new/preparation/requests";

export const fetchPrepRequests = async (): Promise<PrepRequestsData> => {
  const res = await apiClient.get<{ data: PrepRequestsData }>(BASE);
  return res.data?.data;
};

export const fetchOrderPrepRequests = async (
  orderIdOrNumber: string,
): Promise<PrepRequestsData> => {
  const res = await apiClient.get<{ data: PrepRequestsData }>(
    `${BASE}/order/${encodeURIComponent(orderIdOrNumber)}`,
  );
  return res.data?.data;
};

export const approvePrepRequest = (id: string, version: string) =>
  apiClient.post(`${BASE}/${id}/approve`, { version });

/** What is left to do at the carrier, if anything. */
export const cancelFromPreparation = async (
  orderNumber: string,
  reason: string,
): Promise<PrepRequestCarrier | null> => {
  const res = await apiClient.post<{ data: { carrier: PrepRequestCarrier | null } }>(
    `${BASE}/cancel`,
    { orderNumber, reason },
  );
  return res.data?.data?.carrier ?? null;
};

export const rejectPrepRequest = ({ id, version, code, note }: RejectInput) =>
  apiClient.post(`${BASE}/${id}/reject`, { version, code, ...(note ? { note } : {}) });

export const withdrawPrepRequest = (id: string) => apiClient.post(`${BASE}/${id}/withdraw`);

export const waybillDonePrepRequest = (id: string) =>
  apiClient.post(`${BASE}/${id}/waybill-done`);

export const prepRequestErrorMessage = (error: unknown, fallback: string): string => {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data
    ?.message;
  return typeof message === "string" && message ? message : fallback;
};
