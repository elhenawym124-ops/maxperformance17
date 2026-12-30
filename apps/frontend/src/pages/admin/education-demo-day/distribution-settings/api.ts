import { demoDayApi, getAuthHeaders } from "../api";
import type {
  DistributionConfig,
  DistributionSettingsResponse,
  SimulationLeadPayload,
  SimulationResult,
} from "./types";

export class DistributionSettingsApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "DistributionSettingsApiError";
    this.status = status;
    this.code = code;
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
  const res = await fetch(buildUrl(path, query), {
    method: options.method || "GET",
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
    throw new DistributionSettingsApiError(
      payload?.error || payload?.message || fallback,
      res.status,
      payload?.code
    );
  }
  return payload.data as T;
}

export async function fetchDistributionSettings(): Promise<DistributionSettingsResponse> {
  return request<DistributionSettingsResponse>(
    "lead-distribution/settings",
    {},
    "فشل جلب إعدادات توزيع اللحجوزات"
  );
}

export async function saveDistributionSettings(
  patch: Record<string, unknown>
): Promise<DistributionConfig> {
  return request<DistributionConfig>(
    "lead-distribution/settings",
    { method: "PUT", body: patch },
    "فشل حفظ إعدادات توزيع اللحجوزات"
  );
}

export async function simulateDistribution(lead: SimulationLeadPayload): Promise<SimulationResult> {
  return request<SimulationResult>(
    "lead-distribution/simulate",
    { method: "POST", body: { lead } },
    "فشل محاكاة التوزيع"
  );
}

/** Light supervisor check used only to decide whether the settings tab is visible. */
export async function checkDistributionManageAccess(): Promise<boolean> {
  try {
    const data = await request<{ isSupervisor?: boolean }>(
      "confirmation/queue",
      {},
      "فشل التحقق من الصلاحية",
      { bucket: "ALL", limit: 1, page: 1 }
    );
    return data?.isSupervisor === true;
  } catch {
    return false;
  }
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}
