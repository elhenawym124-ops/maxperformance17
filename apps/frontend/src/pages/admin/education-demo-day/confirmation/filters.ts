import type { QueueBucket, QueueFilters } from "./types";

export const QUEUE_BUCKETS: QueueBucket[] = [
  "ALL",
  "UNASSIGNED",
  "NEW",
  "CALLBACK_DUE",
  "SLA_BREACHED",
  "NO_ANSWER",
  "CONFIRMED",
];

const VALID_BUCKETS = new Set<string>(QUEUE_BUCKETS);

export function parseQueueFilters(params: URLSearchParams): QueueFilters {
  const rawBucket = String(params.get("bucket") || "ALL").toUpperCase();
  const bucket = (VALID_BUCKETS.has(rawBucket) ? rawBucket : "ALL") as QueueBucket;
  const rawPage = Number.parseInt(params.get("page") || "1", 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const location = String(params.get("location") || "").toUpperCase();
  return {
    bucket,
    assignee: String(params.get("assignee") || "all"),
    branchId: String(params.get("branch") || ""),
    locationType: location === "ONLINE" || location === "OFFLINE" ? location : "",
    q: String(params.get("q") || ""),
    page,
  };
}

/** Serialize the queue filters back into URL params, preserving unrelated params such as `tab`. */
export function writeQueueFilters(params: URLSearchParams, filters: QueueFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  if (filters.bucket && filters.bucket !== "ALL") next.set("bucket", filters.bucket);
  else next.delete("bucket");
  if (filters.assignee && filters.assignee !== "all") next.set("assignee", filters.assignee);
  else next.delete("assignee");
  if (filters.branchId) next.set("branch", filters.branchId);
  else next.delete("branch");
  if (filters.locationType) next.set("location", filters.locationType);
  else next.delete("location");
  if (filters.q.trim()) next.set("q", filters.q);
  else next.delete("q");
  if (filters.page > 1) next.set("page", String(filters.page));
  else next.delete("page");
  return next;
}

export function filtersKey(filters: QueueFilters): string {
  return `${filters.bucket}|${filters.assignee}|${filters.branchId}|${filters.locationType}|${filters.q.trim()}|${filters.page}`;
}
