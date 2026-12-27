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
import { UserPlus, Layers, CalendarPlus } from "lucide-react";
import { useDashboardData } from "./dashboard/useDashboardData";
import { DashboardKpiStrip } from "./dashboard/DashboardKpiStrip";
import { DashboardTodaySessions } from "./dashboard/DashboardTodaySessions";
import { DashboardActionList, type DashboardAction } from "./dashboard/DashboardActionList";
import { formatMoney } from "./dashboard/dashboardFormat";
import { DashboardDrawerHost } from "./dashboard/DashboardDrawerHost";
import { DashboardModals } from "./dashboard/DashboardModals";
import { EducationPageHeader } from "./EducationPageHeader";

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
    finance,
    todaySessions,
    lowHoursEnrollments,
    unassignedEnrollments,
    overdueSessions,
  } = useDashboardData({ sessions, enrollments });

  const currency = isEn ? "EGP" : "ج.م";
  const actions: DashboardAction[] = [
    overdueSessions.length > 0 && {
      key: "unconfirmed",
      value: String(overdueSessions.length),
      label: isEn ? "Past sessions not confirmed yet" : "حصص عدّى ميعادها ولسه ما اتأكدتش",
      to: "/admin/education/sessions",
      tone: "danger" as const,
    },
    finance && finance.overdue > 0 && {
      key: "overdue",
      value: formatMoney(finance.overdue),
      unit: currency,
      label: isEn ? "Overdue installments to collect" : "أقساط متأخرة محتاجة تتحصّل",
      to: "/admin/education/payments?tab=dues",
      tone: "danger" as const,
    },
    finance && finance.pendingTopups > 0 && {
      key: "topups",
      value: String(finance.pendingTopups),
      label: isEn ? "Wallet top-ups waiting for review" : "طلبات شحن محفظة مستنية مراجعة",
      to: "/admin/education/payments?tab=topups",
      tone: "warning" as const,
    },
    lowHoursEnrollments.length > 0 && {
      key: "low-hours",
      value: String(lowHoursEnrollments.length),
      label: isEn ? "Subscriptions with 2 hours or less left" : "اشتراكات فاضل فيها ساعتين أو أقل",
      to: "/admin/education/enrollments",
      tone: "warning" as const,
    },
    unassignedEnrollments.length > 0 && {
      key: "no-teacher",
      value: String(unassignedEnrollments.length),
      label: isEn ? "Subscriptions without a teacher" : "اشتراكات من غير مدرس",
      to: "/admin/education/enrollments",
    },
  ].filter(Boolean) as DashboardAction[];

  const button =
    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1";

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EducationPageHeader
        title={isEn ? "Dashboard" : "لوحة التحكم"}
        actions={
          <>
            {setStudentModal ? (
              <button type="button" onClick={() => setStudentModal({})} className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}>
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? "New student" : "تسجيل طالب"}
              </button>
            ) : null}
            {setEnrollmentModal ? (
              <button type="button" onClick={() => setEnrollmentModal({})} className={`${button} border border-border/70 text-foreground hover:bg-muted`}>
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? "New subscription" : "اشتراك جديد"}
              </button>
            ) : null}
            {setSessionModal ? (
              <button type="button" onClick={() => setSessionModal({})} className={`${button} border border-border/70 text-foreground hover:bg-muted`}>
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? "Schedule session" : "جدولة حصة"}
              </button>
            ) : null}
          </>
        }
      />

      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <DashboardKpiStrip
          isEn={isEn}
          todayCount={todaySessions.length}
          todayConfirmed={todaySessions.filter((s) => s.status === "CONFIRMED" || s.status === "COMPLETED").length}
          activeEnrollments={stats.activeEnrollments}
          finance={finance}
        />
        <div className="grid border-t border-border/70 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <DashboardTodaySessions
            isEn={isEn}
            sessions={todaySessions}
            onOpen={(id) => setActiveDrawer({ type: "session", id })}
            onSchedule={setSessionModal ? () => setSessionModal({}) : undefined}
          />
          <div className="border-t border-border/70 lg:border-s lg:border-t-0">
            <DashboardActionList isEn={isEn} actions={actions} />
          </div>
        </div>
      </section>

      {/* Session/student details open in the side drawer */}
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

      {/* Forms opened from the header buttons */}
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
