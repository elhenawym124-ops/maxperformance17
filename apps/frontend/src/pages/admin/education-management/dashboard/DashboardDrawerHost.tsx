import React from "react";
import type {
  EducationSession,
  EducationEnrollment,
  EducationStudent,
  EducationTeacher,
  EducationSubject,
  EducationPackage,
} from "../types";
import {
  EducationDetailDrawer,
  DrawerTarget,
} from "../EducationDetailDrawer";

export interface DashboardDrawerHostProps {
  activeDrawer: DrawerTarget | null;
  setActiveDrawer: (target: DrawerTarget | null) => void;
  students: EducationStudent[];
  teachers: EducationTeacher[];
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  subjects: EducationSubject[];
  packages: EducationPackage[];
  isEn: boolean;
  handleConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  handleCancelSession?: (id: string) => Promise<void>;
  setStudentModal?: (s: Partial<EducationStudent> | null | undefined) => void;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
  setEnrollmentModal?: (e: Partial<EducationEnrollment> | null | undefined) => void;
  setTeacherModal?: (t: Partial<EducationTeacher> | null | undefined) => void;
}

export const DashboardDrawerHost: React.FC<DashboardDrawerHostProps> = ({
  activeDrawer,
  setActiveDrawer,
  students,
  teachers,
  sessions,
  enrollments,
  subjects,
  packages,
  isEn,
  handleConfirmSession,
  handleCancelSession,
  setStudentModal,
  setSessionModal,
  setEnrollmentModal,
  setTeacherModal,
}) => {
  return (
    <EducationDetailDrawer
      drawer={activeDrawer}
      onClose={() => setActiveDrawer(null)}
      students={students}
      teachers={teachers}
      sessions={sessions}
      enrollments={enrollments}
      subjects={subjects}
      packages={packages}
      isEn={isEn}
      onConfirmSession={handleConfirmSession}
      onCancelSession={handleCancelSession}
      onOpenScheduleSession={(prefill) => {
        setActiveDrawer(null);
        setSessionModal?.(prefill || {});
      }}
      onOpenEnrollment={(prefill) => {
        setActiveDrawer(null);
        setEnrollmentModal?.(prefill || {});
      }}
      onOpenEditStudent={(st) => {
        setActiveDrawer(null);
        setStudentModal?.(st);
      }}
      onOpenEditTeacher={(t) => {
        setActiveDrawer(null);
        setTeacherModal?.(t);
      }}
      onOpenEditSession={(s) => {
        setActiveDrawer(null);
        setSessionModal?.(s);
      }}
      onSelectDrawer={(target) => {
        setActiveDrawer(target);
      }}
    />
  );
};
