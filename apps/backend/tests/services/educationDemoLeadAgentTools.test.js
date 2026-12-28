// Demo Day lead agent tools: supervisor-only workload and assignment (dry run + real).
const test = require('node:test');
const assert = require('node:assert');
const sharedDb = require('../../services/sharedDatabase');
const notificationService = require('../../services/notificationService');
const permissionService = require('../../services/permissionService');

const originalGetSharedPrisma = sharedDb.getSharedPrismaClient;
let activePrismaGetter = originalGetSharedPrisma;
sharedDb.getSharedPrismaClient = () => activePrismaGetter();

const { getAgentWorkload, assignFromAgent } = require('../../services/educationDemoLeads/agentTools');
const { bulkAssignLeads } = require('../../services/educationDemoLeads/bulkAssign');

function stubSideEffects(t, db) {
  const events = [];
  const origNotification = notificationService.createNotification;
  notificationService.createNotification = async (payload) => {
    db.state.notifications.push(payload);
    return { id: `n_${db.state.notifications.length}` };
  };
  const socketService = require('../../services/socketService');
  const origSocket = socketService.emitToCompany;
  socketService.emitToCompany = (companyId, event, data) => events.push({ companyId, event, data });
  t.after(() => {
    notificationService.createNotification = origNotification;
    socketService.emitToCompany = origSocket;
  });
  return events;
}

function userRow(id, firstName, lastName, role = 'AGENT', extra = {}) {
  return {
    id,
    firstName,
    lastName,
    email: `${id}@test.com`,
    role,
    companyId: null,
    isActive: true,
    availability: 'available',
    timezone: 'Africa/Cairo',
    ...extra,
  };
}

function membership(userId, role = 'AGENT', companyId = 'cmp1', extra = {}) {
  return { userId, companyId, role, isActive: true, ...extra };
}

function parseSettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    return JSON.parse(raw) || {};
  } catch (_) {
    return {};
  }
}

function setConfig(db, companyId, config) {
  const existing = db.state.companies.get(companyId);
  const settings = parseSettings(existing);
  settings.demoDayLeadDistribution = config;
  db.state.companies.set(companyId, JSON.stringify(settings));
}

function requestRow(overrides = {}) {
  return {
    id: 'r1',
    companyId: 'cmp1',
    customerId: 'cust1',
    studentName: 'طالب',
    guardianName: 'ولي',
    phone: '01000000001',
    age: 9,
    branchId: 'br1',
    locationPreference: 'OFFLINE',
    sourceChannel: 'FACEBOOK',
    followUpStatus: 'NEW',
    assignedAttendeeId: null,
    assignedToId: null,
    assignedToName: null,
    assignedAt: null,
    leadAssignedAt: null,
    assignmentStrategy: null,
    firstContactAt: null,
    lastCallAttemptAt: null,
    callAttempts: 0,
    lastCallResult: null,
    nextCallbackAt: null,
    confirmedAt: null,
    confirmedBy: null,
    createdAt: new Date('2026-01-01T10:00:00Z'),
    ...overrides,
  };
}

function createDb(initial = {}) {
  const state = {
    companies: new Map(Object.entries(initial.companies || {})),
    users: structuredClone(initial.users || []),
    memberships: structuredClone(initial.memberships || []),
    requests: structuredClone(initial.requests || []),
    attendees: structuredClone(initial.attendees || []),
    assignments: structuredClone(initial.assignments || []),
    customers: structuredClone(initial.customers || []),
    branches: initial.branches || {},
    activityLogs: [],
    notifications: [],
    permissions: initial.permissions || {},
    mutations: [],
  };
  const findUser = (id) => state.users.find((u) => u.id === id) || null;
  const openRequest = (r) => !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW');
  const openAttendee = (a) => ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus || 'REGISTERED');
  const prisma = {
    company: {
      findUnique: async ({ where }) => {
        if (!state.companies.has(where.id)) return null;
        return { id: where.id, settings: state.companies.get(where.id) };
      },
      update: async ({ where, data }) => {
        state.companies.set(where.id, data.settings);
        state.mutations.push({ op: 'company.update', id: where.id });
        return { id: where.id, settings: data.settings };
      },
    },
    user: {
      findUnique: async ({ where }) => {
        const u = findUser(where.id);
        return u ? { ...u } : null;
      },
      findMany: async ({ where }) => state.users.filter((u) => (
        u.companyId && u.companyId === where.companyId && u.isActive !== false
      )),
    },
    userCompany: {
      findUnique: async ({ where }) => {
        const key = where?.userId_companyId || {};
        const row = state.memberships.find((m) => m.userId === key.userId && m.companyId === key.companyId);
        if (!row) return null;
        return {
          role: row.role,
          isActive: row.isActive !== false,
          roleId: row.roleId || null,
          roleRef: row.roleRef || null,
        };
      },
      findMany: async ({ where }) => state.memberships
        .filter((m) => m.companyId === where.companyId && m.isActive !== false)
        .map((m) => {
          const u = findUser(m.userId);
          if (!u) return null;
          return {
            companyId: m.companyId,
            role: m.role,
            user: {
              id: u.id,
              firstName: u.firstName,
              lastName: u.lastName,
              email: u.email,
              role: u.role,
              isActive: u.isActive !== false,
              availability: u.availability,
              timezone: u.timezone,
            },
          };
        })
        .filter(Boolean),
    },
    role: {
      findUnique: async () => null,
      findFirst: async () => null,
    },
    activityLog: {
      create: async ({ data }) => {
        const row = { id: `log_${state.activityLogs.length + 1}`, ...data };
        state.activityLogs.push(row);
        return row;
      },
    },
    customer: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const c of state.customers) {
          if (c.id === where.id && c.companyId === where.companyId) {
            Object.assign(c, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    $transaction: async (fn) => fn(prisma),
    $executeRawUnsafe: async (sql, ...params) => {
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) return 1;
      if (sql.includes('pg_advisory_xact_lock')) return 1;
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"leadAssignedAt"')) {
        const [assignedToId, assignedToName, recordId, companyId, strategy] = params;
        const row = state.requests.find((r) => r.id === recordId && r.companyId === companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId || null;
        row.assignedToName = assignedToName || null;
        row.leadAssignedAt = assignedToId ? new Date() : null;
        row.assignmentStrategy = strategy || null;
        state.mutations.push({ op: 'request.assign', id: recordId });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_attendees"') && sql.includes('"leadAssignedAt"')) {
        const [assignedToId, assignedToName, recordId, companyId, strategy] = params;
        const row = state.attendees.find((a) => a.id === recordId && a.companyId === companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId || null;
        row.assignedToName = assignedToName || null;
        row.leadAssignedAt = assignedToId ? new Date() : null;
        row.assignmentStrategy = strategy || null;
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_lead_assignments"') && sql.includes('SET "isActive" = FALSE')) {
        const [companyId, kind, recordId] = params;
        for (const row of state.assignments) {
          if (row.companyId === companyId && row.kind === kind && row.recordId === recordId && row.isActive) {
            row.isActive = false;
          }
        }
        return 1;
      }
      if (sql.includes('INSERT INTO "education_demo_lead_assignments"')) {
        const [
          id, companyId, kind, recordId, fromUserId, toUserId, toUserName,
          assignedBy, strategy, ruleName, reason, isActive,
        ] = params;
        state.assignments.push({
          id, companyId, kind, recordId,
          fromUserId: fromUserId || null,
          toUserId: toUserId || null,
          toUserName: toUserName || null,
          assignedBy: assignedBy || null,
          strategy: strategy || null,
          ruleName: ruleName || null,
          reason: reason || null,
          isActive: Boolean(isActive),
          assignedAt: new Date(),
        });
        state.mutations.push({ op: 'assignment.insert', id });
        return 1;
      }
      return 1;
    },
    $queryRawUnsafe: async (sql, ...params) => {
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('"confirmedBy"')) return [];
      if (sql.includes('"assignedTs"')) {
        const [companyId, dayStart] = params;
        const startMs = new Date(dayStart).getTime();
        const counts = new Map();
        for (const row of [...state.requests, ...state.attendees]) {
          if (row.companyId !== companyId || !row.assignedToId) continue;
          const ts = new Date(row.leadAssignedAt || row.assignedAt || row.createdAt || 0).getTime();
          if (ts < startMs) continue;
          counts.set(row.assignedToId, (counts.get(row.assignedToId) || 0) + 1);
        }
        return Array.from(counts.entries()).map(([userId, cnt]) => ({ userId, cnt }));
      }
      if (
        sql.includes('"firstContactAt" IS NULL') &&
        sql.includes('"leadAssignedAt"') &&
        sql.includes('GROUP BY "assignedToId"')
      ) return [];
      if (sql.includes('GROUP BY "assignedToId"') && sql.includes('"assignedAttendeeId"')) {
        const companyId = params[0];
        const counts = new Map();
        for (const row of state.requests) {
          if (row.companyId === companyId && row.assignedToId && openRequest(row)) {
            counts.set(row.assignedToId, (counts.get(row.assignedToId) || 0) + 1);
          }
        }
        for (const row of state.attendees) {
          if (row.companyId === companyId && row.assignedToId && openAttendee(row)) {
            counts.set(row.assignedToId, (counts.get(row.assignedToId) || 0) + 1);
          }
        }
        return Array.from(counts.entries()).map(([userId, cnt]) => ({ userId, cnt }));
      }
      if (sql.includes('AS cnt') && sql.includes('SELECT (') && sql.includes('education_demo_attendees')) {
        const companyId = params[0];
        const cnt = state.requests.filter((r) => r.companyId === companyId && openRequest(r) && !r.assignedToId).length
          + state.attendees.filter((a) => a.companyId === companyId && openAttendee(a) && !a.assignedToId).length;
        return [{ cnt }];
      }
      if (sql.includes('COUNT(*) FILTER (WHERE') && sql.includes('FROM base')) {
        const companyId = params[0];
        const rows = [
          ...state.requests.filter((r) => r.companyId === companyId && openRequest(r)),
          ...state.attendees.filter((a) => a.companyId === companyId && openAttendee(a)),
        ];
        const unassigned = rows.filter((r) => !r.assignedToId).length;
        return [{
          ALL: rows.length,
          UNASSIGNED: unassigned,
          NEW: rows.length,
          CALLBACK_DUE: 0,
          SLA_BREACHED: 0,
          NO_ANSWER: 0,
          CONFIRMED: 0,
        }];
      }
      if (sql.includes('LEFT JOIN LATERAL')) {
        const companyId = params[0];
        const unassignedOnly = sql.includes('b."assignedToId" IS NULL');
        const rows = [
          ...state.requests
            .filter((r) => r.companyId === companyId && openRequest(r) && (!unassignedOnly || !r.assignedToId))
            .map((r) => ({
              kind: 'DEMO_REQUEST',
              id: r.id,
              studentName: r.studentName,
              guardianName: r.guardianName || null,
              phone: r.phone || '',
              age: r.age ?? null,
              branchId: r.branchId || null,
              branchName: state.branches[r.branchId] || null,
              locationType: r.locationPreference || 'ANY',
              sourceChannel: r.sourceChannel || null,
              status: r.followUpStatus || 'NEW',
              assignedToId: r.assignedToId || null,
              assignedToName: r.assignedToName || null,
              leadAssignedAt: r.leadAssignedAt || null,
              firstContactAt: r.firstContactAt || null,
              callAttempts: 0,
              noAnswerCount: 0,
              lastCallResult: null,
              lastCallAttemptAt: null,
              nextCallbackAt: null,
              nextAllowedNoAnswerAt: null,
              maxNoAnswerReached: false,
              slaBreached: false,
              confirmedAt: r.confirmedAt || null,
              demoDayId: null,
              demoDayTitle: null,
              demoDayAt: null,
              conversationId: null,
              customerId: r.customerId || null,
              createdAt: r.createdAt,
            })),
          ...state.attendees
            .filter((a) => a.companyId === companyId && openAttendee(a) && (!unassignedOnly || !a.assignedToId))
            .map((a) => ({
              kind: 'DEMO_BOOKING',
              id: a.id,
              studentName: a.studentName,
              guardianName: a.guardianName || null,
              phone: a.phone || '',
              age: a.age ?? null,
              branchId: a.branchId || null,
              branchName: state.branches[a.branchId] || null,
              locationType: a.locationType || 'ANY',
              sourceChannel: a.sourceChannel || null,
              status: a.attendanceStatus || 'REGISTERED',
              assignedToId: a.assignedToId || null,
              assignedToName: a.assignedToName || null,
              leadAssignedAt: a.leadAssignedAt || null,
              firstContactAt: a.firstContactAt || null,
              callAttempts: 0,
              noAnswerCount: 0,
              lastCallResult: null,
              lastCallAttemptAt: null,
              nextCallbackAt: null,
              nextAllowedNoAnswerAt: null,
              maxNoAnswerReached: false,
              slaBreached: false,
              confirmedAt: a.confirmedAt || null,
              demoDayId: a.demoDayId || null,
              demoDayTitle: a.demoDayTitle || null,
              demoDayAt: a.demoDayAt || null,
              conversationId: null,
              customerId: a.customerId || null,
              createdAt: a.createdAt,
            })),
        ].sort((x, y) => new Date(x.createdAt || 0) - new Date(y.createdAt || 0));
        return rows;
      }
      if (sql.includes('FROM "education_demo_requests"') && /WHERE "companyId" = \$1 AND "id" = \$2/.test(sql)) {
        const [companyId, recordId] = params;
        const row = state.requests.find((r) => r.companyId === companyId && r.id === recordId);
        return row ? [{ ...row }] : [];
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('"assignedToId" = $2')) {
        const [companyId, fromId] = params;
        return state.requests
          .filter((r) => r.companyId === companyId && r.assignedToId === fromId && openRequest(r))
          .map((r) => ({ ...r }));
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('"assignedToId" IS NULL') && sql.includes('SELECT id, "customerId", "branchId"')) {
        const companyId = params[0];
        return state.requests
          .filter((r) => r.companyId === companyId && openRequest(r) && !r.assignedToId)
          .map((r) => ({ ...r }));
      }
      if (sql.includes('FROM "education_demo_attendees"')) return [];
      return [];
    },
  };
  return { prisma, state };
}

function setup(t, initial = {}) {
  const db = createDb(initial);
  activePrismaGetter = () => db.prisma;
  const events = stubSideEffects(t, db);
  const origPermissions = permissionService.getUserPermissions;
  permissionService.getUserPermissions = async (userId, companyId) => (
    db.state.permissions[`${userId}:${companyId}`] || []
  );
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
    permissionService.getUserPermissions = origPermissions;
  });
  return { db, events };
}

const baseUsers = [
  userRow('u_owner', 'مصطفى', 'المالك', 'OWNER'),
  userRow('u_perm', 'هالة', 'المشرفة', 'AGENT'),
  userRow('u_emp', 'سيد', 'المبيعات', 'AGENT'),
  userRow('u_inactive', 'موظف', 'متوقف', 'AGENT'),
  userRow('u_other_owner', 'مالك', 'شركة تانية', 'OWNER'),
  userRow('u_mona', 'منى', 'طارق', 'AGENT'),
  userRow('u_ali', 'علي', 'حسن', 'AGENT'),
  userRow('u_sara', 'سارة', 'محمود', 'AGENT'),
  userRow('u_mohamed1', 'محمد', 'حسن', 'AGENT'),
  userRow('u_mohamed2', 'محمد', 'حسن', 'AGENT'),
];

const baseMemberships = [
  membership('u_owner', 'OWNER', 'cmp1'),
  membership('u_perm', 'AGENT', 'cmp1'),
  membership('u_emp', 'AGENT', 'cmp1'),
  membership('u_inactive', 'AGENT', 'cmp1', { isActive: false }),
  membership('u_other_owner', 'AGENT', 'cmp1'),
  membership('u_mona', 'AGENT', 'cmp1'),
  membership('u_ali', 'AGENT', 'cmp1'),
  membership('u_sara', 'AGENT', 'cmp1'),
  membership('u_mohamed1', 'AGENT', 'cmp1'),
  membership('u_mohamed2', 'AGENT', 'cmp1'),
  membership('u_other_owner', 'OWNER', 'cmp2'),
];

const basePermissions = {
  'u_owner:cmp1': ['education.demoday.manage'],
  'u_perm:cmp1': ['education.demoday.manage'],
  'u_emp:cmp1': ['education.view'],
  'u_other_owner:cmp1': ['education.view'],
};

function baseInitial(extra = {}) {
  return {
    companies: { cmp1: JSON.stringify({ demoDayLeadDistribution: { enabled: true } }) },
    users: baseUsers,
    memberships: baseMemberships,
    permissions: basePermissions,
    branches: { br1: 'فرع جليم' },
    ...extra,
  };
}

async function expectReject(fn, status, code) {
  await assert.rejects(fn, (err) => {
    assert.strictEqual(err.status, status);
    if (code) assert.strictEqual(err.code, code);
    return true;
  });
}

test('permission cases: only a supervisor of the open company may use the tools', async (t) => {
  const { db } = setup(t, baseInitial({ requests: [requestRow({ id: 'r1' })] }));

  await expectReject(
    () => getAgentWorkload({ companyId: 'cmp1', userId: '', prismaClient: db.prisma }),
    403,
    'SIGN_IN_REQUIRED'
  );
  await expectReject(
    () => getAgentWorkload({ companyId: 'cmp1', userId: 'u_emp', prismaClient: db.prisma }),
    403,
    'NOT_SUPERVISOR'
  );
  await expectReject(
    () => getAgentWorkload({ companyId: 'cmp1', userId: 'u_inactive', prismaClient: db.prisma }),
    403,
    'NOT_SUPERVISOR'
  );
  // Global OWNER role elsewhere does not make them an owner here.
  await expectReject(
    () => getAgentWorkload({ companyId: 'cmp1', userId: 'u_other_owner', prismaClient: db.prisma }),
    403,
    'NOT_SUPERVISOR'
  );
  // No membership in this company at all -> refused.
  await expectReject(
    () => getAgentWorkload({ companyId: 'cmp1', userId: 'u_mohamed1_missing', prismaClient: db.prisma }),
    403,
    'NOT_SUPERVISOR'
  );
  await expectReject(
    () => assignFromAgent({ companyId: 'cmp1', userId: 'u_emp', fromEmployee: 'منى', prismaClient: db.prisma }),
    403,
    'NOT_SUPERVISOR'
  );

  const ownerView = await getAgentWorkload({ companyId: 'cmp1', userId: 'u_owner', prismaClient: db.prisma });
  assert.strictEqual(ownerView.unassignedCount, 1);
  const permView = await getAgentWorkload({ companyId: 'cmp1', userId: 'u_perm', prismaClient: db.prisma });
  assert.strictEqual(permView.unassignedCount, 1);
});

test('workload returns sanitized unassigned leads and filtered employees when no team is chosen', async (t) => {
  const { db } = setup(t, baseInitial({
    requests: [
      requestRow({ id: 'r_open', assignedToId: 'u_mona', assignedToName: 'منى طارق' }),
      requestRow({
        id: 'r_free', phone: '01099998888', guardianName: 'ولي سري', customerId: 'cust_secret',
        branchId: 'br1', createdAt: new Date('2026-01-02T10:00:00Z'),
      }),
      requestRow({ id: 'r_cancelled', followUpStatus: 'CANCELLED' }),
    ],
  }));

  const noTeam = await getAgentWorkload({ companyId: 'cmp1', userId: 'u_owner', prismaClient: db.prisma });
  assert.strictEqual(noTeam.teamChosen, false);
  assert.strictEqual(noTeam.autoDistributionEnabled, true);
  assert.strictEqual(noTeam.unassignedCount, 1);
  assert.strictEqual(noTeam.unassignedLeads.length, 1);
  assert.deepStrictEqual(
    Object.keys(noTeam.unassignedLeads[0]).sort(),
    ['branchName', 'createdAt', 'eventAt', 'eventTitle', 'leadId', 'studentName']
  );
  assert.strictEqual(noTeam.unassignedLeads[0].leadId, 'DEMO_REQUEST:r_free');
  assert.strictEqual(noTeam.unassignedLeads[0].branchName, 'فرع جليم');
  assert.ok(noTeam.employees.every((e) => e.openCount > 0), 'employees without open leads are hidden');
  assert.strictEqual(noTeam.employees.find((e) => e.id === 'u_mona').openCount, 1);
  const json = JSON.stringify(noTeam);
  assert.ok(!json.includes('01099998888'));
  assert.ok(!json.includes('ولي سري'));
  assert.ok(!json.includes('cust_secret'));

  setConfig(db, 'cmp1', { enabled: false, assigneeUserIds: ['u_mona', 'u_ali'] });
  const withTeam = await getAgentWorkload({ companyId: 'cmp1', userId: 'u_owner', prismaClient: db.prisma });
  assert.strictEqual(withTeam.teamChosen, true);
  assert.strictEqual(withTeam.autoDistributionEnabled, false);
  assert.ok(withTeam.employees.some((e) => e.id === 'u_ali' && e.openCount === 0));
});

test('name matching: id, exact folded name, contains, two same names, none', async (t) => {
  const { db } = setup(t, baseInitial({
    requests: [requestRow({ id: 'r1' })],
  }));

  const byId = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', toEmployees: ['u_sara'], dryRun: true, prismaClient: db.prisma,
  });
  assert.deepStrictEqual(byId.to.map((x) => x.id), ['u_sara']);

  const exactFolded = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', toEmployees: ['ساره محمود'], dryRun: true, prismaClient: db.prisma,
  });
  assert.deepStrictEqual(exactFolded.to.map((x) => x.id), ['u_sara']);

  const contains = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', toEmployees: ['سارة'], dryRun: true, prismaClient: db.prisma,
  });
  assert.deepStrictEqual(contains.to.map((x) => x.id), ['u_sara']);

  await assert.rejects(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', toEmployees: ['محمد حسن'], dryRun: true, prismaClient: db.prisma,
    }),
    (err) => {
      assert.strictEqual(err.status, 400);
      assert.strictEqual(err.code, 'EMPLOYEE_NOT_CLEAR');
      assert.strictEqual(err.matches.length, 2);
      assert.ok(err.matches.every((m) => m.name === 'محمد حسن' && 'openCount' in m));
      assert.ok(!JSON.stringify(err.matches).includes('010'));
      return true;
    }
  );

  await assert.rejects(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', toEmployees: ['خالد مش موجود'], dryRun: true, prismaClient: db.prisma,
    }),
    (err) => {
      assert.strictEqual(err.status, 400);
      assert.strictEqual(err.code, 'EMPLOYEE_NOT_CLEAR');
      assert.deepStrictEqual(err.matches, []);
      return true;
    }
  );
});

test('invalid combinations and missing pool/leads are rejected', async (t) => {
  const { db } = setup(t, baseInitial({
    requests: [
      requestRow({ id: 'r_open', assignedToId: 'u_mona', assignedToName: 'منى طارق' }),
      requestRow({ id: 'r_free' }),
    ],
  }));

  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', leadIds: ['DEMO_REQUEST:r_free'], prismaClient: db.prisma,
    }),
    400,
    'INVALID_COMBINATION'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', count: 1, prismaClient: db.prisma,
    }),
    400,
    'INVALID_COMBINATION'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', toEmployees: ['منى'], prismaClient: db.prisma,
    }),
    400,
    'INVALID_COMBINATION'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', prismaClient: db.prisma,
    }),
    400,
    'TEAM_NOT_CHOSEN'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'علي', toEmployees: ['منى'], prismaClient: db.prisma,
    }),
    400,
    'NO_LEADS'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', leadIds: ['DEMO_REQUEST:r_free'], prismaClient: db.prisma,
    }),
    400,
    'INVALID_COMBINATION'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', count: 1, prismaClient: db.prisma,
    }),
    400,
    'INVALID_COMBINATION'
  );
  await expectReject(
    () => assignFromAgent({ companyId: 'cmp1', userId: 'u_owner', prismaClient: db.prisma }),
    400,
    'TEAM_NOT_CHOSEN'
  );

  setConfig(db, 'cmp1', { enabled: true, assigneeUserIds: ['u_mona'] });
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', toEmployees: ['منى'], leadIds: ['DEMO_REQUEST:r_open', 'DEMO_REQUEST:nope'], prismaClient: db.prisma,
    }),
    400,
    'NO_LEADS'
  );
  await expectReject(
    () => assignFromAgent({
      companyId: 'cmp1', userId: 'u_owner', toEmployees: ['منى'], leadIds: ['DEMO_REQUEST:nope'], prismaClient: db.prisma,
    }),
    400,
    'NO_LEADS'
  );
});

test('ASSIGN dryRun writes nothing, reports invalid lead ids, then splits evenly on real run', async (t) => {
  const requests = Array.from({ length: 5 }, (_, i) => requestRow({
    id: `r${i + 1}`,
    phone: `0100000000${i + 1}`,
    guardianName: `ولي ${i + 1}`,
    createdAt: new Date(`2026-01-0${i + 1}T10:00:00Z`),
  }));
  requests.push(requestRow({ id: 'r_assigned', assignedToId: 'u_mona', assignedToName: 'منى طارق' }));
  const { db } = setup(t, baseInitial({
    requests,
    companies: { cmp1: JSON.stringify({ demoDayLeadDistribution: { enabled: true, assigneeUserIds: ['u_mona', 'u_ali'] } }) },
  }));

  const snapshot = JSON.stringify(db.state.requests);
  const plan = await assignFromAgent({
    companyId: 'cmp1',
    userId: 'u_owner',
    toEmployees: ['منى', 'علي'],
    leadIds: ['DEMO_REQUEST:r1', 'DEMO_REQUEST:r2', 'DEMO_REQUEST:r3', 'DEMO_REQUEST:r4', 'DEMO_REQUEST:r5', 'DEMO_REQUEST:r_assigned'],
    dryRun: true,
    prismaClient: db.prisma,
  });
  assert.strictEqual(plan.action, 'ASSIGN');
  assert.strictEqual(plan.leadCount, 5);
  assert.deepStrictEqual(plan.to.map((x) => [x.id, x.count]), [['u_mona', 3], ['u_ali', 2]]);
  assert.deepStrictEqual(plan.skipped, [{ leadId: 'DEMO_REQUEST:r_assigned', reason: 'not_unassigned' }]);
  assert.deepStrictEqual(plan.leadIds, ['DEMO_REQUEST:r1', 'DEMO_REQUEST:r2', 'DEMO_REQUEST:r3', 'DEMO_REQUEST:r4', 'DEMO_REQUEST:r5']);
  assert.strictEqual(plan.summary, 'توزيع 5 ليدز على منى طارق (3) وعلي حسن (2)');
  assert.ok(!JSON.stringify(plan).includes('0100000000'));
  assert.strictEqual(JSON.stringify(db.state.requests), snapshot, 'dry run writes nothing');
  assert.strictEqual(db.state.activityLogs.length, 0);
  assert.strictEqual(db.state.assignments.length, 0);

  // count picks the first N in queue order
  const counted = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', toEmployees: ['منى'], count: 2, dryRun: true, prismaClient: db.prisma,
  });
  assert.deepStrictEqual(counted.leadIds, ['DEMO_REQUEST:r1', 'DEMO_REQUEST:r2']);
  assert.strictEqual(counted.summary, 'توزيع 2 ليد على منى طارق (2)');

  const real = await assignFromAgent({
    companyId: 'cmp1',
    userId: 'u_owner',
    toEmployees: ['منى', 'علي'],
    leadIds: ['DEMO_REQUEST:r_assigned', 'DEMO_REQUEST:r1', 'DEMO_REQUEST:r2', 'DEMO_REQUEST:r3', 'DEMO_REQUEST:r4', 'DEMO_REQUEST:r5'],
    dryRun: false,
    prismaClient: db.prisma,
  });
  assert.strictEqual(real.action, 'ASSIGN');
  assert.strictEqual(real.assignedCount, 5);
  assert.strictEqual(real.skippedCount, 1);
  assert.deepStrictEqual(real.byEmployee.map((x) => [x.id, x.count]), [['u_mona', 3], ['u_ali', 2]]);
  assert.strictEqual(real.skippedReasons.not_unassigned, 1);
  assert.ok(!JSON.stringify(real).includes('0100000000'));
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r1').assignedToId, 'u_mona');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r2').assignedToId, 'u_ali');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r3').assignedToId, 'u_mona');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r4').assignedToId, 'u_ali');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r5').assignedToId, 'u_mona');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_assigned').assignedToId, 'u_mona');
});

test('TRANSFER moves all open leads of an employee; DISTRIBUTE dry run and real audit', async (t) => {
  const { db } = setup(t, baseInitial({
    requests: [
      requestRow({ id: 'r_a', assignedToId: 'u_mona', assignedToName: 'منى طارق' }),
      requestRow({ id: 'r_b', assignedToId: 'u_mona', assignedToName: 'منى طارق' }),
      requestRow({ id: 'r_free' }),
    ],
    companies: { cmp1: JSON.stringify({ demoDayLeadDistribution: { enabled: true, assigneeUserIds: ['u_mona', 'u_ali'] } }) },
  }));

  const plan = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', dryRun: true, prismaClient: db.prisma,
  });
  assert.strictEqual(plan.action, 'TRANSFER');
  assert.strictEqual(plan.leadCount, 2);
  assert.deepStrictEqual(plan.from, { id: 'u_mona', name: 'منى طارق' });
  assert.deepStrictEqual(plan.to, [{ id: 'u_ali', name: 'علي حسن' }]);
  assert.strictEqual(plan.summary, 'نقل كل ليدز منى طارق المفتوحة (2) لعلي حسن');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a').assignedToId, 'u_mona');

  const moved = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', fromEmployee: 'منى', dryRun: false, prismaClient: db.prisma,
  });
  assert.strictEqual(moved.action, 'TRANSFER');
  assert.strictEqual(moved.assignedCount, 2);
  assert.deepStrictEqual(moved.byEmployee.map((x) => [x.id, x.count]), [['u_ali', 2]]);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a').assignedToId, 'u_ali');

  const distPlan = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', dryRun: true, prismaClient: db.prisma,
  });
  assert.strictEqual(distPlan.action, 'DISTRIBUTE');
  assert.strictEqual(distPlan.leadCount, 1);
  assert.strictEqual(distPlan.summary, 'توزيع كل الليدز اللي مش مع حد (1) حسب إعدادات التوزيع');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_free').assignedToId, null);

  const distributed = await assignFromAgent({
    companyId: 'cmp1', userId: 'u_owner', dryRun: false, prismaClient: db.prisma,
  });
  assert.strictEqual(distributed.action, 'DISTRIBUTE');
  assert.strictEqual(distributed.assignedCount, 1);
  assert.ok(db.state.requests.find((r) => r.id === 'r_free').assignedToId);
  const audit = db.state.activityLogs.find((l) => l.action === 'RUN_DEMO_LEAD_DISTRIBUTION');
  assert.ok(audit);
  const metadata = JSON.parse(audit.metadata);
  assert.strictEqual(metadata.actor.id, 'u_owner');
  assert.strictEqual(metadata.actor.role, 'OWNER');
});

test('bulkAssignLeads onlyUnassigned skips a lead taken before execution; default still reassigns', async (t) => {
  const { db } = setup(t, baseInitial({
    requests: [requestRow({ id: 'r_taken', assignedToId: 'u_mona', assignedToName: 'منى طارق' })],
  }));

  const skipped = await bulkAssignLeads(
    'cmp1',
    [{ kind: 'DEMO_REQUEST', recordId: 'r_taken' }],
    'u_ali',
    { id: 'u_owner', name: 'مصطفى المالك', role: 'OWNER' },
    db.prisma,
    { onlyUnassigned: true }
  );
  assert.strictEqual(skipped.assignedCount, 0);
  assert.strictEqual(skipped.skippedCount, 1);
  assert.strictEqual(skipped.skipped[0].reason, 'already_assigned');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_taken').assignedToId, 'u_mona');

  const reassigned = await bulkAssignLeads(
    'cmp1',
    [{ kind: 'DEMO_REQUEST', recordId: 'r_taken' }],
    'u_ali',
    { id: 'u_owner', name: 'مصطفى المالك', role: 'OWNER' },
    db.prisma
  );
  assert.strictEqual(reassigned.assignedCount, 1);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_taken').assignedToId, 'u_ali');
});
