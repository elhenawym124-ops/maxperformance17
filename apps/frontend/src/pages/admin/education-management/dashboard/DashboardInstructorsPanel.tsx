import React from "react";
import {
  GraduationCap,
  Search,
  XCircle,
  Eye,
  MessageCircle,
  Phone,
  Plus,
} from "lucide-react";
import type {
  EducationSession,
  EducationEnrollment,
  EducationTeacher,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface DashboardInstructorsPanelProps {
  isEn: boolean;
  teacherSearch: string;
  setTeacherSearch: (v: string) => void;
  filteredTeachers: EducationTeacher[];
  enrollments: EducationEnrollment[];
  sessions: EducationSession[];
  setActiveDrawer: (target: DrawerTarget | null) => void;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
}

export const DashboardInstructorsPanel: React.FC<DashboardInstructorsPanelProps> = ({
  isEn,
  teacherSearch,
  setTeacherSearch,
  filteredTeachers,
  enrollments,
  sessions,
  setActiveDrawer,
  setSessionModal,
}) => {
  return (
    <div className="lg:col-span-5 bg-card border border-border/80 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-warning shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {isEn ? "Instructors & Workload" : "لوحة المدرسين وساعات العمل"}
            </h3>
          </div>
        </div>

        {/* «الجدول الكامل» link removed - duplicates the action-bar «جدول المدرسين» button (same /teacher-schedule destination) */}
      </div>

      {/* Search instructors */}
      <div className="relative">
        <Search className={`w-3.5 h-3.5 absolute ${isEn ? "left-3" : "right-3"} top-2.5 text-muted-foreground`} />
        <input
          type="text"
          placeholder={
            isEn ? "Search instructors by name or subject..." : "بحث باسم المدرس أو المادة..."
          }
          value={teacherSearch}
          onChange={(e) => setTeacherSearch(e.target.value)}
          className={`w-full bg-background border border-input rounded-xl ${isEn ? "ps-9 pe-8" : "pe-9 ps-8"} py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary`}
        />
        {teacherSearch && (
          <button
            type="button"
            onClick={() => setTeacherSearch("")}
            className={`absolute ${isEn ? "right-2.5" : "left-2.5"} top-2 text-muted-foreground hover:text-foreground text-xs p-0.5 rounded`}
            aria-label={isEn ? "Clear search" : "مسح البحث"}
            title={isEn ? "Clear search" : "مسح البحث"}
          >
            <XCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Instructors List */}
      <div className="space-y-2.5 max-h-[520px] overflow-y-auto pe-1.5">
        {filteredTeachers.map((teacher) => {
          const assignedCount = enrollments.filter(
            (e) => e.teacherId === teacher.id
          ).length;
          const teacherUpcoming = sessions.filter(
            (s) => s.teacherId === teacher.id && s.status === "SCHEDULED"
          ).length;

          const cleanPhone = (teacher.phone || "").replace(/\D/g, "");
          const whatsappUrl = cleanPhone
            ? `https://wa.me/${cleanPhone.startsWith("2") ? cleanPhone : "2" + cleanPhone}`
            : null;

          return (
            <div
              key={teacher.id}
              className="p-3 rounded-xl bg-muted/40 hover:bg-muted/60 transition-colors space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-warning/10 text-warning dark:text-warning flex items-center justify-center font-bold text-xs border border-warning/20 shrink-0">
                    {(teacher.name || "?").charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveDrawer({
                          type: "teacher",
                          id: teacher.id,
                        })
                      }
                      className={`font-bold text-xs text-foreground hover:text-primary hover:underline truncate ${isEn ? "text-left" : "text-right"} block`}
                    >
                      {teacher.name}
                    </button>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
                      <span>{assignedCount} {isEn ? "students" : "طالب"}</span>
                      <span>•</span>
                      <span className="text-warning dark:text-warning font-medium ">
                        {teacherUpcoming} {isEn ? "upcoming" : "حصة قادمة"}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActiveDrawer({ type: "teacher", id: teacher.id })
                  }
                  className="p-1.5 rounded-lg border border-border/80 bg-background hover:bg-muted text-primary text-xs shrink-0"
                  aria-label={isEn ? "View instructor drawer" : "معاينة المدرس"} title={isEn ? "View instructor drawer" : "معاينة المدرس"}
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Subjects pills & Contact */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-[11px]">
                <div className="flex flex-wrap gap-1">
                  {teacher.subjectRates && teacher.subjectRates.length > 0 ? (
                    teacher.subjectRates.slice(0, 2).map((sr) => (
                      <span
                        key={sr.id}
                        className="px-2 py-0.5 rounded-md bg-background border border-border/70 text-foreground text-[10px]"
                      >
                        {sr.subject?.name} ({sr.hourlyRate} {isEn ? "EGP/hr" : "ج.م/س"})
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground text-[10px]">
                      {isEn ? "General Instructor" : "مدرس معتمد"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1 rounded-md bg-success/10 hover:bg-success/20 text-success border border-success/20"
                      title="WhatsApp"
                    >
                      <MessageCircle className="w-3 h-3" />
                    </a>
                  )}
                  {teacher.phone && (
                    <a
                      href={`tel:${teacher.phone}`}
                      className="p-1 rounded-md bg-background border border-border/70 text-muted-foreground hover:text-foreground"
                      title="Call"
                    >
                      <Phone className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDrawer(null);
                      setSessionModal?.({ teacherId: teacher.id });
                    }}
                    className="px-2 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 font-semibold text-[10px] inline-flex items-center gap-0.5"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    {isEn ? "Session" : "حصة"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredTeachers.length === 0 && (
          <div className="p-8 text-center border border-dashed border-border/80 rounded-xl space-y-1 text-xs text-muted-foreground">
            {isEn ? "No instructors found" : "لم يتم العثور على مدرسين"}
          </div>
        )}
      </div>
    </div>
  );
};
