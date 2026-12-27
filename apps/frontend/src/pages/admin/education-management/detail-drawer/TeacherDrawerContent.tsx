import React from "react";
import { Link } from "react-router-dom";
import {
  ExternalLink,
  Phone,
  MessageCircle,
  Mail,
  User,
  BookOpen,
  Calendar,
  DollarSign,
  Plus,
  Pencil,
} from "lucide-react";
import type {
  EducationStudent,
  EducationTeacher,
  EducationSession,
  EducationEnrollment,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface TeacherDrawerContentProps {
  teacher: EducationTeacher | undefined;
  students: EducationStudent[];
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  isEn: boolean;
  onClose: () => void;
  onOpenScheduleSession?: (prefill?: Partial<EducationSession>) => void;
  onOpenEditTeacher?: (teacher: EducationTeacher) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const TeacherDrawerContent: React.FC<TeacherDrawerContentProps> = ({
  teacher,
  students,
  sessions,
  enrollments,
  isEn,
  onClose,
  onOpenScheduleSession,
  onOpenEditTeacher,
  onSelectDrawer,
}) => {
  if (!teacher) {
    return (
      <div className="p-6 text-center text-muted-foreground text-xs">
        {isEn ? "Instructor not found" : "تعذر العثور على بيانات المهندس"}
      </div>
    );
  }

  const teacherEnrollments = enrollments.filter(
    (e) => e.teacherId === teacher.id
  );
  const teacherSessions = sessions
    .filter((s) => s.teacherId === teacher.id)
    .sort((a, b) => {
      const timeA = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const timeB = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
    });

  const uniqueStudentsMap = new Map<string, { id: string; name: string }>();
  teacherEnrollments.forEach((e) => {
    if (e.studentId) {
      const st = students.find((s) => s.id === e.studentId);
      const studentName = st
        ? `${st.firstName} ${st.lastName || ""}`
        : e.student
        ? `${e.student.firstName} ${e.student.lastName || ""}`
        : (isEn ? "Student" : "طالب");
      uniqueStudentsMap.set(e.studentId, { id: e.studentId, name: studentName });
    }
  });
  const uniqueStudents = Array.from(uniqueStudentsMap.values());

  const upcomingSessions = teacherSessions.filter(
    (s) => s.status === "SCHEDULED"
  );
  const confirmedSessions = teacherSessions.filter(
    (s) => s.status === "CONFIRMED"
  );

  const cleanPhone = (teacher.phone || "").replace(/\D/g, "");
  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone.startsWith("2") ? cleanPhone : "2" + cleanPhone}`
    : null;

  return (
    <div className="space-y-5">
      {/* Teacher Profile Card */}
      <div className="bg-muted/40 rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-warning/10 text-warning dark:text-warning flex items-center justify-center font-bold text-base border border-warning/20 shrink-0">
              {(teacher.name || "?").charAt(0)}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-foreground truncate">
                {teacher.name}
              </h3>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                <span className="text-[11px] text-primary font-medium">
                  {isEn ? "Instructor" : "مهندس معتمد"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    teacher.isActive
                      ? "bg-success/10 text-success dark:text-success border-success/20"
                      : "bg-destructive/10 text-destructive dark:text-destructive border-destructive/20"
                  }`}
                >
                  {teacher.isActive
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

          <div className="flex items-center gap-1 shrink-0">
            <Link
              to={`/admin/education/teacher/${teacher.id}`}
              className="text-primary hover:text-primary/80 p-1.5 rounded-lg border border-border/70 hover:bg-background text-xs inline-flex items-center gap-1"
              title={isEn ? "Instructor Profile" : "الملف الشخصي"}
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Quick Contacts */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50 text-xs">
          {teacher.phone && (
            <>
              <a
                href={`tel:${teacher.phone}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border/70 hover:border-primary text-foreground text-xs"
              >
                <Phone className="w-3 h-3 text-success dark:text-success" />
                <span dir="ltr">{teacher.phone}</span>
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
          {teacher.email && (
            <a
              href={`mailto:${teacher.email}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border/70 text-muted-foreground hover:text-foreground text-xs"
            >
              <Mail className="w-3 h-3 text-primary" />
              <span className="truncate max-w-[180px]">{teacher.email}</span>
            </a>
          )}
          {teacher.bio && (
            <div className="w-full text-xs text-muted-foreground bg-background/60 p-2 rounded-lg border border-border/50 mt-1">
              {teacher.bio}
            </div>
          )}
        </div>
      </div>

      {/* Quick Workload KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-card border border-border/80 rounded-xl p-3 text-center space-y-0.5">
          <span className="text-lg font-bold font-mono tabular-nums text-foreground">
            {uniqueStudents.length}
          </span>
          <p className="text-[11px] text-muted-foreground truncate">
            {isEn ? "Students" : "الطلاب المسندين"}
          </p>
        </div>
        <div className="bg-card border border-border/80 rounded-xl p-3 text-center space-y-0.5">
          <span className="text-lg font-bold font-mono tabular-nums text-warning dark:text-warning">
            {upcomingSessions.length}
          </span>
          <p className="text-[11px] text-muted-foreground truncate">
            {isEn ? "Upcoming" : "حصص قادمة"}
          </p>
        </div>
        <div className="bg-card border border-border/80 rounded-xl p-3 text-center space-y-0.5">
          <span className="text-lg font-bold font-mono tabular-nums text-success dark:text-success">
            {confirmedSessions.length}
          </span>
          <p className="text-[11px] text-muted-foreground truncate">
            {isEn ? "Completed" : "حصص منجزة"}
          </p>
        </div>
      </div>

      {/* Subjects & Hourly Rates */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-primary" />
          {isEn ? "Assigned Subjects & Rates" : "المواد المسندة وسعر الساعة"}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {teacher.subjectRates && teacher.subjectRates.length > 0 ? (
            teacher.subjectRates.map((sr) => (
              <div
                key={sr.id}
                className="p-2.5 rounded-lg border border-border/70 bg-muted/20 flex items-center justify-between text-xs"
              >
                <span className="font-medium text-foreground">
                  {sr.subject?.name || (isEn ? "Subject" : "مادة")}
                </span>
                <span className="tabular-nums font-bold text-primary">
                  {sr.hourlyRate} {isEn ? "EGP/hr" : "ج.م/س"}
                </span>
              </div>
            ))
          ) : (
            <div className="p-3 col-span-2 rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground">
              {isEn
                ? "No specific subject rates configured"
                : "لم يتم تحديد تسعير ساعات للمواد"}
            </div>
          )}
        </div>
      </div>

      {/* Assigned Students */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-primary" />
          {isEn ? "Assigned Students" : "الطلاب المشتركين مع المهندس"}
          <span className="text-muted-foreground font-mono text-[11px]">
            ({uniqueStudents.length})
          </span>
        </h4>
        <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
          {uniqueStudents.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between p-2 rounded-lg bg-card border border-border/60 hover:border-primary/50 text-xs"
            >
              <button
                type="button"
                onClick={() =>
                  onSelectDrawer?.({ type: "student", id: st.id })
                }
                className="font-medium text-foreground hover:text-primary hover:underline text-right truncate"
              >
                {st.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScheduleSession?.({
                    teacherId: teacher.id,
                    studentId: st.id,
                  });
                }}
                className="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                {isEn ? "Schedule" : "حصة"}
              </button>
            </div>
          ))}
          {uniqueStudents.length === 0 && (
            <div className="p-3 rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground">
              {isEn ? "No students assigned" : "لا يوجد طلاب مسندين حالياً"}
            </div>
          )}
        </div>
      </div>

      {/* Fast Navigation to Schedule & Payments */}
      <div className="pt-2 border-t border-border/70 grid grid-cols-2 gap-2">
        <Link
          to="/admin/education/teacher-schedule"
          className="py-2 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
        >
          <Calendar className="w-3.5 h-3.5 text-primary" />
          {isEn ? "Instructor Schedule" : "جدول المهندسين"}
        </Link>
        <Link
          to="/admin/education/teacher-payments"
          className="py-2 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
        >
          <DollarSign className="w-3.5 h-3.5 text-success" />
          {isEn ? "Instructor Payments" : "مرتبات المهندسين"}
        </Link>
      </div>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenEditTeacher?.(teacher);
        }}
        className="w-full py-2 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5"
      >
        <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
        {isEn ? "Edit Instructor Info" : "تعديل بيانات المهندس"}
      </button>
    </div>
  );
};
