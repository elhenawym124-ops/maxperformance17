const sharedDatabase = require('./sharedDatabase');
const { ensureTablesExist } = require('./educationDemoDayService');
const notificationService = require('./notificationService');

const STRATEGIES = Object.freeze(['ROUND_ROBIN', 'LEAST_LOAD', 'BRANCH_ROUND_ROBIN']);
const EXCLUDED_STAFF_ROLES = new Set(['STUDENT', 'CUSTOMER', 'COURIER', 'SHIPPING_CLIENT']);

const DEFAULT_CONFIG = Object.freeze({
  enabled: false,
  strategy: 'ROUND_ROBIN',
  assigneeUserIds: [],
  branchAssignees: {},
  notifyAssignee: true,
  syncCustomerOwner: true,
  lastAssignedUserId: null,
  lastAssignedByBranch: {},
  updatedAt: null,
  updatedBy: null,
});

function parseCompanySettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeStrategy(value) {
  const upper = String(value || '').trim().toUpperCase();
  return STRATEGIES.includes(upper) ? upper : 'ROUND_ROBIN';
}

function normalizeConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const assigneeUserIds = Array.isArray(cfg.assigneeUserIds)
    ? Array.from(new Set(cfg.assigneeUserIds.map((id) => String(id || '').trim()).filter(Boolean)))
    : [];

  const branchAssignees = {};
  if (cfg.branchAssignees && typeof cfg.branchAssignees === 'object' && !Array.isArray(cfg.branchAssignees)) {
    for (const [branchId, list] of Object.entries(cfg.branchAssignees)) {
      const cleanBranch = String(branchId || '').trim();
      if (!cleanBranch || !Array.isArray(list)) continue;
      const cleanList = Array.from(new Set(list.map((id) => String(id || '').trim()).filter(Boolean)));
      if (cleanList.length) branchAssignees[cleanBranch] = cleanList;
    }
  }

  const lastAssignedByBranch = {};
  if (cfg.lastAssignedByBranch && typeof cfg.lastAssignedByBranch === 'object' && !Array.isArray(cfg.lastAssignedByBranch)) {
    for (const [branchId, uid] of Object.entries(cfg.lastAssignedByBranch)) {
      const cleanBranch = String(branchId || '').trim();
      const cleanUid = String(uid || '').trim();
      if (cleanBranch && cleanUid) lastAssignedByBranch[cleanBranch] = cleanUid;
    }
  }

  return {
    enabled: Boolean(cfg.enabled),
    strategy: normalizeStrategy(cfg.strategy),
    assigneeUserIds,
    branchAssignees,
    notifyAssignee: cfg.notifyAssignee !== false,
    syncCustomerOwner: cfg.syncCustomerOwner !== false,
    lastAssignedUserId: cfg.lastAssignedUserId ? String(cfg.lastAssignedUserId).trim() : null,
    lastAssignedByBranch,
    updatedAt: cfg.updatedAt || null,
    updatedBy: cfg.updatedBy || null,
  };
}

function formatUserDisplayName(user) {
  if (!user) return '';
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.email || 'موظف';
}

async function listEligibleStaff(companyId, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const byId = new Map();

  if (prisma.userCompany?.findMany) {
    const memberships = await prisma.userCompany.findMany({
      where: { companyId, isActive: true },
      select: {
        role: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    }).catch(() => []);

    for (const m of memberships || []) {
      const u = m?.user;
      if (!u || u.isActive === false) continue;
      const effectiveRole = String(m.role || u.role || 'AGENT').toUpperCase();
      if (EXCLUDED_STAFF_ROLES.has(effectiveRole)) continue;
      byId.set(u.id, {
        id: u.id,
        name: formatUserDisplayName(u),
        email: u.email || null,
        role: effectiveRole,
        activeLoad: 0,
      });
    }
  }

  if (prisma.user?.findMany) {
    const directUsers = await prisma.user.findMany({
      where: { companyId, isActive: true },
      select: { id: true, firstName: true, lastName: true, email: true, role: true },
    }).catch(() => []);

    for (const u of directUsers || []) {
      const role = String(u.role || 'AGENT').toUpperCase();
      if (EXCLUDED_STAFF_ROLES.has(role) || byId.has(u.id)) continue;
      byId.set(u.id, {
        id: u.id,
        name: formatUserDisplayName(u),
        email: u.email || null,
        role,
        activeLoad: 0,
      });
    }
  }

  if (byId.size > 0 && prisma.$queryRawUnsafe) {
    await ensureTablesExist(prisma);
    const loadRows = await prisma.$queryRawUnsafe(
      `SELECT "assignedToId" AS "userId", COUNT(*)::int AS cnt
       FROM (
         SELECT "assignedToId" FROM "education_demo_requests"
         WHERE "companyId" = $1
           AND "assignedToId" IS NOT NULL
           AND "assignedAttendeeId" IS NULL
           AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
         UNION ALL
         SELECT "assignedToId" FROM "education_demo_attendees"
         WHERE "companyId" = $1
           AND "assignedToId" IS NOT NULL
           AND COALESCE("attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
       ) sub
       GROUP BY "assignedToId"`,
      companyId
    ).catch(() => []);

    for (const row of loadRows || []) {
      const entry = byId.get(row.userId);
      if (entry) entry.activeLoad = Number(row.cnt || 0);
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

async function getDistributionConfig(companyId, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseCompanySettings(company?.settings);
  return normalizeConfig(settings.demoDayLeadDistribution || DEFAULT_CONFIG);
}

async function saveDistributionConfig(companyId, nextConfig, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseCompanySettings(company?.settings);
  const normalized = normalizeConfig(nextConfig);
  settings.demoDayLeadDistribution = normalized;
  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(settings) },
  });
  return normalized;
}

async function updateDistributionConfig(companyId, patch = {}, actor = null, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const [current, staff] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    listEligibleStaff(companyId, prisma),
  ]);
  const validStaffIds = new Set(staff.map((s) => s.id));

  const next = { ...current };
  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.strategy !== undefined) next.strategy = normalizeStrategy(patch.strategy);
  if (patch.notifyAssignee !== undefined) next.notifyAssignee = Boolean(patch.notifyAssignee);
  if (patch.syncCustomerOwner !== undefined) next.syncCustomerOwner = Boolean(patch.syncCustomerOwner);

  if (Array.isArray(patch.assigneeUserIds)) {
    next.assigneeUserIds = Array.from(
      new Set(patch.assigneeUserIds.map((id) => String(id || '').trim()).filter((id) => validStaffIds.has(id)))
    );
  }

  if (patch.branchAssignees && typeof patch.branchAssignees === 'object' && !Array.isArray(patch.branchAssignees)) {
    const cleanMap = {};
    for (const [branchId, list] of Object.entries(patch.branchAssignees)) {
      const cleanBranch = String(branchId || '').trim();
      if (!cleanBranch || !Array.isArray(list)) continue;
      const validList = Array.from(
        new Set(list.map((id) => String(id || '').trim()).filter((id) => validStaffIds.has(id)))
      );
      if (validList.length) cleanMap[cleanBranch] = validList;
    }
    next.branchAssignees = cleanMap;
  }

  next.updatedAt = new Date().toISOString();
  if (actor) {
    next.updatedBy = actor.name || actor.email || actor.id || null;
  }

  return saveDistributionConfig(companyId, next, prisma);
}

function pickNextCandidate({ config, staffList, branchId = null }) {
  const staffMap = new Map((staffList || []).map((s) => [s.id, s]));
  const branchPoolIds =
    config.strategy === 'BRANCH_ROUND_ROBIN' && branchId && Array.isArray(config.branchAssignees?.[branchId])
      ? config.branchAssignees[branchId]
      : null;

  const rawPoolIds = branchPoolIds && branchPoolIds.length > 0 ? branchPoolIds : config.assigneeUserIds;
  const candidates = (rawPoolIds || []).map((id) => staffMap.get(id)).filter(Boolean);
  if (candidates.length === 0) return null;

  const pointerKey = branchPoolIds && branchPoolIds.length > 0 ? branchId : null;
  const lastId = pointerKey ? config.lastAssignedByBranch?.[pointerKey] : config.lastAssignedUserId;
  const lastIdx = lastId ? candidates.findIndex((c) => c.id === lastId) : -1;
  const rotated = lastIdx >= 0
    ? [...candidates.slice(lastIdx + 1), ...candidates.slice(0, lastIdx + 1)]
    : candidates;

  if (config.strategy === 'LEAST_LOAD') {
    let best = rotated[0];
    for (const cand of rotated.slice(1)) {
      if ((cand.activeLoad || 0) < (best.activeLoad || 0)) {
        best = cand;
      }
    }
    return { candidate: best, pointerBranchId: pointerKey };
  }

  return { candidate: rotated[0], pointerBranchId: pointerKey };
}

async function notifyAssignedRep({ companyId, userId, studentName, phone, kind, recordId }) {
  try {
    if (notificationService?.createNotification) {
      const label = kind === 'DEMO_REQUEST' ? 'طلب ديمو داي (انتظار)' : 'حجز ديمو داي';
      await notificationService.createNotification({
        companyId,
        userId,
        type: 'EDUCATION_DEMO_LEAD_ASSIGNED',
        title: `ليد ديمو داي جديد مسند إليك: ${studentName}`,
        message: `تم إسناد ${label} للطالب ${studentName}${phone ? ` (${phone})` : ''} إليك للمتابعة والتأكيد.`,
        metadata: {
          kind,
          recordId,
          studentName,
          phone: phone || null,
          url: '/admin/education/demo-day?tab=registrations',
        },
        dedupeKey: `edu_demo_lead_assign_${kind}_${recordId}_${userId}`,
      });
    }
    try {
      const socketService = require('./socketService');
      if (socketService?.emitToCompany) {
        socketService.emitToCompany(companyId, 'education:demo-lead-assigned', {
          kind,
          recordId,
          assignedToId: userId,
        });
      }
    } catch (_) {}
  } catch (err) {
    console.warn('[DemoLeadDist] notify warn:', err.message);
  }
}

async function applyAssignmentToRecord({
  companyId,
  kind,
  recordId,
  customerId = null,
  assignee,
  syncCustomerOwner = true,
  notifyAssignee = true,
  studentName = '',
  phone = '',
  prismaClient = null,
}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const assignedToId = assignee ? assignee.id : null;
  const assignedToName = assignee ? assignee.name : null;

  if (kind === 'DEMO_REQUEST') {
    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_requests"
       SET "assignedToId" = $1,
           "assignedToName" = $2,
           "assignedAt" = CASE WHEN $1::text IS NOT NULL THEN NOW() ELSE NULL END,
           "updatedAt" = NOW()
       WHERE "id" = $3 AND "companyId" = $4`,
      assignedToId,
      assignedToName,
      recordId,
      companyId
    );
  } else if (kind === 'DEMO_BOOKING') {
    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_attendees"
       SET "assignedToId" = $1,
           "assignedToName" = $2,
           "assignedAt" = CASE WHEN $1::text IS NOT NULL THEN NOW() ELSE NULL END,
           "updatedAt" = NOW()
       WHERE "id" = $3 AND "companyId" = $4`,
      assignedToId,
      assignedToName,
      recordId,
      companyId
    );
  }

  if (assignedToId && syncCustomerOwner && customerId && prisma.customer?.updateMany) {
    await prisma.customer.updateMany({
      where: { id: customerId, companyId },
      data: { assignedToId },
    }).catch(() => {});
  }

  if (assignedToId && notifyAssignee) {
    await notifyAssignedRep({
      companyId,
      userId: assignedToId,
      studentName: studentName || 'طالب',
      phone,
      kind,
      recordId,
    });
  }

  return { assignedToId, assignedToName };
}

async function autoAssignDemoLead({
  companyId,
  kind,
  recordId,
  customerId = null,
  branchId = null,
  studentName = '',
  phone = '',
  force = false,
  prismaClient = null,
}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const [config, staffList] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    listEligibleStaff(companyId, prisma),
  ]);

  if (!force && !config.enabled) {
    return { assigned: false, reason: 'disabled' };
  }

  const pick = pickNextCandidate({ config, staffList, branchId });
  if (!pick) {
    return { assigned: false, reason: 'no_candidates' };
  }

  const { candidate, pointerBranchId } = pick;
  await applyAssignmentToRecord({
    companyId,
    kind,
    recordId,
    customerId,
    assignee: candidate,
    syncCustomerOwner: config.syncCustomerOwner,
    notifyAssignee: config.notifyAssignee,
    studentName,
    phone,
    prismaClient: prisma,
  });

  const nextConfig = {
    ...config,
    lastAssignedUserId: candidate.id,
    lastAssignedByBranch: pointerBranchId
      ? { ...(config.lastAssignedByBranch || {}), [pointerBranchId]: candidate.id }
      : config.lastAssignedByBranch,
  };
  await saveDistributionConfig(companyId, nextConfig, prisma).catch(() => {});

  return {
    assigned: true,
    assignedToId: candidate.id,
    assignedToName: candidate.name,
  };
}

async function distributeUnassignedLeads(companyId, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await ensureTablesExist(prisma);

  const [config, staffList] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    listEligibleStaff(companyId, prisma),
  ]);

  const hasAnyPool =
    (config.assigneeUserIds || []).length > 0 ||
    Object.values(config.branchAssignees || {}).some((list) => Array.isArray(list) && list.length > 0);
  if (!hasAnyPool) {
    return { distributedCount: 0, skippedCount: 0, reason: 'no_candidates' };
  }

  const [openRequests, openBookings] = await Promise.all([
    prisma.$queryRawUnsafe(
      `SELECT id, "customerId", "branchId", "studentName", phone
       FROM "education_demo_requests"
       WHERE "companyId" = $1
         AND "assignedAttendeeId" IS NULL
         AND "assignedToId" IS NULL
         AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
       ORDER BY "createdAt" ASC
       LIMIT 200`,
      companyId
    ).catch(() => []),
    prisma.$queryRawUnsafe(
      `SELECT a.id, a."customerId", COALESCE(a."branchId", d."branchId") AS "branchId", a."studentName", a.phone
       FROM "education_demo_attendees" a
       LEFT JOIN "education_demo_days" d ON d.id = a."demoDayId" AND d."companyId" = a."companyId"
       WHERE a."companyId" = $1
         AND a."assignedToId" IS NULL
         AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
       ORDER BY a."createdAt" ASC
       LIMIT 200`,
      companyId
    ).catch(() => []),
  ]);

  const queue = [
    ...(openRequests || []).map((r) => ({ ...r, kind: 'DEMO_REQUEST' })),
    ...(openBookings || []).map((b) => ({ ...b, kind: 'DEMO_BOOKING' })),
  ];

  let workingConfig = { ...config, lastAssignedByBranch: { ...(config.lastAssignedByBranch || {}) } };
  let distributedCount = 0;
  let skippedCount = 0;

  for (const item of queue) {
    const pick = pickNextCandidate({
      config: workingConfig,
      staffList,
      branchId: item.branchId || null,
    });
    if (!pick) {
      skippedCount += 1;
      continue;
    }

    const { candidate, pointerBranchId } = pick;
    await applyAssignmentToRecord({
      companyId,
      kind: item.kind,
      recordId: item.id,
      customerId: item.customerId || null,
      assignee: candidate,
      syncCustomerOwner: workingConfig.syncCustomerOwner,
      notifyAssignee: workingConfig.notifyAssignee,
      studentName: item.studentName,
      phone: item.phone,
      prismaClient: prisma,
    });

    candidate.activeLoad = (candidate.activeLoad || 0) + 1;
    workingConfig.lastAssignedUserId = candidate.id;
    if (pointerBranchId) {
      workingConfig.lastAssignedByBranch[pointerBranchId] = candidate.id;
    }
    distributedCount += 1;
  }

  if (distributedCount > 0) {
    await saveDistributionConfig(companyId, workingConfig, prisma).catch(() => {});
  }

  return { distributedCount, skippedCount };
}

module.exports = {
  STRATEGIES,
  DEFAULT_CONFIG,
  normalizeConfig,
  listEligibleStaff,
  getDistributionConfig,
  updateDistributionConfig,
  pickNextCandidate,
  applyAssignmentToRecord,
  autoAssignDemoLead,
  distributeUnassignedLeads,
};
