import { demoDayApi, getAuthHeaders } from "../api";
import type {
  AssignTarget,
  ConfirmationStatsResponse,
  LeadHistoryResponse,
  LeadKind,
  QueueFilters,
  QueueResponse,
  WorkloadResponse,
} from "./types";

export class ConfirmationApiError extends Error {
  status: number;
  code?: string;
  nextAllowedAt?: string | null;

  constructor(message: string, status: number, code?: string, nextAllowedAt?: string | null) {
    super(message);
    this.name = "ConfirmationApiError";
    this.status = status;
    this.code = code;
    this.nextAllowedAt = nextAllowedAt;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
}

type Query = Record<string, string | number | undefined | null>;

function buildUrl(path: string, query: Query = {}): string {
  const url = new URL(demoDayApi(path));
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  fallback = "Request failed",
  query?: Query
): Promise<T> {
  const method = options.method || "GET";
  const res = await fetch(buildUrl(path, query), {
    method,
    headers: getAuthHeaders(),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok || !payload?.success) {
    const message = payload?.error || payload?.message || fallback;
    throw new ConfirmationApiError(
      message,
      res.status,
      payload?.code,
      payload?.nextAllowedAt || null
    );
  }
  return payload.data as T;
}

export async function fetchConfirmationQueue(filters: QueueFilters): Promise<QueueResponse> {
  return request<QueueResponse>(
    "confirmation/queue",
    {},
    "فشل جلب طابور التأكيد",
    {
      bucket: filters.bucket === "ALL" ? undefined : filters.bucket,
      assignedTo: filters.assignee === "all" ? undefined : filters.assignee,
      branchId: filters.branchId || undefined,
      locationType: filters.locationType || undefined,
      search: filters.q.trim() || undefined,
      page: filters.page,
    }
  );
}

export async function fetchConfirmationWorkload(): Promise<WorkloadResponse> {
  return request<WorkloadResponse>("confirmation/workload", {}, "فشل جلب أحمال الفريق");
}

export async function fetchConfirmationStats(
  startDate: string,
  endDate: string
): Promise<ConfirmationStatsResponse> {
  return request<ConfirmationStatsResponse>(
    "confirmation/stats",
    {},
    "فشل جلب تقرير الفريق",
    { startDate, endDate }
  );
}

export async function fetchLeadHistory(kind: LeadKind, id: string): Promise<LeadHistoryResponse> {
  return request<LeadHistoryResponse>(
    `confirmation/calls/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    {},
    "فشل جلب سجل الحجز"
  );
}

export interface LogCallPayload {
  kind: LeadKind;
  id: string;
  result?: string | null;
  channel?: string;
  notes?: string | null;
  nextCallbackAt?: string | null;
  durationSeconds?: number | null;
  telephonySessionId?: string | null;
}

export async function logLeadCall(payload: LogCallPayload): Promise<any> {
  return request<any>("confirmation/log-call", { method: "POST", body: payload }, "فشل تسجيل محاولة الاتصال");
}

export async function confirmLeadApi(kind: LeadKind, id: string, notes?: string | null): Promise<any> {
  return request<any>("confirmation/confirm", { method: "POST", body: { kind, id, notes } }, "فشل تأكيد الحجز");
}

export async function cancelLeadApi(kind: LeadKind, id: string, reason?: string | null): Promise<any> {
  return request<any>("confirmation/cancel", { method: "POST", body: { kind, id, reason } }, "فشل إلغاء الحجز");
}

export async function runLeadDistributionApi(): Promise<{
  distributedCount: number;
  skippedCount: number;
  message?: string;
}> {
  return request("lead-distribution/run", { method: "POST" }, "فشل تشغيل توزيع اللحجوزات");
}

export async function bulkAssignLeadsApi(
  items: AssignTarget[],
  targetUserId: string | null
): Promise<{
  assignedCount: number;
  skippedCount: number;
  skipped: Array<{ kind?: string; recordId?: string; reason?: string }>;
}> {
  return request(
    "lead-distribution/bulk-assign",
    {
      method: "POST",
      body: {
        items: items.map((item) => ({ kind: item.kind, recordId: item.id })),
        targetUserId,
      },
    },
    "فشل التعيين الجماعي لللحجوزات"
  );
}

export async function rebalanceLeadsApi(fromUserId: string): Promise<{
  reassignedCount: number;
  skippedCount: number;
}> {
  return request(
    "lead-distribution/rebalance",
    { method: "POST", body: { fromUserId } },
    "فشل نقل اللحجوزات"
  );
}

export async function assignLeadOwnerApi(
  kind: LeadKind,
  id: string,
  assignedToId: string | null
): Promise<{ assignedToId: string | null; assignedToName: string | null }> {
  return request(
    `registrations/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/assignee`,
    { method: "PUT", body: { assignedToId } },
    "فشل تحديث مسؤول المتابعة"
  );
}

export async function assignRequestsToEventApi(
  demoDayId: string,
  requestIds: string[]
): Promise<{
  demoDayId: string;
  demoDayTitle?: string;
  assignedCount: number;
  skippedCount: number;
  skipped: Array<{ requestId: string; studentName?: string; reason?: string }>;
}> {
  return request(
    "requests/assign",
    { method: "POST", body: { demoDayId, requestIds } },
    "فشل تحويل الطلبات لفعالية الديمو داي"
  );
}
