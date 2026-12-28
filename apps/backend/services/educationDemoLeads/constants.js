// Shared constants and defaults for Demo Day lead distribution.

const STRATEGIES = Object.freeze([
  'ROUND_ROBIN',
  'LEAST_LOAD',
  'BRANCH_ROUND_ROBIN',
  'WEIGHTED',
  'QUOTA_BATCH',
  'RULE_BASED',
]);
const FALLBACK_MODES = Object.freeze(['UNASSIGNED_ALERT', 'GENERAL_POOL', 'SUPERVISOR']);
const EXCLUDED_STAFF_ROLES = new Set(['STUDENT', 'CUSTOMER', 'COURIER', 'SHIPPING_CLIENT']);
const SUPERVISOR_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'SUPERVISOR']);
const MAX_BULK_ASSIGN = 100;
const DEFAULT_TIMEZONE = 'Africa/Cairo';

const DEFAULT_WORKING_HOURS = Object.freeze({
  enabled: false,
  timezone: DEFAULT_TIMEZONE,
  days: [],
  start: '09:00',
  end: '18:00',
});

const DEFAULT_CALL_CYCLE = Object.freeze({
  maxCallsNoAnswer: 3,
  intervalMinutes: 30,
  requireCancelReason: false,
});

const DEFAULT_SLA = Object.freeze({
  enabled: false,
  enabledAt: null,
  firstContactMinutes: 15,
  autoReassignMinutes: 30,
  maxAutoReassigns: 2,
  notifySupervisorOnBreach: true,
});

const DEFAULT_CONFIG = Object.freeze({
  enabled: false,
  confirmationQueueEnabled: false,
  strategy: 'ROUND_ROBIN',
  eligibleRoles: [],
  assigneeUserIds: [],
  branchAssignees: {},
  notifyAssignee: true,
  syncCustomerOwner: true,
  maxOpenLeads: 0,
  dailyCap: 0,
  memberDailyQuotas: {},
  memberWeights: {},
  stickyOwnerEnabled: false,
  stickyOwnerDays: 60,
  respectOnlineStatus: false,
  respectHrShifts: false,
  workingHours: DEFAULT_WORKING_HOURS,
  fallbackMode: 'UNASSIGNED_ALERT',
  supervisorUserIds: [],
  rules: [],
  callCycle: DEFAULT_CALL_CYCLE,
  sla: DEFAULT_SLA,
  lastAssignedUserId: null,
  lastAssignedByBranch: {},
  lastAssignedByRule: {},
  updatedAt: null,
  updatedBy: null,
});

module.exports = {
  STRATEGIES,
  FALLBACK_MODES,
  EXCLUDED_STAFF_ROLES,
  SUPERVISOR_ROLES,
  MAX_BULK_ASSIGN,
  DEFAULT_TIMEZONE,
  DEFAULT_WORKING_HOURS,
  DEFAULT_CALL_CYCLE,
  DEFAULT_SLA,
  DEFAULT_CONFIG,
};
