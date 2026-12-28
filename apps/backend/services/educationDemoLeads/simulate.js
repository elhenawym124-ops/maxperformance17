// Read-only dry run of the distribution engine.
const sharedDatabase = require('../sharedDatabase');
const { getDistributionConfig } = require('./config');
const { listEligibleStaff, enrichStaffAvailability } = require('./staff');
const { resolveCandidateForLead } = require('./picking');
const { normalizeKind, loadLeadRecord } = require('./leads');

async function simulateDistribution(companyId, sampleLead = {}, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const [config, staffList] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    listEligibleStaff(companyId, prisma, { ensureTables: false }),
  ]);
  const now = sampleLead && sampleLead.now ? new Date(sampleLead.now) : new Date();
  let lead = {
    kind: normalizeKind(sampleLead.kind),
    recordId: sampleLead.recordId || sampleLead.id || null,
    customerId: sampleLead.customerId || null,
    branchId: sampleLead.branchId || null,
    studentName: sampleLead.studentName || '',
    phone: sampleLead.phone || '',
    locationPreference: sampleLead.locationPreference || sampleLead.locationType || null,
    locationType: sampleLead.locationType || sampleLead.locationPreference || null,
    sourceChannel: sampleLead.sourceChannel || null,
    age: sampleLead.age ?? null,
    assignedToId: null,
  };

  if (lead.recordId && (!lead.phone || lead.branchId === null || lead.locationPreference === null)) {
    const row = await loadLeadRecord(prisma, companyId, lead.kind, lead.recordId);
    if (row) {
      lead = {
        ...lead,
        branchId: lead.branchId || row.branchId || null,
        phone: lead.phone || row.phone || '',
        studentName: lead.studentName || row.studentName || '',
        customerId: lead.customerId || row.customerId || null,
        locationPreference: lead.locationPreference || row.locationPreference || row.locationType || null,
        locationType: lead.locationType || row.locationType || row.locationPreference || null,
        sourceChannel: lead.sourceChannel || row.sourceChannel || null,
        age: lead.age ?? row.age ?? null,
      };
    }
  }

  await enrichStaffAvailability({ prisma, companyId, staffList, config, now, lead });
  const excludeUserIds = Array.isArray(sampleLead.excludeUserIds) ? sampleLead.excludeUserIds : [];
  const result = await resolveCandidateForLead({
    prisma,
    companyId,
    config,
    staffList,
    lead,
    branchId: lead.branchId,
    now,
    excludeUserIds,
  });

  const diagnostics = (result.diagnostics || result.primaryDiagnostics || []).map((row) => {
    const isWinner = Boolean(result.candidate && row.id === result.candidate.id);
    return {
      ...row,
      selected: isWinner,
      eligible: isWinner ? true : row.eligible,
      excludedReason: isWinner ? null : row.excludedReason,
      reason: isWinner ? null : row.reason,
    };
  });

  return {
    assigned: Boolean(result.candidate),
    assignedToId: result.candidate?.id || null,
    assignedToName: result.candidate?.name || null,
    winner: result.candidate
      ? {
          id: result.candidate.id,
          name: result.candidate.name,
          role: result.candidate.role || null,
          activeLoad: Number(result.candidate.activeLoad || 0),
          dailyAssignedCount: Number(result.candidate.dailyAssignedCount || 0),
        }
      : null,
    strategy: result.strategy || config.strategy,
    ruleName: result.ruleName || null,
    ruleId: result.ruleId || null,
    fallback: result.fallback || null,
    reason: result.candidate ? 'assigned' : (result.reason || 'no_candidates'),
    lead,
    staff: diagnostics,
    diagnostics,
    candidates: diagnostics,
  };
}


module.exports = { simulateDistribution };
