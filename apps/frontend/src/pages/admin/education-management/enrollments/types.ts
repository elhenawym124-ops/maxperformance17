import type {
  EducationEnrollment,
  EducationStudent,
  EducationPackage,
  EducationTeacher,
  EducationSubject,
} from "../types";

export interface EducationEnrollmentsTabProps {
  enrollments: EducationEnrollment[];
  students: EducationStudent[];
  packages: EducationPackage[];
  teachers: EducationTeacher[];
  groups?: Array<{
    id: string;
    name: string;
    teacherId?: string | null;
    teacherName?: string | null;
    subjectId?: string;
    branchId?: string | null;
    capacity?: number;
    activeMembers?: number;
  }>;
  subjects: EducationSubject[];
  enableSubjects?: boolean;
  enrollmentModal: Partial<EducationEnrollment> | null | undefined;
  setEnrollmentModal: (
    e: Partial<EducationEnrollment> | null | undefined
  ) => void;
  handleSaveEnrollment: (d: Partial<EducationEnrollment>) => Promise<void>;
  handleDeleteEnrollment: (id: string) => Promise<void>;
  handleSaveStudent?: (d: Partial<EducationStudent>) => Promise<EducationStudent | null>;
  onRefresh?: () => void;
}

export type EnrollmentActivationFilter = "active" | "inactive" | "all";

export interface RenewalSummary {
  renewals: number;
  amount: number;
  mrr: number;
  expiringIn7Days: number;
  activeWithoutExpiry: number;
}
