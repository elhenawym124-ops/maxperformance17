import React from "react";
import type {
  EducationSession,
  EducationEnrollment,
  EducationStudent,
  EducationTeacher,
  EducationSubject,
  EducationPackage,
  Customer,
} from "../types";
import { StudentModal } from "../StudentModal";
import { SessionModal } from "../SessionModal";
import { EnrollmentModal } from "../EnrollmentModal";
import { TeacherModal } from "../TeacherModal";

export interface DashboardModalsProps {
  enableSubjects: boolean;
  students: EducationStudent[];
  teachers: EducationTeacher[];
  subjects: EducationSubject[];
  packages: EducationPackage[];
  enrollments: EducationEnrollment[];
  customers: Customer[];
  customerResults: Customer[];
  searchCustomers?: (q: string) => Promise<void>;
  studentModal?: Partial<EducationStudent> | null;
  setStudentModal?: (s: Partial<EducationStudent> | null | undefined) => void;
  sessionModal?: Partial<EducationSession> | null;
  setSessionModal?: (s: Partial<EducationSession> | null | undefined) => void;
  enrollmentModal?: Partial<EducationEnrollment> | null;
  setEnrollmentModal?: (e: Partial<EducationEnrollment> | null | undefined) => void;
  teacherModal?: Partial<EducationTeacher> | null;
  setTeacherModal?: (t: Partial<EducationTeacher> | null | undefined) => void;
  handleSaveStudent?: (d: Partial<EducationStudent>) => Promise<EducationStudent | null | void>;
  handleSaveTeacher?: (d: Partial<EducationTeacher>) => Promise<void>;
  handleSaveSession?: (d: Partial<EducationSession>) => Promise<void>;
  handleSaveEnrollment?: (d: Partial<EducationEnrollment>) => Promise<void>;
}

export const DashboardModals: React.FC<DashboardModalsProps> = ({
  enableSubjects,
  students,
  teachers,
  subjects,
  packages,
  enrollments,
  customers,
  customerResults,
  searchCustomers = async () => {},
  studentModal,
  setStudentModal,
  sessionModal,
  setSessionModal,
  enrollmentModal,
  setEnrollmentModal,
  teacherModal,
  setTeacherModal,
  handleSaveStudent,
  handleSaveTeacher,
  handleSaveSession,
  handleSaveEnrollment,
}) => {
  return (
    <>
      {studentModal !== null && studentModal !== undefined && (
        <StudentModal
          key={studentModal?.id || "new"}
          student={studentModal}
          subjects={subjects || []}
          enableSubjects={enableSubjects}
          customers={customers}
          customerResults={customerResults}
          onCustomerSearch={searchCustomers}
          onClose={() => setStudentModal?.(null)}
          onSave={async (d) => {
            if (handleSaveStudent) await handleSaveStudent(d);
          }}
        />
      )}

      {sessionModal !== null && sessionModal !== undefined && (
        <SessionModal
          session={sessionModal}
          teachers={teachers}
          subjects={subjects}
          enrollments={enrollments}
          students={students}
          onClose={() => setSessionModal?.(null)}
          onSave={async (d) => {
            if (handleSaveSession) await handleSaveSession(d);
          }}
        />
      )}

      {enrollmentModal !== null && enrollmentModal !== undefined && (
        <EnrollmentModal
          enrollment={enrollmentModal}
          students={students}
          packages={packages}
          teachers={teachers}
          subjects={subjects}
          enableSubjects={enableSubjects}
          onClose={() => setEnrollmentModal?.(null)}
          onSave={async (d) => {
            if (handleSaveEnrollment) await handleSaveEnrollment(d);
          }}
          onAddNewStudent={async (stData) => {
            if (!handleSaveStudent) return null;
            return (await handleSaveStudent(stData)) ?? null;
          }}
        />
      )}

      {teacherModal !== null && teacherModal !== undefined && (
        <TeacherModal
          teacher={teacherModal}
          subjects={subjects}
          enableSubjects={enableSubjects}
          onClose={() => setTeacherModal?.(null)}
          onSave={async (d) => {
            if (handleSaveTeacher) await handleSaveTeacher(d);
          }}
        />
      )}
    </>
  );
};
