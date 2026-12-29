import type {
  AttributionChannel,
  CommissionEntry,
  ContractStatus,
  Partner,
  PartnerKind,
  PayoutMethod,
  SchoolType,
} from "./types";

export const money = (value: number): string =>
  (Math.round((Number(value) || 0) * 100) / 100).toLocaleString("en-EG", {
    maximumFractionDigits: 2,
  });

export const currencyUnit = (isEn: boolean): string => (isEn ? "EGP" : "ج.م");

export const formatDate = (value?: string | null): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const toDateInput = (value?: string | null): string => {
  const formatted = formatDate(value);
  return formatted === "—" ? "" : formatted;
};

export const kindLabel = (kind: PartnerKind, isEn: boolean): string =>
  kind === "SCHOOL" ? (isEn ? "School" : "مدرسة") : isEn ? "Marketer" : "مسوق";

export const schoolTypeLabel = (type: SchoolType | null | undefined, isEn: boolean): string => {
  if (type === "GOVERNMENT") return isEn ? "Government" : "حكومي";
  if (type === "PRIVATE") return isEn ? "Private" : "خاص";
  if (type === "INTERNATIONAL") return isEn ? "International" : "دولي";
  return "";
};

export const contractStatusLabel = (status: ContractStatus, isEn: boolean): string => {
  if (status === "DRAFT") return isEn ? "Draft" : "مسودة";
  if (status === "ENDED") return isEn ? "Ended" : "منتهي";
  return isEn ? "Active" : "ساري";
};

export const isContractEnded = (partner: Pick<Partner, "contractStatus" | "contractEnd">): boolean => {
  if (partner.contractStatus === "ENDED") return true;
  if (!partner.contractEnd) return false;
  const end = new Date(partner.contractEnd);
  return !Number.isNaN(end.getTime()) && end.getTime() < Date.now();
};

export const channelLabel = (channel: AttributionChannel | null | undefined, isEn: boolean): string => {
  if (channel === "LINK") return isEn ? "Link" : "رابط";
  if (channel === "COUPON") return isEn ? "Coupon" : "كود خصم";
  if (channel === "DEMO") return isEn ? "Demo Day" : "ديمو داي";
  return isEn ? "Manual" : "يدوي";
};

export const methodLabel = (method: PayoutMethod, isEn: boolean): string => {
  if (method === "TRANSFER") return isEn ? "Transfer" : "تحويل";
  if (method === "INSTAPAY") return isEn ? "InstaPay" : "إنستاباي";
  if (method === "WALLET") return isEn ? "Wallet" : "محفظة";
  if (method === "OTHER") return isEn ? "Other" : "أخرى";
  return isEn ? "Cash" : "نقدي";
};

export const isCommissionPending = (entry: Pick<CommissionEntry, "status" | "availableAt">): boolean => {
  if (entry.status !== "OPEN" || !entry.availableAt) return false;
  const ts = new Date(entry.availableAt).getTime();
  return !Number.isNaN(ts) && ts > Date.now();
};

export const partnerPortalUrl = (
  token: string,
  origin = typeof window !== "undefined" ? window.location.origin : "",
): string => `${origin}/education/partner/${encodeURIComponent(token)}`;

export const partnerBookingUrl = (
  demoDayId: string,
  partnerCode: string,
  partnerName: string,
  origin = typeof window !== "undefined" ? window.location.origin : "",
): string =>
  `${origin}/education/demo/${encodeURIComponent(demoDayId)}?ref=${encodeURIComponent(partnerCode)}&utm_source=partner&utm_campaign=${encodeURIComponent(partnerName)}`;

export const whatsappShareUrl = (text: string, phone?: string | null): string => {
  const digits = (phone ?? "").replace(/\D/g, "");
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
};
