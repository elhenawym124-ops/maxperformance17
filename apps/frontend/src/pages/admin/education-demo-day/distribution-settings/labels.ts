import type { DistributionStrategy, FallbackMode } from "./types";

export const STRATEGY_OPTIONS: Array<{ value: DistributionStrategy; ar: string; en: string }> = [
  { value: "ROUND_ROBIN", ar: "بالتساوي", en: "Round robin" },
  { value: "LEAST_LOAD", ar: "للي عنده حجوزات أقل", en: "Least load" },
  { value: "WEIGHTED", ar: "بنسبة لكل موظف", en: "Weighted" },
  { value: "QUOTA_BATCH", ar: "بحصة يومية لكل موظف", en: "Daily quota" },
  { value: "RULE_BASED", ar: "بقواعد (فرع، مصدر، سن)", en: "Rule based" },
  { value: "BRANCH_ROUND_ROBIN", ar: "حسب الفرع", en: "By branch" },
];

export const FALLBACK_OPTIONS: Array<{ value: FallbackMode; ar: string; en: string }> = [
  { value: "UNASSIGNED_ALERT", ar: "يفضل غير موزّع وينبّه المشرفين", en: "Keep unassigned, alert supervisors" },
  { value: "GENERAL_POOL", ar: "يروح لأي حد متاح في الفريق", en: "General pool" },
  { value: "SUPERVISOR", ar: "يروح لمشرف", en: "Supervisors" },
];

export const CHANNEL_OPTIONS: Array<{ value: string; ar: string; en: string }> = [
  { value: "WHATSAPP", ar: "واتساب", en: "WhatsApp" },
  { value: "FACEBOOK", ar: "فيسبوك", en: "Facebook" },
  { value: "INSTAGRAM", ar: "إنستجرام", en: "Instagram" },
  { value: "MESSENGER", ar: "ماسنجر", en: "Messenger" },
  { value: "WEBSITE", ar: "الموقع", en: "Website" },
  { value: "PHONE", ar: "هاتف", en: "Phone" },
  { value: "WALK_IN", ar: "زيارة", en: "Walk-in" },
  { value: "REFERRAL", ar: "ترشيح", en: "Referral" },
  { value: "OTHER", ar: "أخرى", en: "Other" },
];

export const DAY_OPTIONS: Array<{ value: string; ar: string; en: string }> = [
  { value: "SAT", ar: "السبت", en: "Saturday" },
  { value: "SUN", ar: "الأحد", en: "Sunday" },
  { value: "MON", ar: "الاثنين", en: "Monday" },
  { value: "TUE", ar: "الثلاثاء", en: "Tuesday" },
  { value: "WED", ar: "الأربعاء", en: "Wednesday" },
  { value: "THU", ar: "الخميس", en: "Thursday" },
  { value: "FRI", ar: "الجمعة", en: "Friday" },
];

export const LOCATION_OPTIONS: Array<{ value: string; ar: string; en: string }> = [
  { value: "ONLINE", ar: "أونلاين", en: "Online" },
  { value: "OFFLINE", ar: "أوفلاين", en: "Offline" },
];

const ROLE_LABELS: Record<string, { ar: string; en: string }> = {
  OWNER: { ar: "المالك", en: "Owner" },
  SUPER_ADMIN: { ar: "مدير عام", en: "Super admin" },
  COMPANY_ADMIN: { ar: "مدير الشركة", en: "Company admin" },
  ADMIN: { ar: "مدير", en: "Admin" },
  MANAGER: { ar: "مدير", en: "Manager" },
  TEAM_LEADER: { ar: "قائد فريق", en: "Team leader" },
  MODERATOR: { ar: "مشرف", en: "Moderator" },
  AGENT: { ar: "موظف", en: "Agent" },
  EMPLOYEE: { ar: "موظف", en: "Employee" },
};

export function strategyLabel(value: string | null | undefined, isEn: boolean): string {
  if (!value) return "—";
  const found = STRATEGY_OPTIONS.find((option) => option.value === value);
  if (found) return isEn ? found.en : found.ar;
  return value;
}

export function fallbackLabel(value: string | null | undefined, isEn: boolean): string {
  if (!value) return "—";
  const found = FALLBACK_OPTIONS.find((option) => option.value === value);
  if (found) return isEn ? found.en : found.ar;
  return value;
}

export function ruleNameLabel(value: string | null | undefined, isEn: boolean): string {
  if (!value) return "—";
  if (value === "STICKY_OWNER") return isEn ? "Sticky owner" : "نفس الموظف السابق";
  if (value === "FALLBACK_GENERAL_POOL") return isEn ? "General pool fallback" : "أي حد متاح في الفريق";
  if (value === "FALLBACK_SUPERVISOR") return isEn ? "Supervisor fallback" : "مشرف";
  return value;
}

export function roleLabel(role: string | null | undefined, isEn: boolean): string {
  const key = String(role || "").toUpperCase();
  if (!key) return "—";
  const found = ROLE_LABELS[key];
  if (found) return isEn ? found.en : found.ar;
  return role || "—";
}

export function channelLabel(value: string | null | undefined, isEn: boolean): string {
  const key = String(value || "").toUpperCase();
  const found = CHANNEL_OPTIONS.find((option) => option.value === key);
  if (found) return isEn ? found.en : found.ar;
  return value || "—";
}

/** Every reason code returned by eligibility.js, plus the simulator's own codes. */
export const ELIGIBILITY_REASON_CODES = [
  "excluded",
  "role_excluded",
  "role_not_allowed",
  "not_in_pool",
  "max_open_leads",
  "daily_cap",
  "offline",
  "outside_working_hours",
  "off_shift",
] as const;

const SIMULATION_REASONS: Record<string, { ar: string; en: string }> = {
  excluded: { ar: "مستثنى", en: "Excluded" },
  role_excluded: { ar: "وظيفته ما بتستلمش حجوزات", en: "Role excluded" },
  role_not_allowed: { ar: "وظيفته مش من المختارين", en: "Role not allowed" },
  not_in_pool: { ar: "مش في الفريق المختار", en: "Not in distribution pool" },
  max_open_leads: { ar: "وصل للحد الأقصى للّيدز المفتوحة", en: "Max open leads reached" },
  daily_cap: { ar: "وصل لحد اليوم", en: "Daily quota reached" },
  offline: { ar: "غير متصل", en: "Offline" },
  outside_working_hours: { ar: "خارج ساعات العمل", en: "Outside working hours" },
  off_shift: { ar: "مش في الشيفت", en: "Off shift" },
  eligible: { ar: "متاح", en: "Eligible" },
  selected: { ar: "تم اختياره", en: "Selected" },
  assigned: { ar: "تم التعيين", en: "Assigned" },
  no_matching_rule: { ar: "لا توجد قاعدة مطابقة", en: "No matching rule" },
  no_candidates: { ar: "لا يوجد موظف مناسب", en: "No eligible employee" },
  fallback_general_pool: { ar: "أي حد متاح في الفريق", en: "Fallback: general pool" },
  fallback_supervisor: { ar: "مشرف", en: "Fallback: supervisor" },
  sticky_owner: { ar: "نفس الموظف السابق", en: "Sticky owner" },
};

export function simulationReasonText(code: string | null | undefined, isEn: boolean): string {
  if (!code) return "—";
  const found = SIMULATION_REASONS[code];
  if (!found) return code;
  return isEn ? found.en : found.ar;
}

export function simulationRowReason(
  row: {
    selected?: boolean;
    eligible?: boolean;
    excludedReason?: string | null;
    reason?: string | null;
  },
  isEn: boolean
): string {
  if (row.selected) return simulationReasonText("selected", isEn);
  const code = row.excludedReason || row.reason;
  if (code) return simulationReasonText(code, isEn);
  if (row.eligible) return simulationReasonText("eligible", isEn);
  return "—";
}
