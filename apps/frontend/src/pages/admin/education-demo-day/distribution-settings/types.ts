export type DistributionStrategy =
  | "ROUND_ROBIN"
  | "LEAST_LOAD"
  | "BRANCH_ROUND_ROBIN"
  | "WEIGHTED"
  | "QUOTA_BATCH"
  | "RULE_BASED";

export type FallbackMode = "UNASSIGNED_ALERT" | "GENERAL_POOL" | "SUPERVISOR";

export interface WorkingHoursConfig {
  enabled: boolean;
  timezone: string;
  days: string[];
  start: string;
  end: string;
}

export interface CallCycleConfig {
  maxCallsNoAnswer: number;
  intervalMinutes: number;
  requireCancelReason: boolean;
}

export interface SlaConfig {
  enabled: boolean;
  enabledAt?: string | null;
  firstContactMinutes: number;
  autoReassignMinutes: number;
  maxAutoReassigns: number;
  notifySupervisorOnBreach: boolean;
}

export interface RuleMatch {
  branchIds: string[];
  locationTypes: string[];
  sourceChannels: string[];
  ageMin: number | null;
  ageMax: number | null;
}

export interface DistributionRule {
  id: string;
  name: string;
  priority: number;
  enabled: boolean;
  match: RuleMatch;
  strategy: DistributionStrategy | null;
  assigneeUserIds: string[];
  maxOpenLeads: number;
  dailyCap: number;
}

export interface DistributionConfig {
  enabled: boolean;
  strategy: DistributionStrategy;
  eligibleRoles: string[];
  assigneeUserIds: string[];
  branchAssignees: Record<string, string[]>;
  notifyAssignee: boolean;
  syncCustomerOwner: boolean;
  maxOpenLeads: number;
  dailyCap: number;
  memberDailyQuotas: Record<string, number>;
  memberWeights: Record<string, number>;
  stickyOwnerEnabled: boolean;
  stickyOwnerDays: number;
  respectOnlineStatus: boolean;
  respectHrShifts: boolean;
  workingHours: WorkingHoursConfig;
  fallbackMode: FallbackMode;
  supervisorUserIds: string[];
  rules: DistributionRule[];
  callCycle: CallCycleConfig;
  sla: SlaConfig;
}

export interface StaffMember {
  id: string;
  name: string;
  email?: string | null;
  role?: string | null;
  activeLoad?: number;
  dailyAssignedCount?: number;
  availability?: string | null;
  timezone?: string | null;
  online?: boolean;
}

export interface DistributionSettingsResponse {
  config: DistributionConfig;
  staff: StaffMember[];
  strategies: DistributionStrategy[];
  unassignedCount: number;
}

export interface BranchOption {
  id: string;
  name: string;
}

export interface SimulationLeadPayload {
  kind?: "DEMO_REQUEST" | "DEMO_BOOKING";
  branchId?: string | null;
  locationPreference?: string | null;
  locationType?: string | null;
  sourceChannel?: string | null;
  age?: number | null;
  phone?: string | null;
}

export interface SimulationDiagnostic {
  id: string;
  name: string;
  role?: string | null;
  activeLoad?: number;
  dailyAssignedCount?: number;
  online?: boolean;
  availability?: string | null;
  eligible?: boolean;
  excludedReason?: string | null;
  reason?: string | null;
  selected?: boolean;
  inPool?: boolean;
}

export interface SimulationResult {
  assigned: boolean;
  assignedToId?: string | null;
  assignedToName?: string | null;
  winner?: {
    id: string;
    name: string;
    role?: string | null;
    activeLoad?: number;
    dailyAssignedCount?: number;
  } | null;
  strategy?: DistributionStrategy | string | null;
  ruleName?: string | null;
  ruleId?: string | null;
  fallback?: FallbackMode | string | null;
  reason?: string | null;
  staff?: SimulationDiagnostic[];
  diagnostics?: SimulationDiagnostic[];
}

export type ValidationErrors = Record<string, string>;
