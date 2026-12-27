import React from "react";
import { Link } from "react-router-dom";
import { Plus, Calendar, DollarSign, Sparkles } from "lucide-react";
import type {
  EducationStudent,
  EducationSession,
  EducationEnrollment,
  EducationTeacher,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface DashboardQuickActionsProps {
  isEn: boolean;
  setActiveDrawer: (target: DrawerTarget | null) => void;
  setStudentModal?: (s: Partial<EducationStudent> | null | undefined) => void;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
  setEnrollmentModal?: (e: Partial<EducationEnrollment> | null | undefined) => void;
  setTeacherModal?: (t: Partial<EducationTeacher> | null | undefined) => void;
}

export const DashboardQuickActions: React.FC<DashboardQuickActionsProps> = ({
  isEn,
  setActiveDrawer,
  setStudentModal,
  setSessionModal,
  setEnrollmentModal,
  setTeacherModal,
}) => {
  return (
    <div className="bg-gradient-to-r from-card via-card to-muted/40 border border-border/80 rounded-xl p-3.5 sm:p-4 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center border border-primary/20 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-foreground">
              {isEn
                ? "Unified Education Command Center"
                : "مركز العمليات السريعة للقطاع التعليمي"}
            </h2>
          </div>
        </div>

        {/* Quick Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveDrawer(null);
              setStudentModal?.({});
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-xs transition-all active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            {isEn ? "New Student" : "تسجيل طالب"}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDrawer(null);
              setSessionModal?.({});
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-xs transition-all active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            {isEn ? "Schedule Session" : "جدولة حصة"}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDrawer(null);
              setEnrollmentModal?.({});
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-xs transition-all active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            {isEn ? "New Enrollment" : "اشتراك باقة"}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDrawer(null);
              setTeacherModal?.({});
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-xs transition-all active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            {isEn ? "Add Instructor" : "إضافة مدرس"}
          </button>

          <div className="h-5 w-[1px] bg-border/80 mx-1 hidden sm:block" />

          <Link
            to="/admin/education/teacher-schedule"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border border-border/80 bg-background hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-primary" />
            {isEn ? "Instructor Schedule" : "جدول المدرسين"}
          </Link>

          <Link
            to="/admin/education/teacher-payments"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border border-border/80 bg-background hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <DollarSign className="w-3.5 h-3.5 text-success" />
            {isEn ? "Instructor Payments" : "مرتبات المدرسين"}
          </Link>
        </div>
      </div>
    </div>
  );
};
