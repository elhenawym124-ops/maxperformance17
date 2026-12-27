import React, { useEffect } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type {
  EducationStudent,
  EducationTeacher,
  EducationSession,
  EducationEnrollment,
  EducationSubject,
  EducationPackage,
} from "./types";
import { StudentDrawerContent } from "./detail-drawer/StudentDrawerContent";
import { TeacherDrawerContent } from "./detail-drawer/TeacherDrawerContent";
import { SessionDrawerContent } from "./detail-drawer/SessionDrawerContent";
import { EnrollmentDrawerContent } from "./detail-drawer/EnrollmentDrawerContent";
import { getDrawerHeaderTitle } from "./detail-drawer/drawerUtils";

export interface DrawerTarget {
  type: "student" | "teacher" | "session" | "enrollment";
  id: string;
}

export interface EducationDetailDrawerProps {
  drawer: DrawerTarget | null;
  onClose: () => void;
  students: EducationStudent[];
  teachers: EducationTeacher[];
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  subjects: EducationSubject[];
  packages: EducationPackage[];
  isEn?: boolean;
  onConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  onCancelSession?: (id: string) => Promise<void>;
  onOpenScheduleSession?: (prefill?: Partial<EducationSession>) => void;
  onOpenEnrollment?: (prefill?: Partial<EducationEnrollment>) => void;
  onOpenEditStudent?: (student: EducationStudent) => void;
  onOpenEditTeacher?: (teacher: EducationTeacher) => void;
  onOpenEditSession?: (session: EducationSession) => void;
  onSelectDrawer?: (target: DrawerTarget) => void;
}

export const EducationDetailDrawer: React.FC<EducationDetailDrawerProps> = ({
  drawer,
  onClose,
  students,
  teachers,
  sessions,
  enrollments,
  subjects,
  packages,
  isEn = false,
  onConfirmSession,
  onCancelSession,
  onOpenScheduleSession,
  onOpenEnrollment,
  onOpenEditStudent,
  onOpenEditTeacher,
  onOpenEditSession,
  onSelectDrawer,
}) => {
  // ESC key listener to close drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drawer) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawer, onClose]);

  // Lock body scroll while drawer is open
  useEffect(() => {
    if (drawer) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [drawer]);

  if (!drawer) return null;

  // Resolve target entity
  let content = null;

  if (drawer.type === "student") {
    content = (
      <StudentDrawerContent
        student={students.find((s) => s.id === drawer.id)}
        sessions={sessions}
        enrollments={enrollments}
        isEn={isEn}
        onClose={onClose}
        onConfirmSession={onConfirmSession}
        onOpenScheduleSession={onOpenScheduleSession}
        onOpenEnrollment={onOpenEnrollment}
        onOpenEditStudent={onOpenEditStudent}
        onSelectDrawer={onSelectDrawer}
      />
    );
  } else if (drawer.type === "teacher") {
    // Respect user rules: "Instructors" in English, "المهندسين" in Arabic
    content = (
      <TeacherDrawerContent
        teacher={teachers.find((t) => t.id === drawer.id)}
        students={students}
        sessions={sessions}
        enrollments={enrollments}
        isEn={isEn}
        onClose={onClose}
        onOpenScheduleSession={onOpenScheduleSession}
        onOpenEditTeacher={onOpenEditTeacher}
        onSelectDrawer={onSelectDrawer}
      />
    );
  } else if (drawer.type === "session") {
    content = (
      <SessionDrawerContent
        session={sessions.find((s) => s.id === drawer.id)}
        isEn={isEn}
        onClose={onClose}
        onConfirmSession={onConfirmSession}
        onCancelSession={onCancelSession}
        onOpenEditSession={onOpenEditSession}
        onSelectDrawer={onSelectDrawer}
      />
    );
  } else if (drawer.type === "enrollment") {
    content = (
      <EnrollmentDrawerContent
        enrollment={enrollments.find((e) => e.id === drawer.id)}
        isEn={isEn}
        onClose={onClose}
        onOpenScheduleSession={onOpenScheduleSession}
        onSelectDrawer={onSelectDrawer}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 overflow-hidden font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      {/* Precision Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
      />

      {/* Slide-over Container */}
      <div
        className={`absolute inset-y-0 ${
          isEn ? "right-0 ps-4 sm:ps-10" : "left-0 pe-4 sm:pe-10"
        } max-w-full flex`}
      >
        <aside
          className={`w-screen max-w-md sm:max-w-lg bg-card text-foreground ${
            isEn ? "border-l" : "border-r"
          } border-border flex flex-col shadow-2xl animate-in ${
            isEn ? "slide-in-from-right" : "slide-in-from-left"
          } duration-200`}
        >
          {/* Drawer Top Header */}
          <div className="flex items-center justify-between p-4 border-b border-border/80 bg-muted/20 shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <h2 className="text-sm font-bold text-foreground">
                {getDrawerHeaderTitle(drawer.type, isEn)}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label={isEn ? "Close drawer" : "إغلاق النافذة"}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {content}
          </div>
        </aside>
      </div>
    </div>
  );
};
