import type { Period } from "./api";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

export const getEventLabels = (isEn: boolean): Record<string, string> => ({
  education_enrollment_created: isEn ? "New enrollment" : "تسجيل جديد",
  education_session_scheduled: isEn ? "Scheduled session" : "حصة مجدولة",
  education_session_confirmed: isEn ? "Confirmed session" : "حصة مؤكدة",
  education_session_cancelled: isEn ? "Cancelled session" : "حصة ملغية",
  education_session_reminder: isEn ? "Session reminder" : "تذكير بحصة",
  education_enrollment_low_hours: isEn ? "Low hours balance" : "رصيد منخفض",
  education_enrollment_expiring: isEn ? "Package expiring" : "باقة على وشك الانتهاء",
  education_session_scheduled_teacher: isEn ? "New session (teacher)" : "حصة جديدة (معلم)",
  education_session_cancelled_teacher: isEn ? "Cancelled session (teacher)" : "إلغاء حصة (معلم)",
  education_session_reminder_teacher: isEn ? "Session reminder (teacher)" : "تذكير بحصة (معلم)",
  education_enrollment_created_staff: isEn ? "New enrollment (staff)" : "تسجيل جديد (إدارة)",
  education_demo_day_registered: isEn ? "Demo day registration" : "تأكيد حجز الديمو داي",
  education_demo_day_reminder_24h: isEn ? "Demo day reminder (24h)" : "تذكير الديمو داي (24 ساعة)",
  education_demo_day_reminder_2h: isEn ? "Demo day reminder (2h)" : "تذكير الديمو داي (ساعتان)",
  education_demo_day_attended_feedback: isEn ? "Demo day feedback" : "متابعة وتقييم حضور الديمو",
  education_demo_day_no_show: isEn ? "Demo day no-show follow-up" : "متابعة الغائبين عن الديمو",
});

export const getPeriodLabels = (isEn: boolean): Record<Period, string> => ({
  all: isEn ? "All" : "الكل",
  "30d": isEn ? "30 days" : "30 يوم",
  "7d": isEn ? "7 days" : "7 أيام",
  today: isEn ? "Today" : "اليوم",
});

const EVENT_TONES: Record<string, Tone> = {
  education_enrollment_created: "info",
  education_session_scheduled: "warning",
  education_session_confirmed: "success",
  education_session_cancelled: "danger",
  education_session_reminder: "info",
  education_enrollment_low_hours: "warning",
  education_enrollment_expiring: "danger",
  education_session_scheduled_teacher: "info",
  education_session_cancelled_teacher: "danger",
  education_session_reminder_teacher: "info",
  education_enrollment_created_staff: "success",
  education_demo_day_registered: "info",
  education_demo_day_reminder_24h: "info",
  education_demo_day_reminder_2h: "warning",
  education_demo_day_attended_feedback: "success",
  education_demo_day_no_show: "danger",
};

export const eventTone = (eventType: string): Tone => EVENT_TONES[eventType] || "neutral";

export const TONE_DOT: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-petrol",
  neutral: "bg-muted-foreground/50",
};

export const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

export const asPercentValue = (value: unknown): number => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export const asPercentLabel = (value: unknown): string => `${asPercentValue(value).toFixed(1)}%`;

export const formatDateTime = (iso: string | undefined, isEn: boolean): string => {
  if (!iso) return "…";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "…";
  return date.toLocaleString(isEn ? "en-GB" : "ar-EG", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};
