import React from "react";
import {
  Users,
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
  EducationStudent,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";

export interface DashboardStudentsPanelProps {
  isEn: boolean;
  students: EducationStudent[];
  studentSearch: string;
  setStudentSearch: (v: string) => void;
  filteredStudents: EducationStudent[];
  enrollments: EducationEnrollment[];
  setActiveDrawer: (target: DrawerTarget | null) => void;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
}

export const DashboardStudentsPanel: React.FC<DashboardStudentsPanelProps> = ({
  isEn,
  students,
  studentSearch,
  setStudentSearch,
  filteredStudents,
  enrollments,
  setActiveDrawer,
  setSessionModal,
}) => {
  return (
    <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-success shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {isEn ? "Students & Active Package Balances" : "دليل الطلاب ورصيد الباقات النشطة"}
            </h3>
          </div>
        </div>

        {(students.length > 0 || studentSearch.trim().length > 0) && (
          <div className="flex items-center w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className={`w-3.5 h-3.5 absolute ${isEn ? "left-3" : "right-3"} top-2.5 text-muted-foreground`} />
              <input
                type="text"
                placeholder={
                  isEn ? "Search students by name, phone..." : "بحث باسم الطالب أو الهاتف..."
                }
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className={`w-full bg-background border border-input rounded-xl ${isEn ? "ps-9 pe-8" : "pe-9 ps-8"} py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary`}
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch("")}
                  className={`absolute ${isEn ? "right-2.5" : "left-2.5"} top-2 text-muted-foreground hover:text-foreground text-xs p-0.5 rounded`}
                  aria-label={isEn ? "Clear search" : "مسح البحث"}
                  title={isEn ? "Clear search" : "مسح البحث"}
                >
                  <XCircle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
        {/* «الجدول الكامل» button removed - duplicates the «الطلاب» tab in the tab bar above */}
      </div>

      {/* Students Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {filteredStudents.slice(0, 12).map((student) => {
          const studentEnrollments = enrollments.filter(
            (e) => e.studentId === student.id
          );
          const totalRemaining = studentEnrollments.reduce(
            (sum, e) => sum + (e.remainingHours || 0),
            0
          );
          const totalHours = studentEnrollments.reduce(
            (sum, e) => sum + (e.totalHours || 0),
            0
          );
          const percent =
            totalHours > 0
              ? Math.round((totalRemaining / totalHours) * 100)
              : 0;

          const cleanPhone = (student.phone || student.customer?.phone || "").replace(
            /\D/g,
            ""
          );
          const whatsappUrl = cleanPhone
            ? `https://wa.me/${cleanPhone.startsWith("2") ? cleanPhone : "2" + cleanPhone}`
            : null;

          return (
            <div
              key={student.id}
              className="p-3.5 rounded-xl bg-muted/40 hover:bg-muted/60 transition-colors space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-success/10 text-success dark:text-success flex items-center justify-center font-bold text-xs border border-success/20 shrink-0">
                    {(student.firstName || "?").charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveDrawer({
                            type: "student",
                            id: student.id,
                          })
                        }
                        className={`font-bold text-xs text-foreground hover:text-primary hover:underline truncate ${isEn ? "text-left" : "text-right"} block`}
                      >
                        {student.firstName} {student.lastName || ""}
                      </button>
                      {student.code && (
                        <span className="font-mono text-[10px] font-semibold text-primary bg-primary/10 px-1 py-0.5 rounded border border-primary/20 shrink-0" dir="ltr">
                          #{student.code}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {student.grade || (isEn ? "Enrolled Student" : "طالب مسجل")}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActiveDrawer({ type: "student", id: student.id })
                  }
                  className="p-1.5 rounded-lg border border-border/80 bg-background hover:bg-muted text-primary text-xs shrink-0"
                  aria-label={isEn ? "View student drawer" : "معاينة ملف الطالب"} title={isEn ? "View student drawer" : "معاينة ملف الطالب"}
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Hours Balance Progress */}
              <div className="space-y-1.5 bg-background/80 p-2.5 rounded-lg text-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">
                    {isEn ? "Remaining Hours" : "الرصيد المتبقي"}
                  </span>
                  <span className="font-bold text-primary tabular-nums">
                    {totalRemaining} / {totalHours} {isEn ? "hrs" : "س"}
                  </span>
                </div>
                <div className="w-full bg-muted/80 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      totalRemaining <= 2
                        ? "bg-destructive"
                        : totalRemaining <= 5
                        ? "bg-warning"
                        : "bg-success"
                    }`}
                    style={{ width: `${Math.min(100, percent)}%` }}
                  />
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="flex items-center justify-between pt-1 border-t border-border/50 text-[11px]">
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
                  {(student.phone || student.customer?.phone) && (
                    <a
                      href={`tel:${student.phone || student.customer?.phone}`}
                      className="p-1 rounded-md bg-background border border-border/70 text-muted-foreground hover:text-foreground"
                      title="Call"
                    >
                      <Phone className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveDrawer(null);
                    setSessionModal?.({ studentId: student.id });
                  }}
                  className="px-2 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 font-semibold text-[10px] inline-flex items-center gap-0.5"
                >
                  <Plus className="w-2.5 h-2.5" />
                  {isEn ? "Schedule" : "جدولة حصة"}
                </button>
              </div>
            </div>
          );
        })}

        {filteredStudents.length === 0 && (
          <div className="col-span-full py-5 text-center border border-dashed border-border/80 rounded-xl space-y-1 text-xs text-muted-foreground">
            {isEn ? "No students found" : "لم يتم العثور على طلاب مسجلين"}
          </div>
        )}
      </div>
    </div>
  );
};
