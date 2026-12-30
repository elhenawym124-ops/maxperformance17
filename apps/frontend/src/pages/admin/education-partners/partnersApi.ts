import { api, fetchJson, getAuthHeaders } from "../education-management/api";
import type {
  AttributionChannel,
  CreatePayoutPayload,
  DiscountCouponOption,
  Partner,
  PartnerAccessLink,
  PartnerDetail,
  PartnerKind,
  PartnerLogin,
  PartnerLoginPayload,
  PartnerPayload,
  PartnerPayout,
  PartnerReport,
  PartnerSettings,
  PartnerWithBalance,
  StudentPickerItem,
} from "./types";

export const listPartners = async (kind?: PartnerKind): Promise<PartnerWithBalance[]> => {
  const path = kind ? `partners?kind=${encodeURIComponent(kind)}` : "partners";
  const data = await fetchJson(api(path));
  return Array.isArray(data) ? (data as PartnerWithBalance[]) : [];
};

export const getPartner = async (id: string): Promise<PartnerDetail> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}`))) as PartnerDetail;

export const createPartner = async (payload: PartnerPayload): Promise<Partner> =>
  (await fetchJson(api("partners"), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  })) as Partner;

export const updatePartner = async (id: string, payload: Partial<PartnerPayload>): Promise<Partner> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  })) as Partner;

export const togglePartner = async (id: string): Promise<Partner> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}/toggle`), {
    method: "PATCH",
    headers: getAuthHeaders(),
  })) as Partner;

export const createPayout = async (id: string, payload: CreatePayoutPayload): Promise<PartnerPayout> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}/payouts`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  })) as PartnerPayout;

export const rejectPartnerPayoutRequest = async (id: string, reason: string): Promise<unknown> =>
  fetchJson(api(`partners/${encodeURIComponent(id)}/payout-request/reject`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ reason }),
  });

export const setStudentPartner = async (
  studentId: string,
  payload: { partnerId: string | null; channel?: AttributionChannel; reason?: string },
): Promise<unknown> =>
  fetchJson(api(`partners/students/${encodeURIComponent(studentId)}`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

export const searchStudents = async (search: string): Promise<StudentPickerItem[]> => {
  const data = await fetchJson(api(`students?search=${encodeURIComponent(search)}&limit=20`));
  if (Array.isArray(data)) return data as StudentPickerItem[];
  if (data && Array.isArray((data as { students?: unknown }).students)) {
    return (data as { students: StudentPickerItem[] }).students;
  }
  return [];
};

export const listCoupons = async (): Promise<DiscountCouponOption[]> => {
  const data = await fetchJson(api("finance/coupons"));
  return Array.isArray(data) ? (data as DiscountCouponOption[]) : [];
};

export const getPartnerAccess = async (id: string, rotate = false): Promise<PartnerAccessLink> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}/access`), {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(rotate ? { rotate: true } : {}),
  })) as PartnerAccessLink;

export const savePartnerLogin = async (id: string, payload: PartnerLoginPayload): Promise<PartnerLogin> =>
  (await fetchJson(api(`partners/${encodeURIComponent(id)}/login`), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  })) as PartnerLogin;

export const getPartnerSettings = async (): Promise<PartnerSettings> =>
  (await fetchJson(api("partners/settings"))) as PartnerSettings;

export const updatePartnerSettings = async (payload: Partial<PartnerSettings>): Promise<PartnerSettings> =>
  (await fetchJson(api("partners/settings"), {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  })) as PartnerSettings;

const rangeQuery = (from: string, to: string) =>
  `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

export const getPartnerReport = async (from: string, to: string): Promise<PartnerReport> =>
  (await fetchJson(api(`partners/report?${rangeQuery(from, to)}`))) as PartnerReport;

export const downloadPartnerReport = async (from: string, to: string): Promise<Blob> => {
  const res = await fetch(api(`partners/report/export?${rangeQuery(from, to)}`), { headers: getAuthHeaders() });
  if (!res.ok) throw new Error("تعذر تصدير التقرير");
  return res.blob();
};
