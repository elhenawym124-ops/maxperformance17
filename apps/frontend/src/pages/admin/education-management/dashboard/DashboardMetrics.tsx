import React from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Gift,
  Users,
  GraduationCap,
  Layers,
  Clock,
  Calendar,
  CheckCircle2,
  DollarSign,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import type { TabId } from "../types";

export interface DashboardMetricsProps {
  stats: {
    totalSubjects: number;
    totalPackages: number;
    totalStudents: number;
    totalTeachers: number;
    activeEnrollments: number;
    sessionsToday: number;
    totalSessions: number;
    scheduledSessions: number;
  };
  enableSubjects: boolean;
  isEn: boolean;
  setActiveTab: (tab: TabId) => void;
  finance: {
    month: number;
    outstanding: number;
    overdue: number;
    pendingTopups: number;
  } | null;
}

export const DashboardMetrics: React.FC<DashboardMetricsProps> = ({
  stats,
  enableSubjects,
  isEn,
  setActiveTab,
  finance,
}) => {
  return (
    <>
      {/* 2. Top Metric Cards */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 ${enableSubjects ? "lg:grid-cols-4 xl:grid-cols-4" : "lg:grid-cols-3 xl:grid-cols-4"} gap-2.5 sm:gap-3`}>
        {[
          ...(enableSubjects
            ? [
                {
                  label: isEn ? "Subjects" : "المواد الدراسية",
                  value: stats.totalSubjects,
                  icon: BookOpen,
                  color: "text-primary dark:text-primary bg-primary/10 border-primary/20",
                  tab: "subjects" as TabId,
                },
              ]
            : []),
          {
            label: isEn ? "Packages" : "الباقات المتاحة",
            value: stats.totalPackages,
            icon: Gift,
            color: "text-primary dark:text-primary bg-primary/10 border-primary/20",
            tab: "packages" as TabId,
          },
          {
            label: isEn ? "Students" : "الطلاب المسجلين",
            value: stats.totalStudents,
            icon: Users,
            color: "text-success dark:text-success bg-success/10 border-success/20",
            tab: "students" as TabId,
          },
          {
            label: isEn ? "Instructors" : "المدرسين",
            value: stats.totalTeachers,
            icon: GraduationCap,
            color: "text-warning dark:text-warning bg-warning/10 border-warning/20",
            tab: "teachers" as TabId,
          },
          {
            label: isEn ? "Active Enrollments" : "تسجيلات سارية",
            value: stats.activeEnrollments,
            icon: Layers,
            color: "text-primary bg-primary/10 border-primary/20",
            tab: "enrollments" as TabId,
          },
          {
            label: isEn ? "Today's Sessions" : "حصص اليوم",
            value: stats.sessionsToday,
            icon: Clock,
            color: "text-info dark:text-info bg-info/10 border-info/20",
            tab: "sessions" as TabId,
          },
          {
            label: isEn ? "Scheduled" : "حصص مجدولة",
            value: stats.scheduledSessions,
            icon: Calendar,
            color: "text-warning dark:text-warning bg-warning/10 border-warning/20",
            tab: "sessions" as TabId,
          },
          {
            label: isEn ? "Confirmed Sessions" : "حصص مؤكدة",
            value: stats.totalSessions,
            icon: CheckCircle2,
            color: "text-success dark:text-success bg-success/10 border-success/20",
            tab: "sessions" as TabId,
          },
        ].map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setActiveTab(c.tab)}
            className={`bg-card border border-border/80 hover:border-primary/50 transition-colors rounded-xl p-3 sm:p-3.5 flex items-center justify-between gap-2 shadow-xs min-w-0 ${isEn ? "text-left" : "text-right"} cursor-pointer`}
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground truncate">
                {c.value}
              </p>
              <p
                className="text-[11px] sm:text-xs text-muted-foreground truncate"
                title={c.label}
              >
                {c.label}
              </p>
            </div>
            <div className={`p-2 rounded-lg border shrink-0 ${c.color}`}>
              <c.icon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
          </button>
        ))}
      </div>

      {finance ? (
        <div className="rounded-xl border border-border/80 bg-card p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-success" />
              <h3 className="text-xs font-semibold text-foreground">
                {isEn ? "Finance & Collections" : "المالية والتحصيل"}
              </h3>
            </div>
            <Link
              to="/admin/education/payments"
              className="text-[11px] font-semibold text-primary hover:underline"
            >
              {isEn ? "Open payments" : "فتح صفحة المدفوعات"}
            </Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              {
                label: isEn ? "Collected this month" : "محصّل هذا الشهر",
                value: finance.month,
                icon: DollarSign,
                tone: "text-success",
              },
              {
                label: isEn ? "Outstanding" : "مستحق غير محصل",
                value: finance.outstanding,
                icon: Layers,
                tone: "text-warning",
              },
              {
                label: isEn ? "Overdue installments" : "أقساط متأخرة",
                value: finance.overdue,
                icon: AlertTriangle,
                tone: finance.overdue > 0 ? "text-destructive" : "text-muted-foreground",
              },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-border/70 bg-background p-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-muted-foreground">{item.label}</span>
                  <item.icon className={`w-3.5 h-3.5 ${item.tone}`} />
                </div>
                <p className={`text-sm font-bold font-mono tabular-nums mt-1 ${item.tone}`}>
                  {item.value.toLocaleString("en-EG")} {isEn ? "EGP" : "ج.م"}
                </p>
              </div>
            ))}
            <Link
              to="/admin/education/payments"
              className="rounded-lg border border-border/70 bg-background p-2.5 hover:bg-muted transition-colors"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-muted-foreground">
                  {isEn ? "Pending top-ups" : "طلبات شحن معلقة"}
                </span>
                <Wallet className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="text-sm font-bold font-mono tabular-nums mt-1 text-primary">
                {finance.pendingTopups}
              </p>
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
};
