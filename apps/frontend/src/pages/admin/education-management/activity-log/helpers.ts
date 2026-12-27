import React from "react";
import {
  History,
  Clock,
  User,
  GraduationCap,
  BookOpen,
  Gift,
  Layers,
  DollarSign,
  Bell,
  Calendar,
} from "lucide-react";

export type DatePreset = "ALL" | "TODAY" | "WEEK" | "MONTH";

export type SeverityConfigMap = Record<string, { label: string; color: string }>;

export type EntityConfigMap = Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
>;

// Severity Badge Configuration
export const getSeverityConfig = (isEn: boolean): Record<string, { label: string; color: string }> => ({
  LOW: {
    label: isEn ? "Low" : "عادي",
    color: "bg-primary/10 text-primary border-primary/20",
  },
  MEDIUM: {
    label: isEn ? "Medium" : "متوسط",
    color: "bg-warning/10 text-warning border-warning/20",
  },
  HIGH: {
    label: isEn ? "High" : "هام",
    color: "bg-warning/10 text-warning border-warning/20",
  },
  CRITICAL: {
    label: isEn ? "Critical" : "حرج",
    color: "bg-destructive/10 text-destructive border-destructive/20",
  },
});

// Entity Type Icons & Labels
export const getEntityConfig = (
  isEn: boolean
): Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> => ({
  STUDENT: {
    label: isEn ? "Students" : "الطلاب",
    icon: User,
    color: "text-primary bg-primary/10 border-primary/20",
  },
  TEACHER: {
    label: isEn ? "Teachers" : "المدرسين",
    icon: GraduationCap,
    color: "text-primary bg-primary/10 border-primary/20",
  },
  SESSION: {
    label: isEn ? "Sessions" : "الحصص",
    icon: Clock,
    color: "text-success bg-success/10 border-success/20",
  },
  ENROLLMENT: {
    label: isEn ? "Enrollments" : "التسجيلات",
    icon: Layers,
    color: "text-primary bg-primary/10 border-primary/20",
  },
  PACKAGE: {
    label: isEn ? "Packages" : "الباقات",
    icon: Gift,
    color: "text-warning bg-warning/10 border-warning/20",
  },
  SUBJECT: {
    label: isEn ? "Subjects" : "المواد الدراسية",
    icon: BookOpen,
    color: "text-info bg-info/10 border-info/20",
  },
  PAYMENT: {
    label: isEn ? "Payroll & Dues" : "المرتبات والمستحقات",
    icon: DollarSign,
    color: "text-success bg-success/10 border-success/20",
  },
  NOTIFICATION: {
    label: isEn ? "Notifications" : "الإشعارات",
    icon: Bell,
    color: "text-primary bg-primary/10 border-primary/20",
  },
  PORTAL: {
    label: isEn ? "Portals & Login" : "البوابات وتسجيل الدخول",
    icon: Calendar,
    color: "text-muted-foreground bg-muted border-border",
  },
  EDUCATION: {
    label: isEn ? "Education System" : "النظام التعليمي",
    icon: History,
    color: "text-primary bg-primary/10 border-primary/20",
  },
});

export const getRelativeTime = (date: Date, isEn: boolean) => {
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHr / 24);

  if (isEn) {
    if (diffSec < 60) return "Just now";
    if (diffMin === 1) return "1 min ago";
    if (diffMin < 60) return `${diffMin} mins ago`;
    if (diffHr === 1) return "1 hr ago";
    if (diffHr < 24) return `${diffHr} hrs ago`;
    if (diffDays === 1) return "Yesterday";
    return `${diffDays} days ago`;
  }

  if (diffSec < 60) return "الآن";
  if (diffMin === 1) return "منذ دقيقة";
  if (diffMin === 2) return "منذ دقيقتين";
  if (diffMin < 11) return `منذ ${diffMin} دقائق`;
  if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
  if (diffHr === 1) return "منذ ساعة";
  if (diffHr === 2) return "منذ ساعتين";
  if (diffHr < 11) return `منذ ${diffHr} ساعات`;
  if (diffHr < 24) return `منذ ${diffHr} ساعة`;
  if (diffDays === 1) return "أمس";
  if (diffDays === 2) return "منذ يومين";
  return `منذ ${diffDays} يوم`;
};

export const formatDateTime = (dateStr: string, isEn: boolean) => {
  try {
    const d = new Date(dateStr);
    return {
      date: d.toLocaleDateString(isEn ? "en-US" : "ar-EG", { year: "numeric", month: "short", day: "numeric" }),
      time: d.toLocaleTimeString(isEn ? "en-US" : "ar-EG", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      relative: getRelativeTime(d, isEn),
    };
  } catch {
    return { date: dateStr, time: "", relative: "" };
  }
};
