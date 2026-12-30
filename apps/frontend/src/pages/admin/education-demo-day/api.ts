import { buildApiUrl } from "../../../utils/urlHelper";
import tokenManager from "../../../utils/tokenManager";
import {
  DemoDayEvent,
  DemoDayAttendee,
  AttendanceMarkItem,
  MarkDemoDayAttendanceResult,
  RegistrationKind,
  RegistrationFollowUpStatus,
  UnifiedRegistrationsResponse,
  DemoLeadDistributionResponse,
  DemoLeadDistributionSettings,
} from "./types";

export const getCompanyId = (): string | null => {
  try {
    const token = tokenManager.getAccessToken();
    if (token) {
      const parts = token.split(".");
      if (parts.length === 3) {
        const base64Url = parts[1] || "";
        const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
        const payload = JSON.parse(atob(padded));
        if (payload?.companyId && typeof payload.companyId === "string") {
          return payload.companyId;
        }
      }
    }
  } catch {}

  try {
    if (typeof window !== "undefined") {
      const direct =
        localStorage.getItem("activeCompanyId") ||
        localStorage.getItem("currentCompanyId") ||
        sessionStorage.getItem("currentCompanyId") ||
        localStorage.getItem("companyId");
      if (direct) return direct;

      const userRaw = localStorage.getItem("user") || sessionStorage.getItem("user");
      if (userRaw) {
        const user = JSON.parse(userRaw);
        return user?.companyId || user?.company?.id || user?.currentCompanyId || null;
      }
    }
  } catch {}

  return null;
};

export const getAuthHeaders = (): Record<string, string> => {
  const headers = tokenManager.createAuthHeaders({
    "Content-Type": "application/json",
  });
  const cid = getCompanyId();
  if (cid) headers["X-Company-Id"] = cid;
  return headers as Record<string, string>;
};

export const demoDayApi = (path: string): string => {
  const base = buildApiUrl(`education/demo-day${path ? `/${path}` : ""}`);
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    url = new URL(base, typeof window !== "undefined" ? window.location.origin : "http://localhost");
  }
  const cid = getCompanyId();
  if (cid) url.searchParams.set("companyId", cid);
  return url.toString();
};

/** For a chat of another company than the open one. */
const headersOf = (companyId?: string | null) => ({ ...getAuthHeaders(), ...(companyId ? { "X-Company-Id": companyId } : {}) });

export const fetchDemoDays = async (params: { status?: string; search?: string } = {}, companyId?: string | null): Promise<DemoDayEvent[]> => {
  const url = new URL(demoDayApi(""));
  if (params.status && params.status !== "ALL") url.searchParams.set("status", params.status);
  if (params.search) url.searchParams.set("search", params.search);

  const res = await fetch(url.toString(), { headers: headersOf(companyId) });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب فعاليات الديمو داي");
  return data.data || [];
};

export const fetchDemoDayDetail = async (id: string): Promise<DemoDayEvent & { attendees: DemoDayAttendee[] }> => {
  const res = await fetch(demoDayApi(id), { headers: getAuthHeaders() });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب تفاصيل الفعالية");
  return data.data;
};

export const saveDemoDay = async (body: Partial<DemoDayEvent>, id?: string): Promise<any> => {
  const url = id ? demoDayApi(id) : demoDayApi("");
  const method = id ? "PUT" : "POST";
  const res = await fetch(url, {
    method,
    headers: getAuthHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل حفظ الفعالية");
  return data.data;
};

export const deleteDemoDay = async (id: string): Promise<void> => {
  const res = await fetch(demoDayApi(id), {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل حذف الفعالية");
};

export const registerAttendee = async (demoDayId: string, attendeeData: any, companyId?: string | null): Promise<any> => {
  const res = await fetch(demoDayApi(`${demoDayId}/attendees`), {
    method: "POST",
    headers: headersOf(companyId),
    body: JSON.stringify(attendeeData),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) throw new Error(data?.error || "فشل تسجيل الحاضر");
  return { ...data.data, alreadyRegistered: Boolean(data.alreadyRegistered) };
};

export const markDemoDayAttendance = async (
  demoDayId: string,
  marks: AttendanceMarkItem[]
): Promise<MarkDemoDayAttendanceResult> => {
  const res = await fetch(demoDayApi(`${demoDayId}/attendance`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ marks }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) throw new Error(data?.error || "فشل حفظ الحضور");
  return data.data;
};

export const updateAttendeeStatus = async (
  attendeeId: string,
  update: { attendanceStatus?: string; conversionStatus?: string; notes?: string }
): Promise<void> => {
  const res = await fetch(demoDayApi(`attendees/${attendeeId}/status`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(update),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحديث حالة الحاضر");
};

export const updateAttendeeDetails = async (
  attendeeId: string,
  update: Partial<Pick<DemoDayAttendee, "studentName" | "guardianName" | "phone" | "phone2" | "email" | "age" | "grade" | "branchId" | "notes">>
): Promise<void> => {
  const res = await fetch(demoDayApi(`attendees/${attendeeId}`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(update),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحديث بيانات الحاضر");
};

export const convertAttendeeToStudent = async (
  attendeeId: string,
  convertData: { packageId?: string; teacherId?: string; amountPaid?: number }
): Promise<any> => {
  const res = await fetch(demoDayApi(`attendees/${attendeeId}/convert`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(convertData),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحويل العميل المحتمل إلى طالب");
  return data.data;
};

export const moveAttendeeToDemoDay = async (attendeeId: string, demoDayId: string): Promise<any> => {
  const res = await fetch(demoDayApi(`attendees/${attendeeId}/move`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({ demoDayId }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل نقل العميل إلى الفعالية الجديدة");
  return data.data;
};

export const deleteAttendee = async (attendeeId: string): Promise<void> => {
  const res = await fetch(demoDayApi(`attendees/${attendeeId}`), {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل حذف الحاضر");
};

export type DemoDayWhatsappSummaryRow = {
  total: number;
  sent: number;
  read: number;
  failed: number;
  lastAt: string | null;
};

export type DemoDayWhatsappStatus = {
  demoDayId: string;
  attendeesCount: number;
  guardiansCount: number;
  summary: Record<string, DemoDayWhatsappSummaryRow>;
  recent: Array<{
    id: string;
    studentName: string | null;
    eventType: string;
    status: string | null;
    at: string | null;
    failureReason: string | null;
  }>;
  templates: Array<{
    id: string;
    eventType: string;
    channel: string | null;
    name: string | null;
    metaTemplateName: string | null;
    metaTemplateStatus: string | null;
    hasButtons: boolean | null;
  }>;
  schedule: Array<{
    eventType: string;
    enabled: boolean;
    delayValue: number | null;
    delayUnit: string | null;
    activeChannel: string | null;
  }>;
};

export const sendDemoDayTestMessage = async (
  demoDayId: string,
  payload: { phone: string; type?: string }
): Promise<{ sent: boolean; eventType: string; message: string }> => {
  const res = await fetch(demoDayApi(`${demoDayId}/test-message`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل إرسال الرسالة التجريبية");
  return data.data;
};

export const fetchDemoDayWhatsappStatus = async (demoDayId: string): Promise<DemoDayWhatsappStatus> => {
  const res = await fetch(demoDayApi(`${demoDayId}/whatsapp-status`), { headers: getAuthHeaders() });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب حالة رسائل الواتساب");
  return data.data;
};

export const broadcastDemoDayReminder = async (
  demoDayId: string,
  type: "24h" | "2h" = "24h"
): Promise<{ sent: number; skipped?: number; failed?: number; total: number; totalGuardians?: number; message: string }> => {
  const res = await fetch(demoDayApi(`${demoDayId}/broadcast-reminder`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ type }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل إرسال التذكيرات");
  return data;
};

export const broadcastDemoDayLocationLink = async (
  demoDayId: string
): Promise<{ sent: number; failed?: number; total: number; totalGuardians?: number; message: string }> => {
  const res = await fetch(demoDayApi(`${demoDayId}/broadcast-location`), {
    method: "POST",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل إرسال لينك اللوكيشن");
  return data;
};

export const fetchAttributionAnalytics = async (period: string = "all"): Promise<any> => {
  const res = await fetch(demoDayApi(`analytics/attribution?period=${encodeURIComponent(period)}`), {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب تحليلات مصادر الحملات");
  return data.data;
};

export const exportDemoDayAttendeesCsv = async (demoDayId: string): Promise<Blob> => {
  const url = demoDayApi(`${demoDayId}/export`);
  const headers = getAuthHeaders();
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(errorText || "Failed to export attendees");
  }
  return await res.blob();
};

export const exportDemoDayExcel = async (
  options: { demoDayId?: string; status?: string; search?: string } = {}
): Promise<Blob> => {
  const endpoint = options.demoDayId ? `${options.demoDayId}/export` : "export/attendees";
  const url = new URL(demoDayApi(endpoint));
  url.searchParams.set("format", "xlsx");
  if (!options.demoDayId) {
    if (options.status && options.status !== "ALL") url.searchParams.set("status", options.status);
    if (options.search) url.searchParams.set("search", options.search);
  }
  const res = await fetch(url.toString(), { headers: getAuthHeaders() });
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(errorText || "فشل تصدير ملف الإكسل");
  }
  return await res.blob();
};

export const fetchEducationLookup = async (): Promise<{ subjects: any[]; teachers: any[]; packages: any[]; groups: any[]; branches: any[] }> => {
  const cid = getCompanyId();
  const q = cid ? `?companyId=${cid}` : "";
  const [subRes, teachRes, pkgRes, grpRes, brRes] = await Promise.all([
    fetch(buildApiUrl(`education/subjects${q}`), { headers: getAuthHeaders() }).catch(() => ({ json: async () => ({ data: [] }) })),
    fetch(buildApiUrl(`education/teachers${q}`), { headers: getAuthHeaders() }).catch(() => ({ json: async () => ({ data: [] }) })),
    fetch(buildApiUrl(`education/packages${q}`), { headers: getAuthHeaders() }).catch(() => ({ json: async () => ({ data: [] }) })),
    fetch(buildApiUrl(`education/groups${q}`), { headers: getAuthHeaders() }).catch(() => ({ json: async () => ({ data: [] }) })),
    fetch(buildApiUrl(`education/branches${q}`), { headers: getAuthHeaders() }).catch(() => ({ json: async () => ({ data: [] }) })),
  ]);
  const subData = await subRes.json();
  const teachData = await teachRes.json();
  const pkgData = await pkgRes.json();
  const grpData = await grpRes.json();
  const brData = await brRes.json();
  return {
    subjects: subData.data || [],
    teachers: teachData.data || [],
    packages: pkgData.data || [],
    groups: grpData.data || [],
    branches: brData.data || [],
  };
};

export const fetchUnifiedRegistrations = async (params: {
  kind?: string;
  followUpStatus?: string;
  program?: string;
  search?: string;
} = {}): Promise<UnifiedRegistrationsResponse> => {
  const url = new URL(demoDayApi("registrations"));
  if (params.kind && params.kind !== "ALL") url.searchParams.set("kind", params.kind);
  if (params.followUpStatus && params.followUpStatus !== "ALL") {
    url.searchParams.set("followUpStatus", params.followUpStatus);
  }
  if (params.program && params.program !== "ALL") url.searchParams.set("program", params.program);
  if (params.search && params.search.trim()) url.searchParams.set("search", params.search.trim());

  const res = await fetch(url.toString(), { headers: getAuthHeaders() });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب الحجوزات");
  return data.data;
};

export const createDemoDayRequest = async (payload: {
  studentName: string;
  phone: string;
  guardianName?: string;
  age?: number | null;
  grade?: string;
  locationPreference?: "ONLINE" | "OFFLINE" | "ANY";
  branchId?: string;
  preferredBranch?: string;
  notes?: string;
  sourceChannel?: string;
  conversationId?: string;
}, companyId?: string | null): Promise<any> => {
  const res = await fetch(demoDayApi("requests"), {
    method: "POST",
    headers: headersOf(companyId),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) throw new Error(data?.error || "فشل تسجيل طلب الديمو داي");
  return data;
};

export const updateRegistrationFollowUp = async (
  kind: RegistrationKind,
  id: string,
  followUpStatus: RegistrationFollowUpStatus,
  notes?: string
): Promise<void> => {
  const res = await fetch(demoDayApi(`registrations/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/status`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(notes !== undefined ? { followUpStatus, notes } : { followUpStatus }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحديث حالة المتابعة");
};

export const assignDemoDayRequests = async (
  demoDayId: string,
  requestIds: string[]
): Promise<{
  demoDayId: string;
  demoDayTitle?: string;
  assignedCount: number;
  skippedCount: number;
  message?: string;
}> => {
  const res = await fetch(demoDayApi("requests/assign"), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ demoDayId, requestIds }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحويل الطلبات لفعالية الديمو داي");
  return { ...(data.data || {}), message: data.message };
};

export const deleteDemoDayRequest = async (requestId: string): Promise<void> => {
  const res = await fetch(demoDayApi(`requests/${encodeURIComponent(requestId)}`), {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل حذف الطلب");
};

export const fetchDemoLeadDistributionSettings = async (): Promise<DemoLeadDistributionResponse> => {
  const res = await fetch(demoDayApi("lead-distribution/settings"), {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل جلب إعدادات توزيع اللحجوزات");
  return data.data;
};

export const updateDemoLeadDistributionSettings = async (
  patch: Partial<DemoLeadDistributionSettings>
): Promise<DemoLeadDistributionSettings> => {
  const res = await fetch(demoDayApi("lead-distribution/settings"), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل حفظ إعدادات توزيع اللحجوزات");
  return data.data;
};

export const runDemoLeadDistribution = async (): Promise<{
  distributedCount: number;
  skippedCount: number;
  message?: string;
}> => {
  const res = await fetch(demoDayApi("lead-distribution/run"), {
    method: "POST",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تشغيل توزيع اللحجوزات");
  return { ...(data.data || {}), message: data.message };
};

export const assignRegistrationAssignee = async (
  kind: RegistrationKind,
  id: string,
  assignedToId: string | null
): Promise<{ assignedToId: string | null; assignedToName: string | null }> => {
  const res = await fetch(demoDayApi(`registrations/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/assignee`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({ assignedToId }),
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error || "فشل تحديث مسؤول المتابعة");
  return data.data;
};
