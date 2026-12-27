import React from "react";
import { useTranslation } from "react-i18next";
import type {
  EducationSession,
  EducationEnrollment,
  EducationStudent,
  EducationTeacher,
  EducationSubject,
  EducationPackage,
  Customer,
  TabId,
} from "./types";
import { useDashboardData } from "./dashboard/useDashboardData";
import { DashboardQuickActions } from "./dashboard/DashboardQuickActions";
import { DashboardMetrics } from "./dashboard/DashboardMetrics";
import { DashboardAlerts } from "./dashboard/DashboardAlerts";
import { DashboardSessionsPanel } from "./dashboard/DashboardSessionsPanel";
import { DashboardInstructorsPanel } from "./dashboard/DashboardInstructorsPanel";
import { DashboardStudentsPanel } from "./dashboard/DashboardStudentsPanel";
import { DashboardDrawerHost } from "./dashboard/DashboardDrawerHost";
import { DashboardModals } from "./dashboard/DashboardModals";

export interface EducationDashboardTabProps {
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
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  students?: EducationStudent[];
  teachers?: EducationTeacher[];
  subjects?: EducationSubject[];
  packages?: EducationPackage[];
  enableSubjects?: boolean;
  setActiveTab: (tab: TabId) => void;
  // Modals
  studentModal?: Partial<EducationStudent> | null;
  setStudentModal?: (s: Partial<EducationStudent> | null | undefined) => void;
  sessionModal?: Partial<EducationSession> | null;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
  enrollmentModal?: Partial<EducationEnrollment> | null;
  setEnrollmentModal?: (e: Partial<EducationEnrollment> | null | undefined) => void;
  teacherModal?: Partial<EducationTeacher> | null;
  setTeacherModal?: (t: Partial<EducationTeacher> | null | undefined) => void;
  // Handlers
  handleConfirmSession?: (id: string, actualDuration?: number) => Promise<void>;
  handleCancelSession?: (id: string) => Promise<void>;
  handleSaveStudent?: (d: Partial<EducationStudent>) => Promise<void>;
  handleSaveTeacher?: (d: Partial<EducationTeacher>) => Promise<void>;
  handleSaveSession?: (d: Partial<EducationSession>) => Promise<void>;
  handleSaveEnrollment?: (d: Partial<EducationEnrollment>) => Promise<void>;
  // Customer search
  customers?: Customer[];
  customerResults?: Customer[];
  searchCustomers?: (q: string) => Promise<void>;
}

export const EducationDashboardTab: React.FC<EducationDashboardTabProps> = ({
  stats,
  sessions,
  enrollments,
  students = [],
  teachers = [],
  subjects = [],
  packages = [],
  enableSubjects = false,
  setActiveTab,
  studentModal,
  setStudentModal,
  sessionModal,
  setSessionModal,
  enrollmentModal,
  setEnrollmentModal,
  teacherModal,
  setTeacherModal,
  handleConfirmSession,
  handleCancelSession,
  handleSaveStudent,
  handleSaveTeacher,
  handleSaveSession,
  handleSaveEnrollment,
  customers = [],
  customerResults = [],
  searchCustomers = async () => {},
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const {
    activeDrawer,
    setActiveDrawer,
    sessionTab,
    setSessionTab,
    sessionSearch,
    setSessionSearch,
    teacherSearch,
    setTeacherSearch,
    studentSearch,
    setStudentSearch,
    finance,
    filteredSessions,
    lowHoursEnrollments,
    unassignedEnrollments,
    overdueSessions,
    filteredTeachers,
    filteredStudents,
  } = useDashboardData({ sessions, enrollments, students, teachers });

  return (
    <div className="space-y-4 sm:space-y-6" dir={isEn ? "ltr" : "rtl"}>
      {/* 1. Quick Command Action Bar */}
      <DashboardQuickActions
        isEn={isEn}
        setActiveDrawer={setActiveDrawer}
        setStudentModal={setStudentModal}
        setSessionModal={setSessionModal}
        setEnrollmentModal={setEnrollmentModal}
        setTeacherModal={setTeacherModal}
      />

      <DashboardMetrics
        stats={stats}
        enableSubjects={enableSubjects}
        isEn={isEn}
        setActiveTab={setActiveTab}
        finance={finance}
      />

      <DashboardAlerts
        isEn={isEn}
        lowHoursEnrollments={lowHoursEnrollments}
        unassignedEnrollments={unassignedEnrollments}
        overdueSessions={overdueSessions}
        setActiveDrawer={setActiveDrawer}
        setEnrollmentModal={setEnrollmentModal}
        handleConfirmSession={handleConfirmSession}
      />

      {/* 4. Main Two-Column Command Center Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left Column (7 cols): Live Sessions Timeline & Hub */}
        <DashboardSessionsPanel
          isEn={isEn}
          sessions={sessions}
          filteredSessions={filteredSessions}
          sessionTab={sessionTab}
          setSessionTab={setSessionTab}
          sessionSearch={sessionSearch}
          setSessionSearch={setSessionSearch}
          setActiveDrawer={setActiveDrawer}
          handleConfirmSession={handleConfirmSession}
          handleCancelSession={handleCancelSession}
        />

        {/* Right Column (5 cols): Instructors Workload & Roster */}
        <DashboardInstructorsPanel
          isEn={isEn}
          teacherSearch={teacherSearch}
          setTeacherSearch={setTeacherSearch}
          filteredTeachers={filteredTeachers}
          enrollments={enrollments}
          sessions={sessions}
          setActiveDrawer={setActiveDrawer}
          setSessionModal={setSessionModal}
        />
      </div>

      {/* 5. Active Students & Enrollments Directory */}
      <DashboardStudentsPanel
        isEn={isEn}
        students={students}
        studentSearch={studentSearch}
        setStudentSearch={setStudentSearch}
        filteredStudents={filteredStudents}
        enrollments={enrollments}
        setActiveDrawer={setActiveDrawer}
        setSessionModal={setSessionModal}
      />

      {/* 6. Slide-over Detail Drawer Component (z-40) */}
      <DashboardDrawerHost
        activeDrawer={activeDrawer}
        setActiveDrawer={setActiveDrawer}
        students={students}
        teachers={teachers}
        sessions={sessions}
        enrollments={enrollments}
        subjects={subjects}
        packages={packages}
        isEn={isEn}
        handleConfirmSession={handleConfirmSession}
        handleCancelSession={handleCancelSession}
        setStudentModal={setStudentModal}
        setSessionModal={setSessionModal}
        setEnrollmentModal={setEnrollmentModal}
        setTeacherModal={setTeacherModal}
      />

      {/* 7. Inline Modals When Triggered Directly From Dashboard (z-50) */}
      <DashboardModals
        enableSubjects={enableSubjects}
        students={students}
        teachers={teachers}
        subjects={subjects}
        packages={packages}
        enrollments={enrollments}
        customers={customers}
        customerResults={customerResults}
        searchCustomers={searchCustomers}
        studentModal={studentModal}
        setStudentModal={setStudentModal}
        sessionModal={sessionModal}
        setSessionModal={setSessionModal}
        enrollmentModal={enrollmentModal}
        setEnrollmentModal={setEnrollmentModal}
        teacherModal={teacherModal}
        setTeacherModal={setTeacherModal}
        handleSaveStudent={handleSaveStudent}
        handleSaveTeacher={handleSaveTeacher}
        handleSaveSession={handleSaveSession}
        handleSaveEnrollment={handleSaveEnrollment}
      />
    </div>
  );
};
