// Thin facade over services/educationDemoLeads/* — keeps the public API unchanged.
const constants = require('./educationDemoLeads/constants');
const time = require('./educationDemoLeads/time');
const leads = require('./educationDemoLeads/leads');
const staff = require('./educationDemoLeads/staff');
const config = require('./educationDemoLeads/config');
const eligibility = require('./educationDemoLeads/eligibility');
const picking = require('./educationDemoLeads/picking');
const assignments = require('./educationDemoLeads/assignments');
const autoAssign = require('./educationDemoLeads/autoAssign');
const distribute = require('./educationDemoLeads/distribute');
const simulate = require('./educationDemoLeads/simulate');
const bulkAssign = require('./educationDemoLeads/bulkAssign');
const rebalance = require('./educationDemoLeads/rebalance');
const callCycle = require('./educationDemoLeads/callCycle');
const queue = require('./educationDemoLeads/queue');
const reports = require('./educationDemoLeads/reports');

module.exports = {
  STRATEGIES: constants.STRATEGIES,
  FALLBACK_MODES: constants.FALLBACK_MODES,
  DEFAULT_CONFIG: constants.DEFAULT_CONFIG,
  MAX_BULK_ASSIGN: constants.MAX_BULK_ASSIGN,
  normalizeConfig: config.normalizeConfig,
  listEligibleStaff: staff.listEligibleStaff,
  getDistributionConfig: config.getDistributionConfig,
  updateDistributionConfig: config.updateDistributionConfig,
  pickNextCandidate: picking.pickNextCandidate,
  applyAssignmentToRecord: assignments.applyAssignmentToRecord,
  autoAssignDemoLead: autoAssign.autoAssignDemoLead,
  distributeUnassignedLeads: distribute.distributeUnassignedLeads,
  simulateDistribution: simulate.simulateDistribution,
  bulkAssignLeads: bulkAssign.bulkAssignLeads,
  rebalanceAgentLeads: rebalance.rebalanceAgentLeads,
  normalizeStrategy: config.normalizeStrategy,
  normalizeFallbackMode: config.normalizeFallbackMode,
  selectMatchingRule: eligibility.selectMatchingRule,
  matchesRule: eligibility.matchesRule,
  isWithinWorkingHours: time.isWithinWorkingHours,
  getDayStartInTimeZone: time.getDayStartInTimeZone,
  findStickyOwner: leads.findStickyOwner,
  applyPointerUpdate: leads.applyPointerUpdate,
  logLeadCall: callCycle.logLeadCall,
  confirmLead: callCycle.confirmLead,
  cancelLead: callCycle.cancelLead,
  getConfirmationQueue: queue.getConfirmationQueue,
  getLeadHistory: queue.getLeadHistory,
  getWorkload: reports.getWorkload,
  getConfirmationStats: reports.getConfirmationStats,
};
