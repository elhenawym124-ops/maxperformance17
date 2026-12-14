import { buildApiUrl } from "../../../utils/urlHelper";
import { getCompanyId, getAuthHeaders } from "../education-management/api";

export type Period = "all" | "30d" | "7d" | "today";

export const buildNotificationUrl = (path: string): string => {
  const base = buildApiUrl(`education/notifications/${path}`);
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    url = new URL(base, window.location.origin);
  }
  const companyId = getCompanyId();
  if (companyId) url.searchParams.set("companyId", companyId);
  return url.toString();
};

const readJson = async (res: Response) => {
  try {
    return await res.json();
  } catch {
    return {};
  }
};

export const fetchFunnel = async (period: Period, isEn: boolean) => {
  const res = await fetch(buildNotificationUrl(`funnel?period=${period}`), {
    headers: getAuthHeaders(),
  });
  const payload = await readJson(res);
  if (!payload.success) {
    throw new Error(payload.error || payload.message || (isEn ? "Failed to load funnel" : "فشل جلب بيانات الفانل"));
  }
  return payload.data;
};

export const fetchAttribution = async (period: Period) => {
  const base = buildApiUrl(`education/demo-day/analytics/attribution?period=${period}`);
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    url = new URL(base, window.location.origin);
  }
  const companyId = getCompanyId();
  if (companyId) url.searchParams.set("companyId", companyId);
  try {
    const res = await fetch(url.toString(), { headers: getAuthHeaders() });
    const payload = await readJson(res);
    return payload.success ? payload.data : null;
  } catch {
    return null;
  }
};

export type LogStatusFilter = "all" | "success" | "failed" | "SENT" | "DELIVERED" | "READ";

export type LogQuery = { limit: number; event: string; status: LogStatusFilter; search: string };

export const fetchLogs = async (query: LogQuery, isEn: boolean) => {
  let path = `logs?limit=${query.limit}`;
  if (query.event) path += `&eventType=${encodeURIComponent(query.event)}`;
  if (query.status !== "all") path += `&status=${query.status}`;
  if (query.search.trim()) path += `&search=${encodeURIComponent(query.search.trim())}`;

  const res = await fetch(buildNotificationUrl(path), { headers: getAuthHeaders() });
  const payload = await readJson(res);
  if (!payload.success) {
    throw new Error(payload.error || payload.message || (isEn ? "Failed to load logs" : "فشل جلب السجلات"));
  }
  return Array.isArray(payload.data) ? payload.data : [];
};

export const fetchTemplatesCount = async (): Promise<number | null> => {
  try {
    const res = await fetch(buildNotificationUrl("schedule"), { headers: getAuthHeaders() });
    const payload = await readJson(res);
    const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
    return rows.length;
  } catch {
    return null;
  }
};

export const sendTestNotification = async (phone: string, eventType: string) => {
  const res = await fetch(buildNotificationUrl("test"), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ phone: phone.trim(), eventType }),
  });
  const payload = await readJson(res);
  return payload;
};
