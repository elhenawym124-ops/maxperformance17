const test = require('node:test');
const assert = require('node:assert');
const sharedDb = require('../../services/sharedDatabase');
const notificationService = require('../../services/notificationService');

const originalGetSharedPrisma = sharedDb.getSharedPrismaClient;
const originalCreateNotification = notificationService.createNotification;

let activePrismaGetter = originalGetSharedPrisma;
sharedDb.getSharedPrismaClient = () => activePrismaGetter();

const distributionService = require('../../services/educationDemoLeadDistributionService');
const registrationsController = require('../../controller/educationRegistrationsController');

function mockRes() {
  const state = { statusCode: 200, body: null };
  return {
    status(code) {
      state.statusCode = code;
      return this;
    },
    json(payload) {
      state.body = payload;
      return this;
    },
    get state() {
      return state;
    },
  };
}

function makeMembers(entries, companyId) {
  return entries.map((entry) => {
    const [id, firstName, lastName, role = 'AGENT', extra = {}] = entry;
    return {
      companyId,
      role,
      user: {
        id,
        firstName,
        lastName,
        email: `${id}@test.com`,
        role,
        isActive: true,
        availability: extra.availability || 'available',
        timezone: extra.timezone || 'Africa/Cairo',
      },
    };
  });
}

function stubNotifications(t) {
  const notifications = [];
  notificationService.createNotification = async (payload) => {
    notifications.push(payload);
    return { id: `n_${notifications.length}` };
  };
  t.after(() => {
    notificationService.createNotification = originalCreateNotification;
  });
  return notifications;
}

function stubSocket(t) {
  const socketService = require('../../services/socketService');
  const originalEmitToCompany = socketService.emitToCompany;
  const events = [];
  socketService.emitToCompany = (companyId, event, data) => {
    events.push({ companyId, event, data });
  };
  t.after(() => {
    socketService.emitToCompany = originalEmitToCompany;
  });
  return events;
}

function parseSettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function createTestDb(initial = {}) {
  const state = {
    companies: new Map(Object.entries(initial.companies || {})),
    staff: new Map(Object.entries(initial.staff || {})),
    branches: [...(initial.branches || [])],
    customers: [...(initial.customers || [])],
    requests: [...(initial.requests || [])],
    attendees: [...(initial.attendees || [])],
    assignments: [],
    activityLogs: [],
    notifications: [],
    lockCalls: [],
    mutations: [],
    shifts: new Map(Object.entries(initial.shifts || {})),
    activeTx: 0,
    maxActiveTx: 0,
    failOn: initial.failOn || null,
  };

  const maybeFail = (ctx) => {
    if (typeof state.failOn !== 'function') return;
    const outcome = state.failOn({ ...ctx, state });
    if (outcome) throw outcome instanceof Error ? outcome : new Error(String(outcome));
  };
  const restoreArray = (key, snapshot) => {
    state[key].length = 0;
    state[key].push(...snapshot);
  };

  const nowIso = () => new Date().toISOString();
  const findRequest = (id, companyId) => state.requests.find((r) => r.id === id && r.companyId === companyId);
  const findAttendee = (id, companyId) => state.attendees.find((a) => a.id === id && a.companyId === companyId);
  const assignedTime = (row) => new Date(row.leadAssignedAt || row.assignedAt || row.createdAt || 0);

  function mapRequestForSelect(row) {
    return {
      ...row,
      assignedToId: row.assignedToId || null,
      assignedToName: row.assignedToName || null,
      followUpStatus: row.followUpStatus || 'NEW',
      assignedAttendeeId: row.assignedAttendeeId || null,
      branchId: row.branchId || null,
      locationPreference: row.locationPreference || 'ANY',
      sourceChannel: row.sourceChannel || null,
      age: row.age ?? null,
      createdAt: row.createdAt || nowIso(),
    };
  }

  function mapAttendeeForSelect(row) {
    return {
      ...row,
      assignedToId: row.assignedToId || null,
      assignedToName: row.assignedToName || null,
      attendanceStatus: row.attendanceStatus || 'REGISTERED',
      branchId: row.branchId || null,
      sourceChannel: row.sourceChannel || null,
      age: row.age ?? null,
      locationType: row.locationType || 'ONLINE',
      locationPreference: row.locationPreference || row.locationType || 'ONLINE',
      createdAt: row.createdAt || nowIso(),
    };
  }

  let txChain = Promise.resolve();

  const prisma = {
    company: {
      findUnique: async ({ where }) => (
        state.companies.has(where.id)
          ? { id: where.id, settings: state.companies.get(where.id) }
          : null
      ),
      update: async ({ where, data }) => {
        maybeFail({ kind: 'company.update', where, data });
        state.companies.set(where.id, data.settings);
        state.mutations.push({ op: 'company.update', id: where.id });
        return { id: where.id, settings: data.settings };
      },
    },
    userCompany: {
      findMany: async ({ where }) => {
        const list = state.staff.get(where.companyId) || [];
        return list.filter((m) => (m.companyId || where.companyId) === where.companyId && m.isActive !== false);
      },
    },
    user: {
      findMany: async () => [],
    },
    customer: {
      findFirst: async ({ where }) => {
        const variants = where?.OR?.flatMap((cond) => cond.phone?.in || (cond.phoneNormalized ? [cond.phoneNormalized] : [])) || [];
        return state.customers.find((c) => (
          c.companyId === where.companyId && (
            (where.id && c.id === where.id) ||
            (where.phone && c.phone === where.phone) ||
            (variants.length && (variants.includes(c.phone) || variants.includes(c.phoneNormalized)))
          )
        )) || null;
      },
      findMany: async ({ where }) => state.customers.filter((c) => c.companyId === where.companyId),
      create: async ({ data }) => {
        const row = { id: `cust_${state.customers.length + 1}`, assignedToId: null, ...data };
        state.customers.push(row);
        state.mutations.push({ op: 'customer.create', id: row.id });
        return row;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const c of state.customers) {
          if (c.id === where.id && c.companyId === where.companyId) {
            Object.assign(c, data);
            count += 1;
          }
        }
        if (count > 0) state.mutations.push({ op: 'customer.updateMany', id: where.id });
        return { count };
      },
    },
    conversation: { findFirst: async () => null },
    activityLog: {
      create: async ({ data }) => {
        const entry = { id: `log_${state.activityLogs.length + 1}`, createdAt: new Date(), ...data };
        state.activityLogs.push(entry);
        return entry;
      },
    },
    shiftAssignment: {
      findFirst: async ({ where }) => {
        const shift = state.shifts.get(where.userId);
        if (!shift) return null;
        return { id: `sa_${where.userId}`, userId: where.userId, companyId: where.companyId, shift };
      },
    },
    $transaction: (fn) => {
      const run = txChain.then(async () => {
        const snapshot = {
          companies: new Map(state.companies),
          customers: structuredClone(state.customers),
          requests: structuredClone(state.requests),
          attendees: structuredClone(state.attendees),
          assignments: structuredClone(state.assignments),
          activityLogs: structuredClone(state.activityLogs),
          mutations: structuredClone(state.mutations),
          lockCalls: structuredClone(state.lockCalls),
        };
        state.activeTx += 1;
        if (state.activeTx > state.maxActiveTx) state.maxActiveTx = state.activeTx;
        try {
          const result = await fn(prisma);
          maybeFail({ kind: 'commit' });
          return result;
        } catch (err) {
          state.companies = snapshot.companies;
          restoreArray('customers', snapshot.customers);
          restoreArray('requests', snapshot.requests);
          restoreArray('attendees', snapshot.attendees);
          restoreArray('assignments', snapshot.assignments);
          restoreArray('activityLogs', snapshot.activityLogs);
          restoreArray('mutations', snapshot.mutations);
          restoreArray('lockCalls', snapshot.lockCalls);
          throw err;
        } finally {
          state.activeTx -= 1;
        }
      });
      txChain = run.then(() => {}, () => {});
      return run;
    },
    $executeRawUnsafe: async (sql, ...params) => {
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) return 1;
      maybeFail({ kind: 'execute', sql, params });
      if (sql.includes('pg_advisory_xact_lock')) {
        state.lockCalls.push(params[0]);
        return 1;
      }
      if (sql.includes('INSERT INTO "education_demo_requests"')) {
        const [
          id, companyId, customerId, studentName, guardianName, phone,
          age, grade, locationPreference, branchId, preferredBranch,
          notes, sourceChannel, registeredByType, registeredByName, conversationId,
        ] = params;
        state.requests.push({
          id, companyId, customerId, studentName, guardianName, phone,
          age, grade, locationPreference, branchId, preferredBranch,
          followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, assignedToName: null,
          assignedAt: null, leadAssignedAt: null, assignmentStrategy: null,
          notes, sourceChannel, registeredByType, registeredByName, conversationId,
          createdAt: nowIso(), updatedAt: nowIso(),
        });
        state.mutations.push({ op: 'request.insert', id });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"leadAssignedAt"')) {
        const [assignedToId, assignedToName, recordId, companyId, strategy] = params;
        const row = findRequest(recordId, companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId || null;
        row.assignedToName = assignedToName || null;
        row.leadAssignedAt = assignedToId ? new Date() : null;
        row.assignmentStrategy = strategy || null;
        row.updatedAt = new Date();
        state.mutations.push({ op: 'request.assign', id: recordId });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_attendees"') && sql.includes('"leadAssignedAt"')) {
        const [assignedToId, assignedToName, recordId, companyId, strategy] = params;
        const row = findAttendee(recordId, companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId || null;
        row.assignedToName = assignedToName || null;
        row.leadAssignedAt = assignedToId ? new Date() : null;
        row.assignmentStrategy = strategy || null;
        row.updatedAt = new Date();
        state.mutations.push({ op: 'attendee.assign', id: recordId });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_lead_assignments"') && sql.includes('SET "isActive" = FALSE')) {
        const [companyId, kind, recordId] = params;
        let count = 0;
        for (const row of state.assignments) {
          if (row.companyId === companyId && row.kind === kind && row.recordId === recordId && row.isActive) {
            row.isActive = false;
            count += 1;
          }
        }
        return count;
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
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"assignedDemoDayId"')) {
        const [demoDayId, attendeeId, recordId, companyId] = params;
        const row = findRequest(recordId, companyId);
        if (row) {
          row.assignedDemoDayId = demoDayId;
          row.assignedAttendeeId = attendeeId;
          row.assignedAt = new Date();
        }
        return row ? 1 : 0;
      }
      return 1;
    },
    $queryRawUnsafe: async (sql, ...params) => {
      maybeFail({ kind: 'query', sql, params });
      if (sql.includes('pg_advisory_xact_lock')) {
        state.lockCalls.push(params[0]);
        return [];
      }
      if (sql.includes('sticky_owner_lookup')) {
        const [companyId, recordId, phoneKey, since] = params;
        const candidates = [];
        for (const row of state.requests) {
          if (row.companyId !== companyId || !row.assignedToId) continue;
          if (recordId && row.id === recordId) continue;
          const digits = String(row.phone || '').replace(/\D/g, '');
          if (digits.slice(-9) !== phoneKey) continue;
          candidates.push({ userId: row.assignedToId, assignedAtTs: assignedTime(row) });
        }
        for (const row of state.attendees) {
          if (row.companyId !== companyId || !row.assignedToId) continue;
          if (recordId && row.id === recordId) continue;
          const digits = String(row.phone || '').replace(/\D/g, '');
          if (digits.slice(-9) !== phoneKey) continue;
          candidates.push({ userId: row.assignedToId, assignedAtTs: assignedTime(row) });
        }
        const sinceMs = new Date(since).getTime();
        const filtered = candidates
          .filter((c) => c.assignedAtTs.getTime() >= sinceMs)
          .sort((a, b) => b.assignedAtTs.getTime() - a.assignedAtTs.getTime());
        return filtered.length ? [filtered[0]] : [];
      }
      if (sql.includes('"assignedTs"')) {
        const [companyId, dayStart] = params;
        const startMs = new Date(dayStart).getTime();
        const counts = new Map();
        const add = (row) => {
          if (row.companyId !== companyId || !row.assignedToId) return;
          if (assignedTime(row).getTime() < startMs) return;
          counts.set(row.assignedToId, (counts.get(row.assignedToId) || 0) + 1);
        };
        state.requests.forEach(add);
        state.attendees.forEach(add);
        return Array.from(counts.entries()).map(([userId, cnt]) => ({ userId, cnt }));
      }
      if (sql.includes('GROUP BY "assignedToId"')) {
        const companyId = params[0];
        const counts = new Map();
        for (const r of state.requests) {
          if (r.companyId === companyId && r.assignedToId && !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW')) {
            counts.set(r.assignedToId, (counts.get(r.assignedToId) || 0) + 1);
          }
        }
        for (const a of state.attendees) {
          if (a.companyId === companyId && a.assignedToId && ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus || 'REGISTERED')) {
            counts.set(a.assignedToId, (counts.get(a.assignedToId) || 0) + 1);
          }
        }
        return Array.from(counts.entries()).map(([userId, cnt]) => ({ userId, cnt }));
      }
      if (sql.includes('FROM "branches"')) {
        return state.branches;
      }
      if (sql.includes('FROM "education_demo_requests" r')) {
        return [];
      }
      if (sql.includes('FROM "education_demo_requests"') && /WHERE\s+"companyId"\s*=\s*\$1\s+AND\s+"?id"?\s*=\s*\$2/.test(sql)) {
        const [companyId, recordId] = params;
        const row = findRequest(recordId, companyId);
        return row ? [mapRequestForSelect(row)] : [];
      }
      if (sql.includes('FROM "education_demo_requests"') && /WHERE\s+(?:"?id"?)\s*=\s*\$1\s+AND\s+"companyId"\s*=\s*\$2/.test(sql)) {
        const [recordId, companyId] = params;
        const row = findRequest(recordId, companyId);
        return row ? [mapRequestForSelect(row)] : [];
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('AND "assignedToId" IS NULL')) {
        const companyId = params[0];
        return state.requests
          .filter((r) => r.companyId === companyId && !r.assignedToId && !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW'))
          .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          .map(mapRequestForSelect);
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('AND "assignedToId" = $2')) {
        const [companyId, fromId] = params;
        return state.requests
          .filter((r) => r.companyId === companyId && r.assignedToId === fromId && !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW'))
          .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          .map(mapRequestForSelect);
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('WHERE "companyId" = $1')) {
        const companyId = params[0];
        return state.requests
          .filter((r) => r.companyId === companyId)
          .map(mapRequestForSelect);
      }
      if (sql.includes('FROM "education_demo_attendees" a') && /WHERE a\."companyId"\s*=\s*\$1\s+AND a\."id"\s*=\s*\$2/.test(sql)) {
        const [companyId, recordId] = params;
        const row = findAttendee(recordId, companyId);
        return row ? [mapAttendeeForSelect(row)] : [];
      }
      if (sql.includes('FROM "education_demo_attendees" a') && /WHERE a\."id"\s*=\s*\$1\s+AND a\."companyId"\s*=\s*\$2/.test(sql)) {
        const [recordId, companyId] = params;
        const row = findAttendee(recordId, companyId);
        return row ? [mapAttendeeForSelect(row)] : [];
      }
      if (sql.includes('FROM "education_demo_attendees" a') && sql.includes('AND a."assignedToId" = $2')) {
        const [companyId, fromId] = params;
        return state.attendees
          .filter((a) => a.companyId === companyId && a.assignedToId === fromId && ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus || 'REGISTERED'))
          .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          .map(mapAttendeeForSelect);
      }
      if (sql.includes('FROM "education_demo_attendees" a') && sql.includes('a."assignedToId" IS NULL')) {
        const companyId = params[0];
        return state.attendees
          .filter((a) => a.companyId === companyId && !a.assignedToId && ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus || 'REGISTERED'))
          .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          .map(mapAttendeeForSelect);
      }
      if (sql.includes('FROM "education_demo_attendees"') && sql.includes('WHERE "companyId" = $1')) {
        const companyId = params[0];
        return state.attendees
          .filter((a) => a.companyId === companyId)
          .map(mapAttendeeForSelect);
      }
      if (sql.includes('FROM "education_demo_attendees"') && /WHERE "id"\s*=\s*\$1\s+AND "companyId"\s*=\s*\$2/.test(sql)) {
        const [recordId, companyId] = params;
        const row = findAttendee(recordId, companyId);
        return row ? [mapAttendeeForSelect(row)] : [];
      }
      if (sql.includes('FROM "education_demo_attendees"')) {
        return [];
      }
      return [];
    },
  };

  return { prisma, state };
}

function setRawConfig(db, companyId, distributionConfig) {
  const existing = db.state.companies.get(companyId);
  const settings = parseSettings(existing);
  settings.demoDayLeadDistribution = distributionConfig;
  db.state.companies.set(companyId, JSON.stringify(settings));
}

function resetEphemeralState(state) {
  state.requests.length = 0;
  state.attendees.length = 0;
  state.assignments.length = 0;
  state.activityLogs.length = 0;
  state.mutations.length = 0;
  state.customers.length = 0;
  state.notifications.length = 0;
  state.lockCalls.length = 0;
  state.activeTx = 0;
  state.maxActiveTx = 0;
}

/* ------------------------------------------------------------------ */
/* 1. Existing controller / legacy behavior coverage                  */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — config validation, round-robin, branch routing, least-load & controller hooks', async (t) => {
  const db = createTestDb({
    companies: { cmp_edu: null },
    staff: {
      cmp_edu: makeMembers([
        ['u_rep1', 'أحمد', 'سالم'],
        ['u_rep2', 'سارة', 'محمود'],
        ['u_rep3', 'مريم', 'حسن'],
      ], 'cmp_edu'),
    },
    customers: [
      { id: 'cust_1', companyId: 'cmp_edu', phone: '01012345678', phoneNormalized: '+201012345678', firstName: 'ولي أمر', lastName: 'سيف', assignedToId: null },
    ],
    branches: [
      { id: 'br_gleem', name: 'فرع جليم', companyId: 'cmp_edu' },
      { id: 'br_fouad', name: 'فرع فؤاد', companyId: 'cmp_edu' },
    ],
  });
  const notifications = stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  const ownerUser = { id: 'usr_owner', companyId: 'cmp_edu', role: 'OWNER', name: 'مصطفى' };

  await t.test('filters invalid/foreign user IDs when saving settings and supports BRANCH_ROUND_ROBIN', async () => {
    const res = mockRes();
    await registrationsController.updateLeadDistributionSettings(
      {
        user: ownerUser,
        body: {
          enabled: true,
          strategy: 'BRANCH_ROUND_ROBIN',
          assigneeUserIds: ['u_rep1', 'u_foreign_other_company', 'u_rep2'],
          branchAssignees: {
            br_gleem: ['u_rep2', 'u_rep3', 'u_foreign'],
          },
        },
      },
      res
    );

    assert.strictEqual(res.state.statusCode, 200);
    assert.strictEqual(res.state.body.success, true);
    assert.deepStrictEqual(res.state.body.data.assigneeUserIds, ['u_rep1', 'u_rep2']);
    assert.deepStrictEqual(res.state.body.data.branchAssignees, { br_gleem: ['u_rep2', 'u_rep3'] });
    assert.strictEqual(res.state.body.data.fallbackMode, 'UNASSIGNED_ALERT');
  });

  await t.test('auto-assigns incoming Demo Day requests via branch pool & round-robin, syncing CRM Customer', async () => {
    const r1 = mockRes();
    await registrationsController.createDemoDayRequest(
      {
        user: ownerUser,
        body: { studentName: 'آدم', phone: '01012345678', branchId: 'br_gleem' },
      },
      r1
    );
    assert.strictEqual(r1.state.statusCode, 201);
    assert.strictEqual(r1.state.body.data.assignedToId, 'u_rep2');
    assert.strictEqual(r1.state.body.data.assignedToName, 'سارة محمود');
    assert.strictEqual(db.state.customers[0].assignedToId, 'u_rep2');
    assert.ok(notifications.some((n) => n.userId === 'u_rep2' && n.type === 'EDUCATION_DEMO_LEAD_ASSIGNED'));
    const savedRow = db.state.requests.find((r) => r.studentName === 'آدم');
    assert.ok(savedRow.leadAssignedAt, 'leadAssignedAt should be written');
    assert.strictEqual(savedRow.assignmentStrategy, 'BRANCH_ROUND_ROBIN');

    const r2 = mockRes();
    await registrationsController.createDemoDayRequest(
      {
        user: ownerUser,
        body: { studentName: 'لينا', phone: '01022223333', branchId: 'br_gleem' },
      },
      r2
    );
    assert.strictEqual(r2.state.statusCode, 201);
    assert.strictEqual(r2.state.body.data.assignedToId, 'u_rep3');

    const r3 = mockRes();
    await registrationsController.createDemoDayRequest(
      {
        user: ownerUser,
        body: { studentName: 'يوسف', phone: '01044445555', branchId: 'br_fouad' },
      },
      r3
    );
    assert.strictEqual(r3.state.statusCode, 201);
    assert.strictEqual(r3.state.body.data.assignedToId, 'u_rep1');
  });

  await t.test('distributes unassigned leads on demand and supports manual reassignment', async () => {
    db.state.requests.push({
      id: 'dreq_unassigned_1',
      companyId: 'cmp_edu',
      customerId: 'cust_1',
      studentName: 'عمر',
      phone: '01077778888',
      branchId: 'br_gleem',
      locationPreference: 'OFFLINE',
      followUpStatus: 'NEW',
      assignedAttendeeId: null,
      assignedToId: null,
      assignedToName: null,
      createdAt: new Date().toISOString(),
    });

    const runRes = mockRes();
    await registrationsController.runLeadDistribution({ user: ownerUser }, runRes);
    assert.strictEqual(runRes.state.statusCode, 200);
    assert.strictEqual(runRes.state.body.data.distributedCount, 1);
    const updatedRow = db.state.requests.find((r) => r.id === 'dreq_unassigned_1');
    assert.ok(updatedRow.assignedToId);
    assert.ok(db.state.assignments.some((a) => a.recordId === 'dreq_unassigned_1' && a.isActive));

    const manualRes = mockRes();
    await registrationsController.assignRegistrationAssignee(
      { user: ownerUser, params: { kind: 'DEMO_REQUEST', id: 'dreq_unassigned_1' }, body: { assignedToId: 'u_rep1' } },
      manualRes
    );
    assert.strictEqual(manualRes.state.statusCode, 200);
    assert.strictEqual(updatedRow.assignedToId, 'u_rep1');
    assert.strictEqual(updatedRow.assignedToName, 'أحمد سالم');
    const history = db.state.assignments.filter((a) => a.recordId === 'dreq_unassigned_1');
    assert.strictEqual(history.filter((a) => a.isActive).length, 1);
    assert.ok(history.some((a) => a.fromUserId && a.toUserId === 'u_rep1' && a.isActive));
  });

  await t.test('pickNextCandidate supports LEAST_LOAD strategy', () => {
    const pick = distributionService.pickNextCandidate({
      config: {
        enabled: true,
        strategy: 'LEAST_LOAD',
        assigneeUserIds: ['u_rep1', 'u_rep2', 'u_rep3'],
        branchAssignees: {},
        lastAssignedUserId: null,
        lastAssignedByBranch: {},
      },
      staffList: [
        { id: 'u_rep1', name: 'A', activeLoad: 5 },
        { id: 'u_rep2', name: 'B', activeLoad: 1 },
        { id: 'u_rep3', name: 'C', activeLoad: 3 },
      ],
    });
    assert.strictEqual(pick.candidate.id, 'u_rep2');
  });

  await t.test('saving a lead still succeeds when distribution throws', async () => {
    const originalAutoAssign = distributionService.autoAssignDemoLead;
    distributionService.autoAssignDemoLead = async () => {
      throw new Error('distribution boom');
    };
    try {
      const res = mockRes();
      await registrationsController.createDemoDayRequest(
        {
          user: ownerUser,
          body: { studentName: 'حالة فشل التوزيع', phone: '01099998888', branchId: 'br_gleem' },
        },
        res
      );
      assert.strictEqual(res.state.statusCode, 201);
      const row = db.state.requests.find((r) => r.studentName === 'حالة فشل التوزيع');
      assert.ok(row, 'lead request should still be saved');
      assert.strictEqual(row.assignedToId, null);
    } finally {
      distributionService.autoAssignDemoLead = originalAutoAssign;
    }
  });
});

/* ------------------------------------------------------------------ */
/* 2. All strategies (pure selection)                                 */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — strategies ROUND_ROBIN, WEIGHTED, QUOTA_BATCH, RULE_BASED, online/shift/working hours', () => {
  const staff = [
    { id: 'a', name: 'A', role: 'AGENT', activeLoad: 0, dailyAssignedCount: 0, online: true, availability: 'available', onShift: true, withinWorkingHours: true },
    { id: 'b', name: 'B', role: 'AGENT', activeLoad: 0, dailyAssignedCount: 0, online: false, availability: 'available', onShift: true, withinWorkingHours: true },
    { id: 'c', name: 'C', role: 'AGENT', activeLoad: 0, dailyAssignedCount: 0, online: true, availability: 'offline', onShift: false, withinWorkingHours: false },
  ];

  // ROUND_ROBIN rotates from lastAssignedUserId
  const rrConfig = { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['a', 'b', 'c'], lastAssignedUserId: 'b' };
  assert.strictEqual(distributionService.pickNextCandidate({ config: rrConfig, staffList: staff }).candidate.id, 'c');
  rrConfig.lastAssignedUserId = 'c';
  assert.strictEqual(distributionService.pickNextCandidate({ config: rrConfig, staffList: staff }).candidate.id, 'a');

  // WEIGHTED: 50/25/25 over 8 leads -> 4/2/2
  const weightedConfig = {
    enabled: true,
    strategy: 'WEIGHTED',
    assigneeUserIds: ['a', 'b', 'c'],
    memberWeights: { a: 50, b: 25, c: 25 },
  };
  const counts = { a: 0, b: 0, c: 0 };
  const weightedStaff = staff.map((s) => ({ ...s, dailyAssignedCount: 0 }));
  for (let i = 0; i < 8; i += 1) {
    const pick = distributionService.pickNextCandidate({ config: weightedConfig, staffList: weightedStaff });
    assert.ok(pick.candidate);
    counts[pick.candidate.id] += 1;
    weightedConfig.lastAssignedUserId = pick.candidate.id;
    weightedStaff.find((s) => s.id === pick.candidate.id).dailyAssignedCount += 1;
  }
  assert.deepStrictEqual(counts, { a: 4, b: 2, c: 2 });

  // QUOTA_BATCH: first member fills daily quota then second, daily cap blocks after quotas exhausted
  const quotaConfig = {
    enabled: true,
    strategy: 'QUOTA_BATCH',
    assigneeUserIds: ['a', 'b'],
    memberDailyQuotas: { a: 2, b: 2 },
  };
  const quotaStaff = staff.map((s) => ({ ...s, activeLoad: 0, dailyAssignedCount: 0 }));
  const sequence = [];
  for (let i = 0; i < 5; i += 1) {
    const pick = distributionService.pickNextCandidate({ config: quotaConfig, staffList: quotaStaff });
    sequence.push(pick.candidate ? pick.candidate.id : null);
    if (pick.candidate) {
      quotaConfig.lastAssignedUserId = pick.candidate.id;
      quotaStaff.find((s) => s.id === pick.candidate.id).dailyAssignedCount += 1;
    }
  }
  assert.deepStrictEqual(sequence, ['a', 'a', 'b', 'b', null]);

  // RULE_BASED: priority, branch/location/channel/age match and custom strategy per rule
  const ruleConfig = {
    enabled: true,
    strategy: 'RULE_BASED',
    rules: [
      {
        id: 'rule_low_priority',
        name: 'Fallback rule',
        priority: 20,
        match: { branchIds: ['br_1'] },
        strategy: 'LEAST_LOAD',
        assigneeUserIds: ['c'],
      },
      {
        id: 'rule_high_priority',
        name: 'Gleem offline facebook kids',
        priority: 10,
        match: {
          branchIds: ['br_1'],
          locationTypes: ['OFFLINE'],
          sourceChannels: ['FACEBOOK'],
          ageMin: 6,
          ageMax: 12,
        },
        strategy: 'ROUND_ROBIN',
        assigneeUserIds: ['b'],
      },
    ],
  };
  const matched = distributionService.pickNextCandidate({
    config: ruleConfig,
    staffList: staff,
    lead: { branchId: 'br_1', locationPreference: 'OFFLINE', sourceChannel: 'FACEBOOK', age: 9 },
  });
  assert.strictEqual(matched.candidate.id, 'b');
  assert.strictEqual(matched.ruleName, 'Gleem offline facebook kids');
  assert.strictEqual(matched.ruleId, 'rule_high_priority');

  const lowerPriority = distributionService.pickNextCandidate({
    config: ruleConfig,
    staffList: staff,
    lead: { branchId: 'br_1', locationPreference: 'ONLINE', sourceChannel: 'FACEBOOK', age: 9 },
  });
  assert.strictEqual(lowerPriority.candidate.id, 'c');
  assert.strictEqual(lowerPriority.ruleId, 'rule_low_priority');

  const unmatched = distributionService.pickNextCandidate({
    config: ruleConfig,
    staffList: staff,
    lead: { branchId: 'br_other' },
  });
  assert.strictEqual(unmatched.candidate, null);
  assert.strictEqual(unmatched.reason, 'no_matching_rule');

  // Online status
  const onlinePick = distributionService.pickNextCandidate({
    config: { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['a', 'b'], respectOnlineStatus: true },
    staffList: staff,
  });
  assert.strictEqual(onlinePick.candidate.id, 'a');
  const offlinePick = distributionService.pickNextCandidate({
    config: { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['b', 'c'], respectOnlineStatus: true },
    staffList: staff,
  });
  assert.strictEqual(offlinePick.candidate, null);

  // HR shift flag
  const shiftPick = distributionService.pickNextCandidate({
    config: { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['a', 'b', 'c'], respectHrShifts: true },
    staffList: staff,
  });
  assert.strictEqual(shiftPick.candidate.id, 'a');

  // Working hours flag/helper
  const insideDate = new Date('2026-01-05T10:00:00.000Z'); // Monday 12:00 Cairo
  assert.strictEqual(distributionService.isWithinWorkingHours({
    enabled: true, timezone: 'Africa/Cairo', days: ['MON'], start: '09:00', end: '13:00',
  }, insideDate, 'Africa/Cairo'), true);
  assert.strictEqual(distributionService.isWithinWorkingHours({
    enabled: true, timezone: 'Africa/Cairo', days: ['MON'], start: '13:00', end: '15:00',
  }, insideDate, 'Africa/Cairo'), false);
  assert.strictEqual(distributionService.isWithinWorkingHours({
    enabled: true, timezone: 'Africa/Cairo', days: ['TUE'], start: '09:00', end: '13:00',
  }, insideDate, 'Africa/Cairo'), false);

  const workingPick = distributionService.pickNextCandidate({
    config: {
      enabled: true,
      strategy: 'ROUND_ROBIN',
      assigneeUserIds: ['a', 'c'],
      workingHours: { enabled: true, timezone: 'Africa/Cairo', days: [], start: '00:00', end: '23:59' },
    },
    staffList: staff,
  });
  assert.strictEqual(workingPick.candidate.id, 'a');
});

/* ------------------------------------------------------------------ */
/* 3. Limits (maxOpenLeads + dailyCap/memberDailyQuotas) & isolation */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — enforces maxOpenLeads, dailyCap, quotas and keeps companies isolated', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null, cmp_b: null },
    staff: {
      cmp_a: makeMembers([
        ['u_a1', 'أحمد', 'سالم'],
        ['u_a2', 'سارة', 'محمود'],
      ], 'cmp_a'),
      cmp_b: makeMembers([
        ['u_b1', 'منة', 'طارق'],
      ], 'cmp_b'),
    },
  });
  stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    maxOpenLeads: 1,
  });
  setRawConfig(db, 'cmp_b', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_b1'],
  });

  const base = Date.now();
  db.state.requests.push(
    { id: 'r_a1', companyId: 'cmp_a', studentName: 'A1', phone: '01000000001', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(base).toISOString() },
    { id: 'r_a2', companyId: 'cmp_a', studentName: 'A2', phone: '01000000002', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(base + 1000).toISOString() },
    { id: 'r_a3', companyId: 'cmp_a', studentName: 'A3', phone: '01000000003', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(base + 2000).toISOString() },
    { id: 'r_b1', companyId: 'cmp_b', studentName: 'B1', phone: '01000000009', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(base + 3000).toISOString() }
  );

  const firstRun = await distributionService.distributeUnassignedLeads('cmp_a', db.prisma);
  assert.strictEqual(firstRun.distributedCount, 2);
  assert.strictEqual(firstRun.skippedCount, 1);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a1').assignedToId, 'u_a1');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a2').assignedToId, 'u_a2');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a3').assignedToId, null);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_b1').assignedToId, null, 'company B lead must stay untouched by company A run');

  // dailyCap (both already have 1 assignment today)
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    dailyCap: 1,
  });
  db.state.requests.push({
    id: 'r_a4', companyId: 'cmp_a', studentName: 'A4', phone: '01000000004',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date(base + 4000).toISOString(),
  });
  const cappedRun = await distributionService.distributeUnassignedLeads('cmp_a', db.prisma);
  assert.strictEqual(cappedRun.distributedCount, 0);
  assert.strictEqual(cappedRun.skippedCount, 2, 'r_a3 and r_a4 are both skipped when both reps hit dailyCap');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a4').assignedToId, null);

  // member quota overrides dailyCap: u_a1 still blocked at 1, u_a2 has quota 5
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    dailyCap: 1,
    memberDailyQuotas: { u_a1: 1, u_a2: 5 },
  });
  const quotaRun = await distributionService.distributeUnassignedLeads('cmp_a', db.prisma);
  assert.strictEqual(quotaRun.distributedCount, 2, 'r_a3 and r_a4 assigned to u_a2 whose member quota is 5');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a3').assignedToId, 'u_a2');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_a4').assignedToId, 'u_a2');

  // Company B run only sees company B
  const runB = await distributionService.distributeUnassignedLeads('cmp_b', db.prisma);
  assert.strictEqual(runB.distributedCount, 1);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_b1').assignedToId, 'u_b1');
  assert.ok(db.state.lockCalls.some((key) => key.includes('cmp_a')));
  assert.ok(db.state.lockCalls.some((key) => key.includes('cmp_b')));
});

/* ------------------------------------------------------------------ */
/* 4. Fallback modes, sticky owner, HR shifts, online status          */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — fallback modes, sticky owner, HR shifts and online status', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null, cmp_b: null },
    staff: {
      cmp_a: makeMembers([
        ['u_a1', 'أحمد', 'سالم'],
        ['u_a2', 'سارة', 'محمود'],
        ['u_a3', 'مريم', 'حسن'],
        ['u_sup', 'محمود', 'المشرف', 'MANAGER'],
      ], 'cmp_a'),
      cmp_b: makeMembers([
        ['u_b1', 'منة', 'طارق'],
      ], 'cmp_b'),
    },
  });
  const notifications = stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  // Sticky owner: same normalized phone, previous owner within window, scoped to company
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    stickyOwnerEnabled: true,
    stickyOwnerDays: 60,
  });
  const now = Date.now();
  db.state.requests.push(
    {
      id: 'r_sticky_old', companyId: 'cmp_a', studentName: 'قديم', phone: '01012345678',
      followUpStatus: 'PHONE_CONFIRMED', assignedAttendeeId: null,
      assignedToId: 'u_a2', assignedToName: 'سارة محمود',
      leadAssignedAt: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'r_sticky_new', companyId: 'cmp_a', studentName: 'جديد', phone: '+20 101 234 5678',
      followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
      createdAt: new Date(now).toISOString(),
    }
  );
  // Another company has a newer assignment with same phone; must not win
  db.state.requests.push({
    id: 'r_b_same_phone', companyId: 'cmp_b', studentName: 'شركة تانية', phone: '01012345678',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: 'u_b1', assignedToName: 'منة طارق',
    leadAssignedAt: new Date(now).toISOString(), createdAt: new Date(now - 5000).toISOString(),
  });

  const stickyRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a',
    kind: 'DEMO_REQUEST',
    recordId: 'r_sticky_new',
    phone: '+20 101 234 5678',
    studentName: 'جديد',
    prismaClient: db.prisma,
  });
  assert.strictEqual(stickyRes.assigned, true);
  assert.strictEqual(stickyRes.assignedToId, 'u_a2');
  assert.strictEqual(stickyRes.strategy, 'STICKY_OWNER');
  const stickyRow = db.state.requests.find((r) => r.id === 'r_sticky_new');
  assert.strictEqual(stickyRow.assignmentStrategy, 'STICKY_OWNER');
  assert.ok(stickyRow.leadAssignedAt);

  // Fallback UNASSIGNED_ALERT with supervisor notification
  resetEphemeralState(db.state);
  notifications.length = 0;
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1'],
    maxOpenLeads: 1,
    fallbackMode: 'UNASSIGNED_ALERT',
    supervisorUserIds: ['u_sup'],
  });
  db.state.requests.push(
    { id: 'r_busy_a1', companyId: 'cmp_a', studentName: 'مشغول', phone: '01000001001', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: 'u_a1', assignedToName: 'أحمد سالم', leadAssignedAt: new Date().toISOString(), createdAt: new Date().toISOString() },
    { id: 'r_fail_alert', companyId: 'cmp_a', studentName: 'فشل', phone: '01000001002', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date().toISOString() }
  );
  const alertRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_fail_alert',
    prismaClient: db.prisma,
  });
  assert.strictEqual(alertRes.assigned, false);
  assert.strictEqual(alertRes.reason, 'no_candidates');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_fail_alert').assignedToId, null);
  assert.strictEqual(db.state.assignments.filter((a) => a.recordId === 'r_fail_alert').length, 0);
  assert.ok(notifications.some((n) => n.userId === 'u_sup' && n.type === 'EDUCATION_DEMO_LEAD_UNASSIGNED'));

  // Fallback SUPERVISOR
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1'],
    maxOpenLeads: 1,
    fallbackMode: 'SUPERVISOR',
    supervisorUserIds: ['u_sup'],
  });
  const supRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_fail_alert',
    prismaClient: db.prisma,
  });
  assert.strictEqual(supRes.assigned, true);
  assert.strictEqual(supRes.assignedToId, 'u_sup');
  assert.strictEqual(supRes.strategy, 'SUPERVISOR');
  assert.strictEqual(supRes.fallback, 'SUPERVISOR');

  // Fallback GENERAL_POOL (branch pool exhausted -> general assignee pool)
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'BRANCH_ROUND_ROBIN',
    assigneeUserIds: ['u_a3'],
    branchAssignees: { br_gleem: ['u_a1'] },
    maxOpenLeads: 1,
    fallbackMode: 'GENERAL_POOL',
  });
  db.state.requests.push({
    id: 'r_fail_general', companyId: 'cmp_a', studentName: 'عام', phone: '01000001003',
    branchId: 'br_gleem', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  const generalRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_fail_general',
    branchId: 'br_gleem', prismaClient: db.prisma,
  });
  assert.strictEqual(generalRes.assigned, true);
  assert.strictEqual(generalRes.assignedToId, 'u_a3');
  assert.strictEqual(generalRes.fallback, 'GENERAL_POOL');

  // HR shift resolver: only u1 has an active shift today
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    respectHrShifts: true,
  });
  db.state.shifts.set('u_a1', { startTime: '00:00', endTime: '23:59' });
  db.state.requests.push({
    id: 'r_shift', companyId: 'cmp_a', studentName: 'شيفت', phone: '01000002001',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  const shiftRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_shift',
    prismaClient: db.prisma,
  });
  assert.strictEqual(shiftRes.assigned, true);
  assert.strictEqual(shiftRes.assignedToId, 'u_a1');

  // Working hours engine filter (day excluded -> no candidate)
  resetEphemeralState(db.state);
  const cairoWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' })
    .format(new Date()).toUpperCase().slice(0, 3);
  const otherDay = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].find((d) => d !== cairoWeekday);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    workingHours: { enabled: true, timezone: 'Africa/Cairo', days: [otherDay], start: '00:00', end: '23:59' },
  });
  db.state.requests.push({
    id: 'r_hours', companyId: 'cmp_a', studentName: 'ساعات', phone: '01000002002',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  const hoursRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_hours',
    prismaClient: db.prisma,
  });
  assert.strictEqual(hoursRes.assigned, false);
  assert.strictEqual(hoursRes.reason, 'no_candidates');

  // Online status using socketService.isUserOnline
  resetEphemeralState(db.state);
  const socketService = require('../../services/socketService');
  const originalIsUserOnline = socketService.isUserOnline;
  socketService.isUserOnline = (userId) => userId === 'u_a2';
  t.after(() => {
    socketService.isUserOnline = originalIsUserOnline;
  });
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u_a1', 'u_a2'],
    respectOnlineStatus: true,
  });
  db.state.requests.push({
    id: 'r_online', companyId: 'cmp_a', studentName: 'أونلاين', phone: '01000002003',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  const onlineRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_online',
    prismaClient: db.prisma,
  });
  assert.strictEqual(onlineRes.assigned, true);
  assert.strictEqual(onlineRes.assignedToId, 'u_a2');
  socketService.isUserOnline = originalIsUserOnline;
});

/* ------------------------------------------------------------------ */
/* 5. simulateDistribution (no writes), bulkAssignLeads, rebalance    */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — simulate writes nothing, bulk assign capped at 100, rebalance splits evenly', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null, cmp_b: null },
    staff: {
      cmp_a: makeMembers([
        ['u1', 'أحمد', 'سالم'],
        ['u2', 'سارة', 'محمود'],
        ['u3', 'مريم', 'حسن'],
      ], 'cmp_a'),
      cmp_b: makeMembers([
        ['ub1', 'منة', 'طارق'],
      ], 'cmp_b'),
    },
  });
  const notifications = stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  const now = Date.now();
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    maxOpenLeads: 1,
  });
  db.state.requests.push({
    id: 'r_busy', companyId: 'cmp_a', studentName: 'مشغول', phone: '01000000011',
    followUpStatus: 'NEW', assignedAttendeeId: null,
    assignedToId: 'u1', assignedToName: 'أحمد سالم',
    leadAssignedAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString(),
  });

  // simulateDistribution: dry run, zero mutations/notifications
  const beforeSettings = db.state.companies.get('cmp_a');
  const beforeRequests = JSON.stringify(db.state.requests);
  db.state.mutations.length = 0;
  notifications.length = 0;
  const simulated = await distributionService.simulateDistribution('cmp_a', {
    branchId: 'br_gleem',
    locationPreference: 'OFFLINE',
    sourceChannel: 'FACEBOOK',
    age: 8,
    phone: '01000000012',
    studentName: 'محاكاة',
  }, db.prisma);
  assert.strictEqual(simulated.assigned, true);
  assert.strictEqual(simulated.assignedToId, 'u2');
  assert.strictEqual(simulated.strategy, 'ROUND_ROBIN');
  const u1Diag = simulated.staff.find((s) => s.id === 'u1');
  const u2Diag = simulated.staff.find((s) => s.id === 'u2');
  assert.strictEqual(u1Diag.eligible, false);
  assert.strictEqual(u1Diag.excludedReason, 'max_open_leads');
  assert.strictEqual(u2Diag.eligible, true);
  assert.strictEqual(u2Diag.selected, true);
  assert.strictEqual(db.state.mutations.length, 0, 'simulate must not write anything');
  assert.strictEqual(notifications.length, 0);
  assert.strictEqual(db.state.companies.get('cmp_a'), beforeSettings);
  assert.strictEqual(JSON.stringify(db.state.requests), beforeRequests);

  // bulkAssignLeads: company scoped, grouped notification, capped at 100
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    maxOpenLeads: 1,
  });
  db.state.requests.push(
    { id: 'r_bulk1', companyId: 'cmp_a', studentName: 'ب1', phone: '01000000021', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now).toISOString() },
    { id: 'r_bulk2', companyId: 'cmp_a', studentName: 'ب2', phone: '01000000022', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now + 1000).toISOString() },
    { id: 'r_other_company', companyId: 'cmp_b', studentName: 'ب3', phone: '01000000023', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now + 2000).toISOString() }
  );
  const bulkRes = await distributionService.bulkAssignLeads(
    'cmp_a',
    [
      { kind: 'DEMO_REQUEST', recordId: 'r_bulk1' },
      { kind: 'DEMO_REQUEST', recordId: 'r_bulk2' },
      { kind: 'DEMO_REQUEST', recordId: 'r_other_company' },
    ],
    'u1',
    { id: 'owner1', name: 'المالك' },
    db.prisma
  );
  assert.strictEqual(bulkRes.assignedCount, 2);
  assert.strictEqual(bulkRes.skippedCount, 1);
  assert.strictEqual(bulkRes.skipped[0].reason, 'not_found');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_bulk1').assignedToId, 'u1');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_bulk2').assignedToId, 'u1');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_bulk1').assignmentStrategy, 'BULK_ASSIGN');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_other_company').assignedToId, null);
  assert.ok(db.state.assignments.some((a) => a.recordId === 'r_bulk1' && a.fromUserId === null && a.toUserId === 'u1'));
  assert.ok(notifications.some((n) => n.type === 'EDUCATION_DEMO_LEADS_BULK_ASSIGNED' && n.userId === 'u1' && n.metadata.count === 2));
  assert.ok(db.state.activityLogs.some((l) => l.action === 'BULK_ASSIGN_DEMO_LEADS'));

  const tooMany = Array.from({ length: 101 }, (_, i) => ({ kind: 'DEMO_REQUEST', recordId: `x_${i}` }));
  await assert.rejects(
    () => distributionService.bulkAssignLeads('cmp_a', tooMany, 'u1', null, db.prisma),
    (err) => err && err.code === 'BULK_ASSIGN_LIMIT'
  );

  // rebalanceAgentLeads: 4 open leads from u3 split evenly on u1/u2, old assignment history closed
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2', 'u3'],
  });
  for (let i = 1; i <= 4; i += 1) {
    db.state.requests.push({
      id: `r_reb${i}`, companyId: 'cmp_a', studentName: `ريب${i}`, phone: `0100000003${i}`,
      followUpStatus: 'NEW', assignedAttendeeId: null,
      assignedToId: 'u3', assignedToName: 'مريم حسن',
      leadAssignedAt: new Date(now + i * 1000).toISOString(), createdAt: new Date(now + i * 1000).toISOString(),
    });
  }
  db.state.requests.push({
    id: 'r_reb_closed', companyId: 'cmp_a', studentName: 'مغلق', phone: '01000000039',
    followUpStatus: 'CANCELLED', assignedAttendeeId: null,
    assignedToId: 'u3', assignedToName: 'مريم حسن', createdAt: new Date(now).toISOString(),
  });
  const rebRes = await distributionService.rebalanceAgentLeads(
    'cmp_a',
    'u3',
    { targetUserIds: ['u1', 'u2'], actor: { id: 'owner1', name: 'المالك' } },
    db.prisma
  );
  assert.strictEqual(rebRes.reassignedCount, 4);
  assert.deepStrictEqual(rebRes.targetUserIds.sort(), ['u1', 'u2']);
  const u1Count = db.state.requests.filter((r) => r.id.startsWith('r_reb') && r.id !== 'r_reb_closed' && r.assignedToId === 'u1').length;
  const u2Count = db.state.requests.filter((r) => r.id.startsWith('r_reb') && r.id !== 'r_reb_closed' && r.assignedToId === 'u2').length;
  assert.strictEqual(u1Count, 2);
  assert.strictEqual(u2Count, 2);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_reb_closed').assignedToId, 'u3');
  const rebHistory = db.state.assignments.filter((a) => a.recordId.startsWith('r_reb') && a.recordId !== 'r_reb_closed');
  assert.strictEqual(rebHistory.filter((a) => a.isActive && a.fromUserId === 'u3').length, 4);
  assert.ok(db.state.activityLogs.some((l) => l.action === 'REBALANCE_DEMO_LEADS'));
});

/* ------------------------------------------------------------------ */
/* 6. Concurrency: two leads at the same moment + advisory lock       */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — two leads arriving at the same moment are serialized by company lock', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null },
    staff: {
      cmp_a: makeMembers([
        ['u1', 'أحمد', 'سالم'],
        ['u2', 'سارة', 'محمود'],
      ], 'cmp_a'),
    },
  });
  stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
  });
  const now = Date.now();
  db.state.requests.push(
    { id: 'r_race1', companyId: 'cmp_a', studentName: 'ر1', phone: '01000004001', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now).toISOString() },
    { id: 'r_race2', companyId: 'cmp_a', studentName: 'ر2', phone: '01000004002', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now + 1).toISOString() }
  );

  const [res1, res2] = await Promise.all([
    distributionService.autoAssignDemoLead({
      companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_race1', phone: '01000004001', studentName: 'ر1', prismaClient: db.prisma,
    }),
    distributionService.autoAssignDemoLead({
      companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_race2', phone: '01000004002', studentName: 'ر2', prismaClient: db.prisma,
    }),
  ]);

  assert.strictEqual(res1.assigned, true);
  assert.strictEqual(res2.assigned, true);
  assert.notStrictEqual(res1.assignedToId, res2.assignedToId, 'concurrent leads must not go to the same rep');
  assert.deepStrictEqual([res1.assignedToId, res2.assignedToId].sort(), ['u1', 'u2']);
  assert.strictEqual(db.state.maxActiveTx, 1, 'transactions must be serialized');
  assert.strictEqual(db.state.lockCalls.filter((key) => key.includes('cmp_a')).length, 2);
});

/* ------------------------------------------------------------------ */
/* 7. Legacy saved settings behave exactly as before                  */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — a company with today\'s saved settings behaves exactly as today', async (t) => {
  const legacyConfig = {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    branchAssignees: {},
    notifyAssignee: true,
    syncCustomerOwner: true,
    lastAssignedUserId: null,
    lastAssignedByBranch: {},
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'owner-old',
  };
  const db = createTestDb({
    companies: {
      cmp_legacy: JSON.stringify({ otherSetting: 'keep-me', demoDayLeadDistribution: legacyConfig }),
    },
    staff: {
      cmp_legacy: makeMembers([
        ['u1', 'أحمد', 'سالم'],
        ['u2', 'سارة', 'محمود'],
      ], 'cmp_legacy'),
    },
  });
  const notifications = stubNotifications(t);
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });

  const config = await distributionService.getDistributionConfig('cmp_legacy', db.prisma);
  assert.strictEqual(config.enabled, true);
  assert.strictEqual(config.strategy, 'ROUND_ROBIN');
  assert.deepStrictEqual(config.assigneeUserIds, ['u1', 'u2']);
  assert.deepStrictEqual(config.branchAssignees, {});
  assert.strictEqual(config.notifyAssignee, true);
  assert.strictEqual(config.syncCustomerOwner, true);
  assert.strictEqual(config.updatedBy, 'owner-old');
  // New settings stay neutral (identical behavior to old implementation)
  assert.strictEqual(config.maxOpenLeads, 0);
  assert.strictEqual(config.dailyCap, 0);
  assert.deepStrictEqual(config.rules, []);
  assert.deepStrictEqual(config.eligibleRoles, []);
  assert.strictEqual(config.stickyOwnerEnabled, false);
  assert.strictEqual(config.respectOnlineStatus, false);
  assert.strictEqual(config.respectHrShifts, false);
  assert.strictEqual(config.workingHours.enabled, false);
  assert.strictEqual(config.fallbackMode, 'UNASSIGNED_ALERT');

  const now = Date.now();
  db.state.requests.push(
    { id: 'r_old1', companyId: 'cmp_legacy', studentName: 'قديم1', phone: '01000005001', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now).toISOString() },
    { id: 'r_old2', companyId: 'cmp_legacy', studentName: 'قديم2', phone: '01000005002', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date(now + 1000).toISOString() }
  );

  const run = await distributionService.distributeUnassignedLeads('cmp_legacy', db.prisma);
  assert.strictEqual(run.distributedCount, 2);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_old1').assignedToId, 'u1');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_old2').assignedToId, 'u2');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_old1').assignedToName, 'أحمد سالم');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_old2').assignedToName, 'سارة محمود');
  assert.strictEqual(notifications.filter((n) => n.type === 'EDUCATION_DEMO_LEAD_ASSIGNED').length, 2);
  assert.strictEqual(notifications.filter((n) => n.type === 'EDUCATION_DEMO_LEAD_UNASSIGNED').length, 0);

  // Other company settings survive untouched in the saved JSON
  const savedSettings = JSON.parse(db.state.companies.get('cmp_legacy'));
  assert.strictEqual(savedSettings.otherSetting, 'keep-me');
  assert.strictEqual(savedSettings.demoDayLeadDistribution.enabled, true);
  assert.strictEqual(savedSettings.demoDayLeadDistribution.strategy, 'ROUND_ROBIN');
  assert.deepStrictEqual(savedSettings.demoDayLeadDistribution.assigneeUserIds, ['u1', 'u2']);
  assert.strictEqual(savedSettings.demoDayLeadDistribution.lastAssignedUserId, 'u2');

  // Empty legacy pool still returns the same reason and sends no alert
  setRawConfig(db, 'cmp_legacy', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: [],
    branchAssignees: {},
    notifyAssignee: true,
    syncCustomerOwner: true,
    lastAssignedUserId: null,
    lastAssignedByBranch: {},
  });
  const noPool = await distributionService.distributeUnassignedLeads('cmp_legacy', db.prisma);
  assert.strictEqual(noPool.distributedCount, 0);
  assert.strictEqual(noPool.skippedCount, 0);
  assert.strictEqual(noPool.reason, 'no_candidates');
  db.state.requests.push({
    id: 'r_old3', companyId: 'cmp_legacy', studentName: 'قديم3', phone: '01000005003',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date(now + 2000).toISOString(),
  });
  const autoNoPool = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_legacy', kind: 'DEMO_REQUEST', recordId: 'r_old3',
    prismaClient: db.prisma,
  });
  assert.strictEqual(autoNoPool.assigned, false);
  assert.strictEqual(autoNoPool.reason, 'no_candidates');
  assert.strictEqual(notifications.filter((n) => n.type === 'EDUCATION_DEMO_LEAD_UNASSIGNED').length, 0);
});

/* ------------------------------------------------------------------ */
/* 8. Deferred side effects after commit + direct apply notify         */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — side effects run only after commit; direct apply notifies after write', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null },
    staff: { cmp_a: makeMembers([['u1', 'أحمد', 'سالم']], 'cmp_a') },
  });
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });
  const socketEvents = stubSocket(t);
  const notifications = [];
  const observedActiveTx = [];
  notificationService.createNotification = async (payload) => {
    observedActiveTx.push(db.state.activeTx);
    notifications.push(payload);
    return { id: `n_${notifications.length}` };
  };
  t.after(() => {
    notificationService.createNotification = originalCreateNotification;
  });

  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1'],
  });
  db.state.requests.push({
    id: 'r_ok', companyId: 'cmp_a', studentName: 'ناجح', phone: '01000006001',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });

  const autoRes = await distributionService.autoAssignDemoLead({
    companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_ok', prismaClient: db.prisma,
  });
  assert.strictEqual(autoRes.assigned, true);
  assert.strictEqual(autoRes.assignedToId, 'u1');
  assert.strictEqual(notifications.length, 1);
  assert.strictEqual(notifications[0].type, 'EDUCATION_DEMO_LEAD_ASSIGNED');
  assert.strictEqual(observedActiveTx[0], 0, 'notification must fire after the transaction finished');
  assert.ok(socketEvents.some((e) => e.event === 'education:demo-lead-assigned'));
  assert.ok(db.state.activityLogs.some((l) => l.action === 'ASSIGN_DEMO_LEAD'));

  // Direct apply: notify only after its own write completed
  resetEphemeralState(db.state);
  notifications.length = 0;
  socketEvents.length = 0;
  db.state.requests.push({
    id: 'r_direct', companyId: 'cmp_a', studentName: 'مباشر', phone: '01000006002',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  let sawAssignedOnNotification = false;
  notificationService.createNotification = async (payload) => {
    const row = db.state.requests.find((r) => r.id === 'r_direct');
    sawAssignedOnNotification = Boolean(row && row.assignedToId === 'u1' && row.leadAssignedAt);
    notifications.push(payload);
    return { id: 'n_direct' };
  };
  const applied = await distributionService.applyAssignmentToRecord({
    companyId: 'cmp_a',
    kind: 'DEMO_REQUEST',
    recordId: 'r_direct',
    assignee: { id: 'u1', name: 'أحمد سالم' },
    notifyAssignee: true,
    syncCustomerOwner: false,
    prismaClient: db.prisma,
    strategy: 'MANUAL',
  });
  assert.strictEqual(applied.assignedToId, 'u1');
  assert.strictEqual(notifications.length, 1);
  assert.strictEqual(sawAssignedOnNotification, true, 'write must happen before notification');

  // Direct apply: a failed write must not notify
  resetEphemeralState(db.state);
  notifications.length = 0;
  db.state.requests.push({
    id: 'r_direct_fail', companyId: 'cmp_a', studentName: 'فشل', phone: '01000006003',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  db.state.failOn = (ctx) => (
    ctx.kind === 'execute' && ctx.sql.includes('UPDATE "education_demo_requests"') && ctx.sql.includes('"leadAssignedAt"')
      ? new Error('write failed')
      : null
  );
  await assert.rejects(
    () => distributionService.applyAssignmentToRecord({
      companyId: 'cmp_a',
      kind: 'DEMO_REQUEST',
      recordId: 'r_direct_fail',
      assignee: { id: 'u1', name: 'أحمد سالم' },
      notifyAssignee: true,
      syncCustomerOwner: false,
      prismaClient: db.prisma,
      strategy: 'MANUAL',
    }),
    /write failed/
  );
  assert.strictEqual(notifications.length, 0);
  db.state.failOn = null;

  // Commit failure: nothing was notified, no audit, no socket event, writes rolled back
  resetEphemeralState(db.state);
  notifications.length = 0;
  socketEvents.length = 0;
  db.state.requests.push({
    id: 'r_commit_fail', companyId: 'cmp_a', studentName: 'كوميت', phone: '01000006004',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  db.state.failOn = (ctx) => (ctx.kind === 'commit' ? new Error('commit failed') : null);
  await assert.rejects(
    () => distributionService.autoAssignDemoLead({
      companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_commit_fail', prismaClient: db.prisma,
    }),
    /commit failed/
  );
  assert.strictEqual(notifications.length, 0, 'no notification when commit fails');
  assert.strictEqual(socketEvents.length, 0, 'no socket event when commit fails');
  assert.strictEqual(db.state.activityLogs.length, 0, 'no audit when commit fails');
  const rolledBack = db.state.requests.find((r) => r.id === 'r_commit_fail');
  assert.strictEqual(rolledBack.assignedToId, null);
  assert.ok(!rolledBack.leadAssignedAt);
  db.state.failOn = null;
});

/* ------------------------------------------------------------------ */
/* 9. Transaction client errors propagate and roll everything back     */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — statement failures inside a transaction reject, roll back and skip side effects', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null },
    staff: {
      cmp_a: makeMembers([
        ['u1', 'أحمد', 'سالم'],
        ['u2', 'سارة', 'محمود'],
        ['u3', 'مريم', 'حسن'],
      ], 'cmp_a'),
    },
  });
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });
  const socketEvents = stubSocket(t);
  const notifications = stubNotifications(t);

  // autoAssign: saveDistributionConfig company.update failure used to be swallowed
  setRawConfig(db, 'cmp_a', { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['u1'] });
  db.state.requests.push({
    id: 'r_auto_cfg_fail', companyId: 'cmp_a', studentName: 'حفظ', phone: '01000007001',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  db.state.failOn = (ctx) => (ctx.kind === 'company.update' ? new Error('save config failed') : null);
  await assert.rejects(
    () => distributionService.autoAssignDemoLead({
      companyId: 'cmp_a', kind: 'DEMO_REQUEST', recordId: 'r_auto_cfg_fail', prismaClient: db.prisma,
    }),
    /save config failed/
  );
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_auto_cfg_fail').assignedToId, null);
  assert.strictEqual(notifications.length, 0);
  assert.strictEqual(socketEvents.length, 0);
  assert.strictEqual(db.state.activityLogs.length, 0);
  db.state.failOn = null;

  // distributeUnassignedLeads: open-request query failure used to be swallowed by .catch(() => [])
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['u1'] });
  db.state.requests.push({
    id: 'r_query_fail', companyId: 'cmp_a', studentName: 'استعلام', phone: '01000007002',
    followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null,
    createdAt: new Date().toISOString(),
  });
  db.state.failOn = (ctx) => (
    ctx.kind === 'query' && ctx.sql.includes('FROM "education_demo_requests"') && ctx.sql.includes('"assignedToId" IS NULL')
      ? new Error('query failed')
      : null
  );
  await assert.rejects(
    () => distributionService.distributeUnassignedLeads('cmp_a', db.prisma),
    /query failed/
  );
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_query_fail').assignedToId, null);
  assert.strictEqual(notifications.length, 0);
  assert.strictEqual(db.state.activityLogs.length, 0);
  db.state.failOn = null;

  // bulkAssign: second history insert fails -> first assignment rolled back too
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['u1', 'u2'] });
  db.state.requests.push(
    { id: 'r_bulk_fail1', companyId: 'cmp_a', studentName: 'ج1', phone: '01000007003', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date().toISOString() },
    { id: 'r_bulk_fail2', companyId: 'cmp_a', studentName: 'ج2', phone: '01000007004', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, createdAt: new Date().toISOString() }
  );
  let historyInserts = 0;
  db.state.failOn = (ctx) => {
    if (ctx.kind === 'execute' && ctx.sql.includes('INSERT INTO "education_demo_lead_assignments"')) {
      historyInserts += 1;
      if (historyInserts === 2) return new Error('history insert failed');
    }
    return null;
  };
  await assert.rejects(
    () => distributionService.bulkAssignLeads(
      'cmp_a',
      [
        { kind: 'DEMO_REQUEST', recordId: 'r_bulk_fail1' },
        { kind: 'DEMO_REQUEST', recordId: 'r_bulk_fail2' },
      ],
      'u1',
      { id: 'owner1', name: 'المالك' },
      db.prisma
    ),
    /history insert failed/
  );
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_bulk_fail1').assignedToId, null);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_bulk_fail2').assignedToId, null);
  assert.strictEqual(db.state.assignments.length, 0);
  assert.strictEqual(notifications.length, 0);
  assert.strictEqual(socketEvents.length, 0);
  assert.strictEqual(db.state.activityLogs.length, 0);
  db.state.failOn = null;

  // rebalance: query failure propagates, leaves are untouched and no side effects fire
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', { enabled: true, strategy: 'ROUND_ROBIN', assigneeUserIds: ['u1', 'u2'] });
  db.state.requests.push({
    id: 'r_rebalance_query_fail', companyId: 'cmp_a', studentName: 'موازنة', phone: '01000007005',
    followUpStatus: 'NEW', assignedAttendeeId: null,
    assignedToId: 'u3', assignedToName: 'مريم حسن',
    createdAt: new Date().toISOString(),
  });
  db.state.failOn = (ctx) => (
    ctx.kind === 'query' && ctx.sql.includes('FROM "education_demo_requests"') && ctx.sql.includes('AND "assignedToId" = $2')
      ? new Error('rebalance query failed')
      : null
  );
  await assert.rejects(
    () => distributionService.rebalanceAgentLeads('cmp_a', 'u3', { targetUserIds: ['u1', 'u2'], actor: { id: 'owner1', name: 'المالك' } }, db.prisma),
    /rebalance query failed/
  );
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_rebalance_query_fail').assignedToId, 'u3');
  assert.strictEqual(notifications.length, 0);
  assert.strictEqual(socketEvents.length, 0);
  assert.strictEqual(db.state.activityLogs.length, 0);
  db.state.failOn = null;
});

/* ------------------------------------------------------------------ */
/* 10. Rebalance re-checks limits for every lead with updated counts   */
/* ------------------------------------------------------------------ */

test('educationDemoLeadDistribution — rebalance enforces maxOpenLeads, dailyCap and member quotas per lead', async (t) => {
  const db = createTestDb({
    companies: { cmp_a: null },
    staff: {
      cmp_a: makeMembers([
        ['u1', 'أحمد', 'سالم'],
        ['u2', 'سارة', 'محمود'],
        ['u3', 'مريم', 'حسن'],
      ], 'cmp_a'),
    },
  });
  activePrismaGetter = () => db.prisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
  });
  const notifications = stubNotifications(t);
  const now = Date.now();
  const seedFromU3 = (count) => {
    for (let i = 1; i <= count; i += 1) {
      db.state.requests.push({
        id: `r_lim${i}`, companyId: 'cmp_a', studentName: `حد${i}`, phone: `0100000800${i}`,
        followUpStatus: 'NEW', assignedAttendeeId: null,
        assignedToId: 'u3', assignedToName: 'مريم حسن',
        leadAssignedAt: new Date(now).toISOString(), createdAt: new Date(now + i * 1000).toISOString(),
      });
    }
  };
  const openCounts = () => {
    const counts = {};
    for (const r of db.state.requests) {
      if (r.assignedToId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW') && !r.assignedAttendeeId) {
        counts[r.assignedToId] = (counts[r.assignedToId] || 0) + 1;
      }
    }
    return counts;
  };

  // maxOpenLeads: 5 leads from u3, one target u1 capped at 3 -> 3 moved, 2 stay with u3
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    maxOpenLeads: 3,
  });
  seedFromU3(5);
  const beforeTimes = new Map(db.state.requests.map((r) => [r.id, r.leadAssignedAt]));
  const maxOpenRes = await distributionService.rebalanceAgentLeads(
    'cmp_a', 'u3', { targetUserIds: ['u1'], actor: { id: 'owner1', name: 'المالك' } }, db.prisma
  );
  assert.strictEqual(maxOpenRes.reassignedCount, 3);
  assert.strictEqual(maxOpenRes.skippedCount, 2);
  assert.deepStrictEqual(openCounts(), { u1: 3, u3: 2 });
  const stillWithU3 = db.state.requests.filter((r) => r.id.startsWith('r_lim') && r.assignedToId === 'u3');
  assert.strictEqual(stillWithU3.length, 2);
  for (const row of stillWithU3) {
    assert.strictEqual(row.leadAssignedAt, beforeTimes.get(row.id), 'skipped lead stays untouched with current owner');
  }
  assert.strictEqual(db.state.assignments.filter((a) => a.isActive && a.fromUserId === 'u3' && a.toUserId === 'u1').length, 3);
  assert.ok(notifications.filter((n) => n.type === 'EDUCATION_DEMO_LEAD_ASSIGNED').length >= 3);

  // Existing load counts too: u1 already has 2 open leads, maxOpenLeads 3 -> only 1 more fits
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    maxOpenLeads: 3,
  });
  db.state.requests.push(
    { id: 'r_existing1', companyId: 'cmp_a', studentName: 'ق1', phone: '01000008101', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: 'u1', assignedToName: 'أحمد سالم', leadAssignedAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString() },
    { id: 'r_existing2', companyId: 'cmp_a', studentName: 'ق2', phone: '01000008102', followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: 'u1', assignedToName: 'أحمد سالم', leadAssignedAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString() }
  );
  seedFromU3(3);
  const existingLoadRes = await distributionService.rebalanceAgentLeads(
    'cmp_a', 'u3', { targetUserIds: ['u1'] }, db.prisma
  );
  assert.strictEqual(existingLoadRes.reassignedCount, 1);
  assert.strictEqual(existingLoadRes.skippedCount, 2);
  assert.deepStrictEqual(openCounts(), { u1: 3, u3: 2 });

  // dailyCap + member quota override: u1 quota 1, u2 dailyCap 2 -> 3 moved (1 + 2), 2 stay
  resetEphemeralState(db.state);
  setRawConfig(db, 'cmp_a', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['u1', 'u2'],
    dailyCap: 2,
    memberDailyQuotas: { u1: 1 },
  });
  seedFromU3(5);
  const quotaRes = await distributionService.rebalanceAgentLeads(
    'cmp_a', 'u3', { targetUserIds: ['u1', 'u2'] }, db.prisma
  );
  assert.strictEqual(quotaRes.reassignedCount, 3);
  assert.strictEqual(quotaRes.skippedCount, 2);
  assert.deepStrictEqual(openCounts(), { u1: 1, u2: 2, u3: 2 });
  assert.strictEqual(db.state.assignments.filter((a) => a.isActive && a.fromUserId === 'u3').length, 3);
});

/* ------------------------------------------------------------------ */
/* 11. Phase 1 audit event definitions                                */
/* ------------------------------------------------------------------ */

test('educationAuditService — demo lead distribution action definitions exist', () => {
  const { ACTION_DEFINITIONS } = require('../../services/educationAuditService');
  for (const action of [
    'UPDATE_DEMO_LEAD_DISTRIBUTION',
    'ASSIGN_DEMO_LEAD',
    'BULK_ASSIGN_DEMO_LEADS',
    'REBALANCE_DEMO_LEADS',
    'LOG_DEMO_LEAD_CALL',
    'CONFIRM_DEMO_LEAD',
    'CANCEL_DEMO_LEAD',
    'SLA_REASSIGN_DEMO_LEAD',
  ]) {
    assert.ok(ACTION_DEFINITIONS[action], `${action} should be defined`);
    assert.strictEqual(ACTION_DEFINITIONS[action].entity, 'DEMO_DAY');
  }
});
