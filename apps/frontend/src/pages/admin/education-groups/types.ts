// Shared types for the Education Groups admin page.
// Extracted verbatim from EducationGroupsPage.tsx.

export interface GroupScheduleSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room?: string;
}

export interface BranchClassroom {
  id: string;
  name: string;
  capacity?: number;
  type?: string;
  isActive?: boolean;
}

export interface BranchWithClassrooms {
  id: string;
  name: string;
  classrooms?: BranchClassroom[];
}

export interface EducationGroup {
  id: string;
  name: string;
  code?: string | null;
  subjectId: string;
  subjectName?: string;
  teacherId?: string | null;
  teacherName?: string | null;
  teacherPhone?: string | null;
  level?: string | null;
  branchId?: string | null;
  ageFrom?: number | null;
  ageTo?: number | null;
  capacity: number;
  totalMembers: number;
  activeMembers: number;
  waitingMembers: number;
  feeType?: "MONTHLY" | "FULL_COURSE";
  feeAmount?: number;
  teacherRateType?: "PERCENTAGE" | "FIXED_PER_SESSION" | "PER_STUDENT";
  teacherRateValue?: number;
  scheduleDays: string[];
  scheduleSlots?: GroupScheduleSlot[];
  startTime?: string | null;
  endTime?: string | null;
  room?: string | null;
  classroomId?: string | null;
  status: "OPEN" | "FULL" | "IN_PROGRESS" | "COMPLETED" | "ARCHIVED";
  startDate?: string | null;
  endDate?: string | null;
  autoGenerateSessions?: boolean;
  notes?: string | null;
  createdAt?: string;
  isFull?: boolean;
}

export interface GroupMember {
  id: string;
  studentId: string;
  studentName: string;
  studentCode?: string;
  studentPhone?: string;
  guardianName?: string;
  guardianPhone?: string;
  status: "ACTIVE" | "WAITING_LIST" | "TRANSFERRED" | "DROPPED";
  paymentStatus: "PAID" | "PARTIAL" | "PENDING" | "OVERDUE";
  amountPaid: number;
  joinedAt: string;
  nextRenewalDate?: string | null;
  notes?: string;
}

export interface GroupSessionItem {
  id: string;
  sessionDate: string;
  topic?: string;
  homework?: string;
  status?: string;
  presentCount: number;
  absentCount: number;
  totalCount: number;
  notes?: string;
}

export interface GroupDetails {
  members: GroupMember[];
  sessions: GroupSessionItem[];
}

export interface CollectionBoardSummary {
  totals: { expectedMonthly: number; collectedThisMonth: number; dueMembers: number; groupsNeedingFollowUp: number };
  groups: Array<{
    groupId: string; name: string; feeAmount: number; activeMembers: number;
    coveredMembers: number; dueMembers: number; expectedMonthly: number; collectedThisMonth: number;
  }>;
}
