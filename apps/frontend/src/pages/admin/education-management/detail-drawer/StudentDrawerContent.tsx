import React from "react";
import { Link } from "react-router-dom";
import {
  ExternalLink,
  Phone,
  MessageCircle,
  Clock,
  Layers,
  AlertTriangle,
  GraduationCap,
  Plus,
  Pencil,
} from "lucide-react";
import type {
  EducationStudent,
  EducationSession,
  EducationEnrollment,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { StudentSessionsSection } from "./StudentSessionsSection";

export interface StudentDrawerContentProps {
  student: EducationStudent | undefined;
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  isEn: boolean;
  onClose: () => void;
  onConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  onOpenScheduleSession?: (prefill?: Partial<EducationSession>) => void;
  onOpenEnrollment?: (prefill?: Partial<EducationEnrollment>) => void;
  onOpenEditStudent?: (student: EducationStudent) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const StudentDrawerContent: React.FC<StudentDrawerContentProps> = ({
  student,
  sessions,
  enrollments,
  isEn,
  onClose,
  onConfirmSession,
  onOpenScheduleSession,
  onOpenEnrollment,
  onOpenEditStudent,
  onSelectDrawer,
}) => {
  if (!student) {
    return (
      <div className="p-6 text-center text-muted-foreground text-xs">
        {isEn ? "Student not found" : "تعذر العثور على بيانات الطالب"}
      </div>
    );
  }

  const studentEnrollments = enrollments.filter(
    (e) => e.studentId === student.id
  );
  const studentSessions = sessions
    .filter((s) => s.studentId === student.id)
    .sort((a, b) => {
      const timeA = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const timeB = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
    });

  const totalRemainingHours = studentEnrollments.reduce(
    (sum, e) => sum + (e.remainingHours || 0),
    0
  );
  const totalAllHours = studentEnrollments.reduce(
    (sum, e) => sum + (e.totalHours || 0),
    0
  );

  const cleanPhone = (student.phone || student.customer?.phone || "").replace(
    /\D/g,
    ""
  );
  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone.startsWith("2") ? cleanPhone : "2" + cleanPhone}`
    : null;

  return (
    <div className="space-y-5">
      {/* Student Profile Card */}
      <div className="bg-muted/40 rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-base border border-primary/20 shrink-0">
              {(student.firstName || "?").charAt(0)}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-foreground truncate">
                {student.firstName} {student.lastName || ""}
              </h3>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground flex-wrap">
                {student.code && (
                  <span className="font-mono bg-primary/10 text-primary border border-primary/20 px-1.5 py-0.5 rounded text-[10px] font-semibold" dir="ltr">
                    #{student.code}
                  </span>
                )}
                {student.grade && (
                  <span className="bg-background px-2 py-0.5 rounded text-[11px] border border-border/60">
                    {student.grade}
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    student.isActive
                      ? "bg-success/10 text-success dark:text-success border-success/20"
                      : "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20"
                  }`}
                >
                  {student.isActive
                    ? isEn
                      ? "Active"
                      : "نشط"
                    : isEn
                    ? "Inactive"
                    : "غير نشط"}
                </span>
              </div>
            </div>
          </div>

          <Link
            to={`/admin/education/student/${student.id}`}
            className="text-primary hover:text-primary/80 p-1.5 rounded-lg border border-border/70 hover:bg-background text-xs inline-flex items-center gap-1 shrink-0"
            title={isEn ? "Full profile page" : "الملف الكامل"}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Quick Contacts */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50 text-xs">
          {(student.phone || student.customer?.phone) && (
            <>
              <a
                href={`tel:${student.phone || student.customer?.phone}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border/70 hover:border-primary text-foreground text-xs"
              >
                <Phone className="w-3 h-3 text-success dark:text-success" />
                <span dir="ltr">
                  {student.phone || student.customer?.phone}
                </span>
              </a>
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-success/10 hover:bg-success/20 text-success dark:text-success border border-success/20 text-xs font-medium"
                >
                  <MessageCircle className="w-3 h-3 text-success" />
                  {isEn ? "WhatsApp" : "واتساب"}
                </a>
              )}
            </>
          )}
          {student.customer && (
            <div className="text-[11px] text-muted-foreground w-full pt-1">
              {isEn ? "Guardian / Account: " : "ولي الأمر / الحساب: "}
              <span className="font-medium text-foreground">
                {student.customer.firstName} {student.customer.lastName}
              </span>
            </div>
          )}
          {student.notes && (
            <div className="w-full text-xs text-muted-foreground bg-background/60 p-2 rounded-lg border border-border/50 mt-1">
              <span className="font-medium text-foreground">
                {isEn ? "Notes: " : "ملاحظات: "}
              </span>
              {student.notes}
            </div>
          )}
        </div>
      </div>

      {/* Hours Balance Summary */}
      <div className="bg-muted/40 rounded-xl p-3.5 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-primary" />
            {isEn ? "Total Hours Balance" : "رصيد الساعات الإجمالي"}
          </span>
          <span className="tabular-nums font-bold text-primary">
            {totalRemainingHours} / {totalAllHours} {isEn ? "hrs" : "ساعة"}
          </span>
        </div>
        <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              totalRemainingHours <= 2
                ? "bg-destructive"
                : totalRemainingHours <= 5
                ? "bg-warning"
                : "bg-success"
            }`}
            style={{
              width: `${
                totalAllHours > 0
                  ? Math.min(100, (totalRemainingHours / totalAllHours) * 100)
                  : 0
              }%`,
            }}
          />
        </div>
        {totalRemainingHours <= 2 && totalAllHours > 0 && (
          <div className="flex items-center gap-1.5 text-[11px] text-destructive dark:text-destructive bg-destructive/10 px-2 py-1 rounded border border-destructive/20">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>
              {isEn
                ? "Low hours alert: recommend package renewal"
                : "تنبيه: الرصيد أوشك على الانتهاء، يُنصح بتجديد الباقة"}
            </span>
          </div>
        )}
      </div>

      {/* Active Enrollments */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-primary" />
            {isEn ? "Enrolled Packages" : "الباقات والاشتراكات المسجلة"}
            <span className="text-muted-foreground font-mono text-[11px]">
              ({studentEnrollments.length})
            </span>
          </h4>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenEnrollment?.({ studentId: student.id });
            }}
            className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            {isEn ? "Add Package" : "اشتراك باقة جديدة"}
          </button>
        </div>

        <div className="space-y-2">
          {studentEnrollments.map((e) => {
            const percent =
              e.totalHours > 0
                ? Math.round((e.remainingHours / e.totalHours) * 100)
                : 0;
            return (
              <div
                key={e.id}
                className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2 hover:border-primary/50 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-xs text-foreground">
                      {e.package?.name || (isEn ? "Package" : "باقة دراسية")}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {e.package?.subject?.name || (isEn ? "Subject" : "مادة دراسية")}
                    </div>
                  </div>
                  <span className="text-xs font-bold tabular-nums text-primary">
                    {e.remainingHours} / {e.totalHours} {isEn ? "hrs" : "س"}
                  </span>
                </div>

                <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      e.remainingHours <= 2
                        ? "bg-destructive"
                        : e.remainingHours <= 5
                        ? "bg-warning"
                        : "bg-success"
                    }`}
                    style={{ width: `${Math.min(100, percent)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                  <div className="flex items-center gap-1">
                    <GraduationCap className="w-3 h-3 text-primary" />
                    {e.teacher ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectDrawer?.({
                            type: "teacher",
                            id: e.teacherId!,
                          })
                        }
                        className="text-foreground hover:text-primary hover:underline font-medium"
                      >
                        {e.teacher.name}
                      </button>
                    ) : (
                      <span className="text-warning dark:text-warning">
                        {isEn ? "No Instructor assigned" : "لم يُعين مهندس"}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenScheduleSession?.({
                        studentId: student.id,
                        enrollmentId: e.id,
                        teacherId: e.teacherId || "",
                        subjectId: e.package?.subject?.id,
                      });
                    }}
                    className="text-primary hover:underline font-medium inline-flex items-center gap-1"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    {isEn ? "Schedule Session" : "جدولة حصة"}
                  </button>
                </div>
              </div>
            );
          })}

          {studentEnrollments.length === 0 && (
            <div className="p-4 rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground">
              {isEn
                ? "No packages enrolled yet"
                : "لا توجد باقات مفعلة لهذا الطالب"}
            </div>
          )}
        </div>
      </div>

      {/* Recent Sessions */}
      <StudentSessionsSection
        student={student}
        studentSessions={studentSessions}
        isEn={isEn}
        onClose={onClose}
        onConfirmSession={onConfirmSession}
        onOpenScheduleSession={onOpenScheduleSession}
        onSelectDrawer={onSelectDrawer}
      />

      {/* Quick Edit Button */}
      <div className="pt-2 border-t border-border/70 flex gap-2">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenEditStudent?.(student);
          }}
          className="flex-1 py-2 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
        >
          <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
          {isEn ? "Edit Student Details" : "تعديل بيانات الطالب"}
        </button>
      </div>
    </div>
  );
};
