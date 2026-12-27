import type { EducationSession } from "../education-management/types";

export const getMonths = (isEn: boolean) => isEn ? [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
] : [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
];

export const getDays = (isEn: boolean) => isEn
  ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  : ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const getStatusConfig = (isEn: boolean): Record<string, { label: string; badge: string; dot: string }> => ({
  SCHEDULED: {
    label: isEn ? "Scheduled" : "مجدولة",
    badge: "bg-primary/10 text-primary dark:text-primary border-primary/20",
    dot: "bg-primary",
  },
  CONFIRMED: {
    label: isEn ? "Confirmed" : "مؤكدة",
    badge: "bg-success/10 text-success dark:text-success border-success/20",
    dot: "bg-success",
  },
  COMPLETED: {
    label: isEn ? "Completed" : "مكتملة",
    badge: "bg-primary/10 text-primary dark:text-primary border-primary/20",
    dot: "bg-primary",
  },
  CANCELLED: {
    label: isEn ? "Cancelled" : "ملغية",
    badge: "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20",
    dot: "bg-destructive",
  },
});

export type ViewMode = "month" | "week" | "agenda";

// Helper to convert any Date or ISO string to local YYYY-MM-DD
export const toLocalDateStr = (d: Date | string): string => {
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Helper to format local time HH:mm
export const toLocalTimeStr = (d: Date | string): string => {
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "--:--";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
export type StatusConfigMap = ReturnType<typeof getStatusConfig>;

export interface DayOverviewDate {
  dateStr: string;
  dayName: string;
  dayNumber: number;
}

export interface WeekDay {
  date: Date;
  dateStr: string;
  dayName: string | undefined;
  dayNumber: number;
  isToday: boolean;
  sessions: EducationSession[];
}

export interface AgendaGroup {
  dateStr: string;
  dayName: string | undefined;
  dateObj: Date;
  isToday: boolean;
  sessions: EducationSession[];
}
