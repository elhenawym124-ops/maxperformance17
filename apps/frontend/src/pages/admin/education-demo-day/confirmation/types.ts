export type LeadKind = "DEMO_REQUEST" | "DEMO_BOOKING";

export type QueueBucket =
  | "ALL"
  | "UNASSIGNED"
  | "NEW"
  | "CALLBACK_DUE"
  | "SLA_BREACHED"
  | "NO_ANSWER"
  | "CONFIRMED";

export interface QueueItem {
  kind: LeadKind;
  id: string;
  studentName: string;
  guardianName: string | null;
  phone: string;
  age: number | null;
  branchId: string | null;
  branchName: string | null;
  locationType: string | null;
  sourceChannel: string | null;
  status: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  leadAssignedAt: string | null;
  firstContactAt: string | null;
  callAttempts: number;
  noAnswerCount: number;
  lastCallResult: string | null;
  lastCallAttemptAt: string | null;
  nextCallbackAt: string | null;
  nextAllowedNoAnswerAt: string | null;
  maxNoAnswerReached: boolean;
  slaBreached: boolean;
  confirmedAt: string | null;
  demoDayId: string | null;
  demoDayTitle: string | null;
  demoDayAt: string | null;
  conversationId: string | null;
  customerId: string | null;
  notes?: string | null;
  /** Open leads that share this phone: usually brothers and sisters. */
  samePhoneCount?: number;
  createdAt: string | null;
}

export interface QueueCounts {
  ALL: number;
  UNASSIGNED: number;
  NEW: number;
  CALLBACK_DUE: number;
  SLA_BREACHED: number;
  NO_ANSWER: number;
  CONFIRMED: number;
}

export interface CallCycleConfig {
  maxCallsNoAnswer: number;
  intervalMinutes: number;
  requireCancelReason: boolean;
}

export interface QueueResponse {
  items: QueueItem[];
  total: number;
  page: number;
  limit: number;
  counts: QueueCounts;
  callCycle: CallCycleConfig;
  isSupervisor: boolean;
}

export interface WorkloadEmployee {
  id: string;
  name: string;
  online: boolean;
  availability: string;
  openCount: number;
  todayConfirmedCount: number;
  slaBreachedCount: number;
  dailyAssignedCount: number;
  dailyCap: number;
  maxOpenLeads: number;
}

export interface WorkloadResponse {
  unassignedCount: number;
  employees: WorkloadEmployee[];
}

export interface ConfirmationStatsTotals {
  assigned: number;
  contacted: number;
  confirmed: number;
  converted: number;
  conversionRate: number;
  avgSpeedToLeadMinutes: number | null;
}

export interface ConfirmationStatsEmployee extends ConfirmationStatsTotals {
  userId: string;
  name: string;
}

export interface ConfirmationStatsResponse {
  range: {
    startDate: string;
    endDate: string;
  };
  totals: ConfirmationStatsTotals;
  employees: ConfirmationStatsEmployee[];
}

export interface CallLogEntry {
  id: string;
  kind: LeadKind;
  recordId: string;
  userId: string | null;
  userName: string | null;
  channel: string | null;
  result: string | null;
  durationSeconds: number | null;
  notes: string | null;
  nextCallbackAt: string | null;
  telephonySessionId: string | null;
  createdAt: string | null;
}

export interface AssignmentEntry {
  id: string;
  kind: LeadKind;
  recordId: string;
  fromUserId: string | null;
  toUserId: string | null;
  toUserName: string | null;
  assignedBy: string | null;
  strategy: string | null;
  ruleName: string | null;
  reason: string | null;
  isActive: boolean;
  assignedAt: string | null;
}

export interface LeadHistoryResponse {
  kind: LeadKind;
  id: string;
  requestId: string | null;
  lead: {
    id: string;
    studentName: string;
    guardianName: string | null;
    phone: string;
    assignedToId: string | null;
    assignedToName: string | null;
    status: string | null;
    customerId: string | null;
    conversationId: string | null;
    demoDayId: string | null;
    leadAssignedAt: string | null;
    firstContactAt: string | null;
    confirmedAt: string | null;
    confirmedBy: string | null;
    createdAt: string | null;
  };
  callLogs: CallLogEntry[];
  assignments: AssignmentEntry[];
}

export interface BranchOption {
  id: string;
  name: string;
}

export interface QueueFilters {
  bucket: QueueBucket;
  assignee: string;
  branchId: string;
  locationType: string;
  q: string;
  page: number;
}

export interface LeadActionHandlers {
  onNoAnswer: (lead: QueueItem) => void;
  onConfirm: (lead: QueueItem) => void;
  onOpenCallback: (lead: QueueItem) => void;
  onOpenCancel: (lead: QueueItem) => void;
  onOpenHistory: (lead: QueueItem) => void;
  onPlaceEvent: (lead: QueueItem) => void;
  onWhatsApp: (lead: QueueItem) => void;
  onAssignOwner: (lead: QueueItem, userId: string | null) => void;
  onCallStarted: (lead: QueueItem, sessionId: string) => void;
}

export interface OutcomePayload {
  type: "confirm" | "unreached" | "busy" | "callback" | "wrong_number" | "cancel";
  nextCallbackAt?: string;
  notes?: string | null;
}

export type AssignableKind = "DEMO_REQUEST" | "DEMO_BOOKING";

export type AssignTarget = Pick<QueueItem, "kind" | "id" | "studentName">;
