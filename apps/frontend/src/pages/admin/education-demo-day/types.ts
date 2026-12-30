import type { CampAgePrice } from "../../../utils/campPrice";

// Demo Day events, attendees, registrations, and auto lead distribution types
export type DemoDayEventType = "DEMO" | "WEBINAR" | "CAMP";
export type AttendanceMarkStatus = "ATTENDED" | "ABSENT";

export interface AttendanceMarkItem {
  attendeeId: string;
  status: AttendanceMarkStatus;
}

export interface MarkDemoDayAttendanceResult {
  updated: number;
  remaining: number;
  completed: boolean;
}

export interface DemoDayEvent {
  id: string;
  companyId: string;
  title: string;
  description?: string | null;
  subjectId?: string | null;
  teacherId?: string | null;
  scheduledAt: string;
  durationMinutes: number;
  locationType: "ONLINE" | "OFFLINE";
  eventType?: DemoDayEventType | null;
  price?: number | null;
  /** Camp prices by age, from the packages of the linked subject. */
  agePrices?: CampAgePrice[] | null;
  meetingLink?: string | null;
  room?: string | null;
  branchId?: string | null;
  classroomId?: string | null;
  googleMapsUrl?: string | null;
  branchName?: string | null;
  branchAddress?: string | null;
  branchCity?: string | null;
  branchPhone?: string | null;
  branchGoogleMapsUrl?: string | null;
  capacity: number;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  notes?: string | null;
  createdAt?: string;
  subjectName?: string | null;
  teacherName?: string | null;
  totalAttendees?: number;
  attendedCount?: number;
  convertedCount?: number;
  unmarkedCount?: number;
}

export interface DemoDayAttendee {
  id: string;
  companyId: string;
  demoDayId: string;
  customerId?: string | null;
  studentName: string;
  guardianName?: string | null;
  phone: string;
  phone2?: string | null;
  email?: string | null;
  age?: number | null;
  grade?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  branch?: { id: string; name: string } | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  assignedAt?: string | null;
  studentCode?: string | null;
  attendanceStatus: "REGISTERED" | "CONFIRMED" | "ATTENDED" | "ABSENT" | "NO_SHOW" | "CANCELLED";
  conversionStatus: "PENDING" | "CONVERTED" | "NOT_INTERESTED" | "FOLLOW_UP";
  convertedStudentId?: string | null;
  notes?: string | null;
  registeredByType?: "SELF" | "EMPLOYEE" | "IMPORT" | "API" | string | null;
  registeredByUserId?: string | null;
  registeredByName?: string | null;
  sourceChannel?: "WHATSAPP" | "FACEBOOK" | "INSTAGRAM" | "MESSENGER" | "WEBSITE" | "PHONE" | "WALK_IN" | "REFERRAL" | "OTHER" | string | null;
  sourceRaw?: string | null;
  campaignName?: string | null;
  adRef?: string | null;
  postRef?: string | null;
  landingUrl?: string | null;
  createdAt: string;
  leadStage?: string | null;
  leadPriority?: string | null;
  leadSource?: string | null;
  /// آخر محادثة للعميل (لينك «مصدر الحجز» → المحادثة)
  conversationId?: string | null;
  conversationChannel?: string | null;
}

export interface DemoDayStats {
  totalEvents: number;
  upcomingEvents: number;
  totalAttendees: number;
  attendedCount: number;
  convertedCount: number;
  conversionRate: number;
}

export interface DemoDayAttendeeFilters {
  search: string;
  attendance: string;
  lead: string;
  channel: string;
  registrar: string;
  branchName: string;
  /** Registration day key (`YYYY-MM-DD`) */
  day?: string;
}

export type RegistrationKind = "DEMO_REQUEST" | "DEMO_BOOKING" | "ENROLLMENT";

export type RegistrationFollowUpStatus =
  | "NEW"
  | "PHONE_CONFIRMED"
  | "ATTENDED"
  | "NO_SHOW"
  | "CANCELLED";

export interface UnifiedRegistrationItem {
  id: string;
  rowKey: string;
  kind: RegistrationKind;
  studentName: string;
  guardianName: string;
  phone: string;
  age?: number | null;
  grade?: string;
  programName: string;
  programGroup: string;
  subjectName?: string;
  packageName?: string;
  demoDayId?: string | null;
  demoDayTitle?: string | null;
  scheduledAt?: string | null;
  locationType?: string;
  branchId?: string | null;
  branchName?: string;
  followUpStatus: RegistrationFollowUpStatus;
  rawStatus?: string;
  paymentStatus?: string | null;
  amountPaid?: number | null;
  finalAmount?: number | null;
  notes?: string;
  sourceChannel?: string;
  registeredByName?: string;
  conversationId?: string | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  assignedAt?: string | null;
  createdAt: string;
}

export type DemoLeadDistributionStrategy = "ROUND_ROBIN" | "LEAST_LOAD" | "BRANCH_ROUND_ROBIN";

export interface DemoLeadDistributionStaff {
  id: string;
  name: string;
  email?: string | null;
  role: string;
  activeLoad: number;
}

export interface DemoLeadDistributionSettings {
  enabled: boolean;
  strategy: DemoLeadDistributionStrategy;
  assigneeUserIds: string[];
  branchAssignees: Record<string, string[]>;
  notifyAssignee: boolean;
  syncCustomerOwner: boolean;
  lastAssignedUserId?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface DemoLeadDistributionResponse {
  config: DemoLeadDistributionSettings;
  staff: DemoLeadDistributionStaff[];
  strategies: DemoLeadDistributionStrategy[];
  unassignedCount: number;
}

export interface UnifiedRegistrationsCounts {
  total: number;
  allRecords: number;
  demoRequests: number;
  demoBookings: number;
  enrollments: number;
  byStatus: Record<RegistrationFollowUpStatus, number>;
  upcomingDemoDaysCount: number;
  assignedRequestsCount: number;
}

export interface UnifiedRegistrationsProgram {
  name: string;
  kind: RegistrationKind;
  count: number;
}

export interface UnifiedRegistrationsResponse {
  items: UnifiedRegistrationItem[];
  totalFiltered: number;
  counts: UnifiedRegistrationsCounts;
  programs: UnifiedRegistrationsProgram[];
}
