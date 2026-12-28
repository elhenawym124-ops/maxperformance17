// Agent tools for Demo Day lead workload and assignment (dashboard supervisors only).
const sharedDatabase = require('../sharedDatabase');
const { resolveActor, createHttpError } = require('./access');
const { roleInCompany } = require('../../utils/merchantAccountScope');
const { getDistributionConfig } = require('./config');
const { chosenTeamIds } = require('./eligibility');
const { getConfirmationQueue } = require('./queue');
const { getWorkload } = require('./reports');
const { listEligibleStaff } = require('./staff');
const { rebalanceAgentLeads } = require('./rebalance');
const { bulkAssignLeads } = require('./bulkAssign');
const { distributeUnassignedLeads, hasDistributionPool } = require('./distribute');
const { logEducationEvent } = require('../educationAuditService');
const { MAX_BULK_ASSIGN } = require('./constants');

const SUPERVISOR_ONLY_MESSAGE = 'توزيع الليدز وعرض أرقام الفريق للمشرف بس';

async function requireSupervisor(prisma, companyId, userId) {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId) {
    throw createHttpError(403, 'العملية دي للمشرف من حسابه بس', 'SIGN_IN_REQUIRED');
  }
  if (!companyId) throw createHttpError(400, 'معرف الشركة مطلوب', 'COMPANY_REQUIRED');

  const user = await prisma.user.findUnique({
    where: { id: cleanUserId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      companyId: true,
      isActive: true,
    },
  });
  if (!user || user.isActive === false) {
    throw createHttpError(403, SUPERVISOR_ONLY_MESSAGE, 'NOT_SUPERVISOR');
  }

  let effectiveRole = String(user.role || '').toUpperCase();
  if (effectiveRole !== 'SUPER_ADMIN') {
    const membership = await prisma.userCompany.findUnique({
      where: { userId_companyId: { userId: user.id, companyId } },
      select: { role: true, isActive: true, roleId: true, roleRef: { select: { key: true } } },
    });
    if (!membership || membership.isActive === false) {
      throw createHttpError(403, SUPERVISOR_ONLY_MESSAGE, 'NOT_SUPERVISOR');
    }
    let roleKey = membership.roleRef?.key || membership.role || effectiveRole;
    if (!membership.roleRef?.key && membership.roleId && prisma.role?.findUnique) {
      try {
        const roleRow = await prisma.role.findUnique({ where: { id: membership.roleId }, select: { key: true } });
        if (roleRow?.key) roleKey = roleRow.key;
      } catch (_) {}
    }
    effectiveRole = roleInCompany(user, companyId, roleKey);
  }

  const { actor, isSupervisor } = await resolveActor({
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: effectiveRole,
    companyId,
  }, companyId);
  if (!isSupervisor) {
    throw createHttpError(403, SUPERVISOR_ONLY_MESSAGE, 'NOT_SUPERVISOR');
  }
  return actor;
}

function foldName(value) {
  return String(value || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function staffSummary(staff) {
  return {
    id: staff.id,
    name: staff.name,
    role: staff.role || null,
    openCount: Number(staff.activeLoad || 0),
  };
}

function resolveEmployee(raw, staffList) {
  const text = String(raw || '').trim();
  const folded = foldName(text);
  let matches = text ? staffList.filter((s) => String(s.id) === text) : [];
  if (matches.length === 0 && folded) {
    matches = staffList.filter((s) => foldName(s.name) === folded);
  }
  if (matches.length === 0 && folded) {
    matches = staffList.filter((s) => foldName(s.name).includes(folded));
  }
  if (matches.length === 1) return matches[0];
  throw createHttpError(
    400,
    matches.length > 1
      ? 'الاسم ده مطابق لأكتر من موظف — حدد الموظف بالاسم الكامل'
      : 'الموظف مش موجود — راجع الأسماء من أرقام الفريق',
    'EMPLOYEE_NOT_CLEAR',
    { matches: matches.slice(0, 5).map(staffSummary) }
  );
}

const leadsText = (n) => `${n} ${n >= 3 && n <= 10 ? 'ليدز' : 'ليد'}`;

function cleanNames(value) {
  const list = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : []);
  return list.map((v) => String(v || '').trim()).filter(Boolean);
}

function cleanIds(value) {
  const list = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const id = String(raw || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function resolveTargets(names, staffList) {
  const seen = new Set();
  const out = [];
  for (const name of names) {
    const staff = resolveEmployee(name, staffList);
    if (!seen.has(staff.id)) {
      seen.add(staff.id);
      out.push(staff);
    }
  }
  return out;
}

function parseCount(count) {
  const n = Number(count);
  if (!Number.isFinite(n) || n < 1 || Math.floor(n) !== n) {
    throw createHttpError(400, 'عدد الليدز لازم يكون رقم صحيح أكبر من صفر', 'INVALID_COUNT');
  }
  if (n > MAX_BULK_ASSIGN) {
    throw createHttpError(400, `الحد الأقصى ${MAX_BULK_ASSIGN} ليد في المرة الواحدة`, 'BULK_ASSIGN_LIMIT');
  }
  return n;
}

async function loadUnassigned(prisma, companyId, wantedIds = null) {
  const items = [];
  let total = 0;
  let page = 1;
  for (;;) {
    const res = await getConfirmationQueue({
      companyId,
      assignedTo: 'all',
      bucket: 'UNASSIGNED',
      page,
      limit: MAX_BULK_ASSIGN,
      isSupervisor: true,
      prismaClient: prisma,
    });
    const rows = res.items || [];
    total = Number(res.total || total || 0);
    items.push(...rows);
    const wanted = wantedIds || [];
    if (wanted.length > 0) {
      const have = new Set(items.map((row) => `${row.kind}:${row.id}`));
      if (wanted.every((id) => have.has(id))) break;
    }
    if (rows.length < MAX_BULK_ASSIGN || items.length >= total || page >= 50) break;
    if (wanted.length === 0) break;
    page += 1;
  }
  return { items, total };
}

async function getAgentWorkload({ companyId, userId, prismaClient = null }) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  await requireSupervisor(prisma, companyId, userId);

  const [config, workload, queue, staffList] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    getWorkload(companyId, prisma),
    getConfirmationQueue({
      companyId,
      assignedTo: 'all',
      bucket: 'UNASSIGNED',
      page: 1,
      limit: 20,
      isSupervisor: true,
      prismaClient: prisma,
    }),
    listEligibleStaff(companyId, prisma, { ensureTables: false }),
  ]);

  const selectedTeam = chosenTeamIds(config);
  const teamChosen = selectedTeam.size > 0 || (config.eligibleRoles || []).length > 0;
  const roleById = new Map((staffList || []).map((s) => [s.id, s.role || null]));

  let employees = (workload.employees || []).map((row) => ({
    id: row.id,
    name: row.name,
    role: roleById.get(row.id) || row.role || null,
    online: Boolean(row.online),
    openCount: Number(row.openCount || 0),
    dailyAssignedCount: Number(row.dailyAssignedCount || 0),
    todayConfirmedCount: Number(row.todayConfirmedCount || 0),
    slaBreachedCount: Number(row.slaBreachedCount || 0),
  }));
  if (!teamChosen) employees = employees.filter((row) => row.openCount > 0);

  const unassignedLeads = (queue.items || []).slice(0, 20).map((row) => ({
    leadId: `${row.kind}:${row.id}`,
    studentName: row.studentName || '',
    branchName: row.branchName || null,
    eventTitle: row.demoDayTitle || null,
    eventAt: row.demoDayAt || null,
    createdAt: row.createdAt || null,
  }));

  return {
    unassignedCount: Number(workload.unassignedCount || 0),
    unassignedLeads,
    employees,
    autoDistributionEnabled: Boolean(config.enabled),
    teamChosen,
  };
}

async function assignFromAgent({
  companyId,
  userId,
  fromEmployee = '',
  toEmployees = [],
  leadIds = [],
  count = null,
  dryRun = false,
  prismaClient = null,
}) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const actor = await requireSupervisor(prisma, companyId, userId);
  const config = await getDistributionConfig(companyId, prisma);
  const staffList = await listEligibleStaff(companyId, prisma);

  const fromText = String(fromEmployee || '').trim();
  const toNames = cleanNames(toEmployees);
  const leadIdList = cleanIds(leadIds);
  const hasCount = count !== undefined && count !== null && !(typeof count === 'string' && !count.trim());
  const hasSelection = leadIdList.length > 0 || hasCount;
  const chosen = chosenTeamIds(config);
  const teamChosen = chosen.size > 0 || (config.eligibleRoles || []).length > 0;

  if (fromText) {
    if (hasSelection) {
      throw createHttpError(400, 'مش ينفع تحدد ليدز أو عدد مع نقل ليدز موظف', 'INVALID_COMBINATION');
    }
    const fromStaff = resolveEmployee(fromText, staffList);
    let targets;
    if (toNames.length > 0) {
      targets = resolveTargets(toNames, staffList).filter((s) => s.id !== fromStaff.id);
    } else {
      if (!teamChosen) {
        throw createHttpError(400, 'اختار الفريق من إعدادات التوزيع الأول أو حدد الموظفين', 'TEAM_NOT_CHOSEN');
      }
      const poolIds = chosen.size > 0
        ? chosen
        : new Set(staffList
          .filter((s) => (config.eligibleRoles || []).includes(String(s.role || '').toUpperCase()))
          .map((s) => s.id));
      targets = staffList.filter((s) => poolIds.has(s.id) && s.id !== fromStaff.id);
    }
    if (targets.length === 0) {
      throw createHttpError(400, 'لازم يكون فيه موظف واحد على الأقل ينقل له الليدز', 'INVALID_COMBINATION');
    }
    const leadCount = Number(fromStaff.activeLoad || 0);
    if (leadCount <= 0) throw createHttpError(400, 'الموظف ده مالوش ليدز مفتوحة', 'NO_LEADS');

    if (dryRun) {
      return {
        action: 'TRANSFER',
        leadCount,
        from: { id: fromStaff.id, name: fromStaff.name },
        to: targets.map((t) => ({ id: t.id, name: t.name })),
        skipped: [],
        summary: `نقل كل ليدز ${fromStaff.name} المفتوحة (${leadCount}) ل${targets.map((t) => t.name).join(' و')}`,
      };
    }

    const result = await rebalanceAgentLeads(companyId, fromStaff.id, {
      targetUserIds: targets.map((t) => t.id),
      actor,
    }, prisma);
    const byEmployee = targets.map((t) => ({ id: t.id, name: t.name, count: 0 }));
    for (const item of result.assignments || []) {
      const row = byEmployee.find((r) => r.id === item.assignedToId);
      if (row) row.count += 1;
    }
    const skippedReasons = {};
    if (Number(result.skippedCount || 0) > 0) skippedReasons.no_eligible_target = Number(result.skippedCount);
    return {
      action: 'TRANSFER',
      assignedCount: Number(result.reassignedCount || 0),
      skippedCount: Number(result.skippedCount || 0),
      byEmployee,
      skippedReasons,
    };
  }

  if (toNames.length > 0) {
    const targets = resolveTargets(toNames, staffList);
    const unassigned = await loadUnassigned(prisma, companyId, leadIdList.length > 0 ? leadIdList : null);
    const skipped = [];
    let selected = [];
    if (leadIdList.length > 0) {
      const wanted = new Set(leadIdList);
      selected = unassigned.items.filter((row) => wanted.has(`${row.kind}:${row.id}`));
      const found = new Set(selected.map((row) => `${row.kind}:${row.id}`));
      for (const leadId of leadIdList) {
        if (!found.has(leadId)) skipped.push({ leadId, reason: 'not_unassigned' });
      }
    } else if (hasCount) {
      selected = unassigned.items.slice(0, parseCount(count));
    } else {
      selected = unassigned.items.slice(0, MAX_BULK_ASSIGN);
    }
    if (selected.length > MAX_BULK_ASSIGN) {
      throw createHttpError(400, `الحد الأقصى ${MAX_BULK_ASSIGN} ليد في المرة الواحدة`, 'BULK_ASSIGN_LIMIT');
    }
    if (selected.length === 0) throw createHttpError(400, 'مفيش ليدز غير موزعة تناسب الاختيار', 'NO_LEADS');

    const slots = targets.map((staff) => ({ staff, items: [] }));
    selected.forEach((row, index) => {
      slots[index % slots.length].items.push(row);
    });
    const to = slots.map((slot) => ({
      id: slot.staff.id,
      name: slot.staff.name,
      count: slot.items.length,
    }));
    const summary = `توزيع ${leadsText(selected.length)} على ${to.map((t) => `${t.name} (${t.count})`).join(' و')}`;

    if (dryRun) {
      return {
        action: 'ASSIGN',
        leadCount: selected.length,
        from: null,
        to,
        leadIds: selected.map((row) => `${row.kind}:${row.id}`),
        skipped,
        summary,
      };
    }

    const byEmployee = slots.map((slot) => ({ id: slot.staff.id, name: slot.staff.name, count: 0 }));
    const skippedReasons = {};
    for (const row of skipped) skippedReasons[row.reason] = (skippedReasons[row.reason] || 0) + 1;
    let assignedCount = 0;
    let skippedCount = skipped.length;
    for (const slot of slots) {
      if (slot.items.length === 0) continue;
      const result = await bulkAssignLeads(
        companyId,
        slot.items.map((row) => ({ kind: row.kind, recordId: row.id })),
        slot.staff.id,
        actor,
        prisma,
        { onlyUnassigned: true }
      );
      assignedCount += Number(result.assignedCount || 0);
      skippedCount += Number(result.skippedCount || 0);
      const entry = byEmployee.find((r) => r.id === slot.staff.id);
      if (entry) entry.count = Number(result.assignedCount || 0);
      for (const row of result.skipped || []) {
        const reason = row.reason || 'skipped';
        skippedReasons[reason] = (skippedReasons[reason] || 0) + 1;
      }
    }
    return {
      action: 'ASSIGN',
      assignedCount,
      skippedCount,
      byEmployee,
      skippedReasons,
    };
  }

  if (hasSelection) {
    throw createHttpError(400, 'التوزيع التلقائي بيمشي على إعدادات التوزيع — مش معاه ليدز أو عدد', 'INVALID_COMBINATION');
  }
  if (!hasDistributionPool(config)) {
    throw createHttpError(400, 'اختار أعضاء الفريق في إعدادات التوزيع الأول', 'TEAM_NOT_CHOSEN');
  }
  const unassigned = await loadUnassigned(prisma, companyId);
  const leadCount = Number(unassigned.total || unassigned.items.length);
  if (leadCount <= 0) throw createHttpError(400, 'مفيش ليدز غير موزعة', 'NO_LEADS');

  if (dryRun) {
    return {
      action: 'DISTRIBUTE',
      leadCount,
      from: null,
      to: [],
      skipped: [],
      summary: `توزيع كل الليدز اللي مش مع حد (${leadCount}) حسب إعدادات التوزيع`,
    };
  }

  const result = await distributeUnassignedLeads(companyId, prisma);
  logEducationEvent({
    companyId,
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'RUN_DEMO_LEAD_DISTRIBUTION',
    entityType: 'DEMO_DAY',
    entityId: companyId,
    description: `تم توزيع ${Number(result.distributedCount || 0)} ليد ديمو داي تلقائياً على الفريق`,
    details: result,
  }).catch(() => {});

  const skippedReasons = {};
  if (Number(result.skippedCount || 0) > 0) skippedReasons.no_candidates = Number(result.skippedCount);
  return {
    action: 'DISTRIBUTE',
    assignedCount: Number(result.distributedCount || 0),
    skippedCount: Number(result.skippedCount || 0),
    byEmployee: [],
    skippedReasons,
  };
}

module.exports = {
  requireSupervisor,
  getAgentWorkload,
  assignFromAgent,
};
