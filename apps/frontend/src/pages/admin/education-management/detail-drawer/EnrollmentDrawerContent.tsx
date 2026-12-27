import React from "react";
import { Plus } from "lucide-react";
import type {
  EducationSession,
  EducationEnrollment,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface EnrollmentDrawerContentProps {
  enrollment: EducationEnrollment | undefined;
  isEn: boolean;
  onClose: () => void;
  onOpenScheduleSession?: (prefill?: Partial<EducationSession>) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const EnrollmentDrawerContent: React.FC<EnrollmentDrawerContentProps> = ({
  enrollment,
  isEn,
  onClose,
  onOpenScheduleSession,
  onSelectDrawer,
}) => {
  if (!enrollment) {
    return (
      <div className="p-6 text-center text-muted-foreground text-xs">
        {isEn ? "Enrollment not found" : "تعذر العثور على بيانات الاشتراك"}
      </div>
    );
  }

  const student = enrollment.student;
  const teacher = enrollment.teacher;
  const pkg = enrollment.package;
  const percent =
    enrollment.totalHours > 0
      ? Math.round((enrollment.remainingHours / enrollment.totalHours) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <div className="bg-muted/40 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-foreground">
            {pkg?.name || (isEn ? "Package" : "باقة دراسية")}
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
              enrollment.isActive
                ? "bg-success/10 text-success border-success/20"
                : "bg-muted text-muted-foreground border-border"
            }`}
          >
            {enrollment.isActive
              ? isEn
                ? "Active"
                : "نشط"
              : isEn
              ? "Inactive"
              : "غير نشط"}
          </span>
        </div>

        <div className="text-xs text-muted-foreground">
          {pkg?.subject?.name || (isEn ? "Subject" : "المادة الدراسية")}
        </div>

        {/* Hours Progress */}
        <div className="space-y-1.5 pt-2 border-t border-border/50">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">
              {isEn ? "Hours Balance:" : "الرصيد المتبقي:"}
            </span>
            <span className="font-bold text-primary tabular-nums">
              {enrollment.remainingHours} / {enrollment.totalHours}{" "}
              {isEn ? "hrs" : "ساعة"}
            </span>
          </div>
          <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden">
            <div
              className={`h-full ${
                enrollment.remainingHours <= 2
                  ? "bg-destructive"
                  : enrollment.remainingHours <= 5
                  ? "bg-warning"
                  : "bg-success"
              }`}
              style={{ width: `${Math.min(100, percent)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Student & Teacher */}
      <div className="p-3.5 rounded-xl bg-muted/40 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">
            {isEn ? "Student:" : "الطالب:"}
          </span>
          <button
            type="button"
            onClick={() =>
              onSelectDrawer?.({
                type: "student",
                id: enrollment.studentId,
              })
            }
            className="font-bold text-foreground hover:text-primary hover:underline"
          >
            {student
              ? `${student.firstName} ${student.lastName || ""}`
              : "…"}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">
            {isEn ? "Assigned Instructor:" : "المهندس المسند:"}
          </span>
          {enrollment.teacherId ? (
            <button
              type="button"
              onClick={() =>
                onSelectDrawer?.({
                  type: "teacher",
                  id: enrollment.teacherId!,
                })
              }
              className="font-bold text-foreground hover:text-primary hover:underline"
            >
              {teacher?.name || (isEn ? "Certified Instructor" : "مهندس معتمد")}
            </button>
          ) : (
            <span className="text-warning dark:text-warning font-semibold">
              {isEn ? "Unassigned" : "غير محدد"}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">
            {isEn ? "Amount Paid:" : "المبلغ المدفوع:"}
          </span>
          <span className="font-semibold text-foreground tabular-nums">
            {enrollment.amountPaid} {isEn ? "EGP" : "ج.م"}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenScheduleSession?.({
            studentId: enrollment.studentId,
            teacherId: enrollment.teacherId || "",
            enrollmentId: enrollment.id,
            subjectId: pkg?.subject?.id,
          });
        }}
        className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
      >
        <Plus className="w-4 h-4" />
        {isEn ? "Schedule Session from Package" : "جدولة حصة من هذا الاشتراك"}
      </button>
    </div>
  );
};
