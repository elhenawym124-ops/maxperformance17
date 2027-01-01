import type { PrepRequest } from "./types";

export type RequestChip = "pending" | "cancel" | "edit" | "rejected";
export const REQUEST_CHIPS: RequestChip[] = ["pending", "cancel", "edit", "rejected"];

const CHIP_FILTERS: Record<RequestChip, (r: PrepRequest) => boolean> = {
  pending: (r) => r.status === "PENDING",
  cancel: (r) => r.type === "CANCEL",
  edit: (r) => r.type === "EDIT",
  rejected: (r) => r.status === "REJECTED",
};

export const filterRequests = (requests: PrepRequest[], chip: RequestChip) =>
  requests.filter(CHIP_FILTERS[chip]);

export const countRequests = (requests: PrepRequest[]): Record<RequestChip, number> => ({
  pending: filterRequests(requests, "pending").length,
  cancel: filterRequests(requests, "cancel").length,
  edit: filterRequests(requests, "edit").length,
  rejected: filterRequests(requests, "rejected").length,
});

export const pendingOldestFirst = (requests: PrepRequest[]) =>
  requests
    .filter((r) => r.status === "PENDING")
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

export const parseChip = (value: string | null): RequestChip | null =>
  REQUEST_CHIPS.includes(value as RequestChip) ? (value as RequestChip) : null;

export type TFn = (key: string, options?: Record<string, unknown>) => string;

export const timeAgo = (iso: string | null, t: TFn, now = Date.now()): string => {
  if (!iso) return "";
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return t("preparation.requests.ago.now");
  if (minutes < 60) return t("preparation.requests.ago.minutes", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("preparation.requests.ago.hours", { count: hours });
  return t("preparation.requests.ago.days", { count: Math.floor(hours / 24) });
};

export const rejectionText = (r: PrepRequest): string =>
  [r.rejectReason, r.rejectNote ? `(${r.rejectNote})` : ""].filter(Boolean).join(" ");
