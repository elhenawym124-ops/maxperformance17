import type { CallCycleConfig, QueueBucket, QueueItem } from "./types";
import { formatAgo, formatCairoDateTime } from "./time";

export const leadKey = (item: Pick<QueueItem, "kind" | "id">): string => `${item.kind}:${item.id}`;

export function noAnswerWaitMinutes(
  item: Pick<QueueItem, "nextAllowedNoAnswerAt">,
  now: number
): number {
  if (!item.nextAllowedNoAnswerAt) return 0;
  const allowedAt = new Date(item.nextAllowedNoAnswerAt).getTime();
  if (!Number.isFinite(allowedAt) || allowedAt <= now) return 0;
  return Math.max(1, Math.ceil((allowedAt - now) / 60000));
}

export function isConfirmedItem(item: Pick<QueueItem, "status" | "confirmedAt">): boolean {
  if (item.confirmedAt) return true;
  const status = String(item.status || "").toUpperCase();
  return status === "PHONE_CONFIRMED" || status === "CONFIRMED";
}

export function callResultLabel(result: string | null | undefined, isEn: boolean): string {
  const key = String(result || "").toLowerCase();
  if (!key) return "—";
  const labels: Record<string, [string, string]> = {
    unreached: ["لم يرد", "No answer"],
    busy: ["مشغول", "Busy"],
    reached: ["تم الرد", "Reached"],
    callback: ["معاودة اتصال", "Callback"],
    wrong_number: ["رقم غلط", "Wrong number"],
  };
  const entry = labels[key];
  if (!entry) return result || "—";
  return isEn ? entry[1] : entry[0];
}

export function sourceLabel(source: string | null | undefined, isEn: boolean): string {
  const key = String(source || "").toUpperCase();
  if (!key) return "—";
  const labels: Record<string, [string, string]> = {
    WHATSAPP: ["واتساب", "WhatsApp"],
    FACEBOOK: ["فيسبوك", "Facebook"],
    INSTAGRAM: ["إنستجرام", "Instagram"],
    MESSENGER: ["ماسنجر", "Messenger"],
    WEBSITE: ["الموقع", "Website"],
    PHONE: ["هاتف", "Phone"],
    WALK_IN: ["زيارة", "Walk-in"],
    REFERRAL: ["ترشيح", "Referral"],
    OTHER: ["أخرى", "Other"],
  };
  const entry = labels[key];
  return entry ? (isEn ? entry[1] : entry[0]) : String(source);
}

export function bucketLabel(bucket: QueueBucket, isEn: boolean): string {
  const labels: Record<QueueBucket, [string, string]> = {
    ALL: ["الكل", "All"],
    UNASSIGNED: ["غير موزّع", "Unassigned"],
    NEW: ["جديد", "New"],
    CALLBACK_DUE: ["معاودة الآن", "Call back now"],
    SLA_BREACHED: ["متأخر", "Late"],
    NO_ANSWER: ["لم يرد", "No answer"],
    CONFIRMED: ["مؤكد", "Confirmed"],
  };
  const entry = labels[bucket];
  return isEn ? entry[1] : entry[0];
}

export function cancelReasonOptions(isEn: boolean): Array<{ key: string; label: string }> {
  return isEn
    ? [
        { key: "not_interested", label: "Not interested" },
        { key: "price", label: "Price" },
        { key: "time", label: "Time doesn't suit" },
        { key: "wrong_number", label: "Wrong number" },
        { key: "other_place", label: "Registered elsewhere" },
        { key: "other", label: "Other reason" },
      ]
    : [
        { key: "not_interested", label: "مش مهتم" },
        { key: "price", label: "السعر" },
        { key: "time", label: "الموعد مش مناسب" },
        { key: "wrong_number", label: "الرقم غلط" },
        { key: "other_place", label: "سجّل في مكان تاني" },
        { key: "other", label: "سبب تاني" },
      ];
}

/** Unanswered calls count against the limit; any other result only shows how often we called. */
export function formatAttempts(
  item: Pick<QueueItem, "callAttempts" | "noAnswerCount" | "lastCallResult">,
  callCycle: CallCycleConfig,
  isEn: boolean
): string {
  if (!item.callAttempts) return "";
  const max = Number(callCycle.maxCallsNoAnswer || 0);
  const unanswered = item.lastCallResult === "unreached" || item.lastCallResult === "busy";
  if (unanswered && max > 0) return `${item.noAnswerCount}/${max}`;
  return isEn ? `${item.callAttempts} calls` : `${item.callAttempts} محاولة`;
}

export interface LeadState {
  label: string;
  detail: string;
  tone: "new" | "danger" | "success" | "plain";
}

/** What the caller needs first: where the lead stands, and since when. */
export function leadState(item: QueueItem, callCycle: CallCycleConfig, now: number, isEn: boolean): LeadState {
  const lastCall = item.lastCallResult
    ? [callResultLabel(item.lastCallResult, isEn), formatAttempts(item, callCycle, isEn)].filter(Boolean).join(" ")
    : "";
  // First, also for a confirmed lead: somebody is waiting for this call.
  if (item.nextCallbackAt) {
    const due = isCallbackDue(item.nextCallbackAt, now);
    const when = due ? formatAgo(item.nextCallbackAt, now, isEn) : formatCairoDateTime(item.nextCallbackAt, isEn);
    return {
      label: due ? (isEn ? "Callback due" : "موعد المعاودة") : isEn ? "Callback planned" : "معاودة مجدولة",
      detail: [when, item.lastCallResult === "callback" ? "" : lastCall].filter(Boolean).join(" · "),
      tone: due ? "danger" : "plain",
    };
  }
  if (isConfirmedItem(item)) {
    return {
      label: isEn ? "Confirmed" : "مؤكد",
      detail: item.confirmedAt ? formatAgo(item.confirmedAt, now, isEn) : "",
      tone: "success",
    };
  }
  if (item.slaBreached) {
    return {
      label: isEn ? "Late" : "متأخر",
      detail: formatAgo(item.leadAssignedAt || item.createdAt, now, isEn),
      tone: "danger",
    };
  }
  if (lastCall) {
    return {
      label: lastCall,
      detail: formatAgo(item.lastCallAttemptAt, now, isEn),
      tone: item.maxNoAnswerReached ? "danger" : "plain",
    };
  }
  if (item.firstContactAt) {
    return {
      label: isEn ? "Contacted" : "تم التواصل",
      detail: formatAgo(item.lastCallAttemptAt || item.firstContactAt, now, isEn),
      tone: "plain",
    };
  }
  // Since the family left its number, not since the lead reached an employee.
  return { label: isEn ? "New" : "جديد", detail: formatAgo(item.createdAt, now, isEn), tone: "new" };
}

/** Written by the server when a number arrives before the child's name. */
const PENDING_CHILD_NAME = "بانتظار اسم الطفل";

/** The name to read out: the parent's while the child's is not known yet. */
export function leadNames(item: Pick<QueueItem, "studentName" | "guardianName">, isEn: boolean) {
  if (item.studentName !== PENDING_CHILD_NAME || !item.guardianName) {
    return { title: item.studentName, subtitle: item.guardianName || "" };
  }
  return { title: item.guardianName, subtitle: isEn ? "Child name pending" : PENDING_CHILD_NAME };
}

const ageFormatter = {
  ar: new Intl.NumberFormat("ar-EG-u-nu-latn", { style: "unit", unit: "year", unitDisplay: "long" }),
  en: new Intl.NumberFormat("en", { style: "unit", unit: "year", unitDisplay: "long" }),
};

export const formatAge = (age: number, isEn: boolean): string =>
  (isEn ? ageFormatter.en : ageFormatter.ar).format(age);

export function locationLabel(item: Pick<QueueItem, "branchName" | "locationType">, isEn: boolean): string {
  if (item.branchName) return item.branchName;
  if (item.locationType === "ONLINE") return isEn ? "Online" : "أونلاين";
  if (item.locationType === "OFFLINE") return isEn ? "Offline" : "أوفلاين";
  return isEn ? "No branch" : "بدون فرع";
}

/** Numbers are stored with and without the country code; staff dial the local form. */
export function localPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return /^201\d{9}$/.test(digits) ? `0${digits.slice(2)}` : phone;
}

/** Matches every stored form of the number in the queue search. */
export const phoneSearchKey = (phone: string): string => phone.replace(/\D/g, "").slice(-10);

const URGENT_TAG = /^\s*\[عاجل\]\s*/;

export function splitNote(notes: string): { urgent: boolean; text: string } {
  return { urgent: URGENT_TAG.test(notes), text: notes.replace(URGENT_TAG, "").trim() };
}

export function normalizeWhatsAppPhone(phone: string | null | undefined): string {
  let digits = String(phone || "").replace(/[^\d]/g, "");
  if (digits.startsWith("0020")) digits = digits.slice(2);
  else if (digits.startsWith("01")) digits = `20${digits.slice(1)}`;
  return digits;
}

export function telHref(phone: string | null | undefined): string {
  return `tel:${String(phone || "").replace(/[^\d+]/g, "")}`;
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

export function isCallbackDue(iso: string | null | undefined, now: number): boolean {
  if (!iso) return false;
  const at = new Date(iso).getTime();
  return Number.isFinite(at) && at <= now;
}
