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

test('educationDemoLeadDistribution — config validation, round-robin, branch routing, least-load & controller hooks', async (t) => {
  let companySettings = null;
  const requestsDb = [];
  const attendeesDb = [];
  const customersDb = [
    { id: 'cust_1', companyId: 'cmp_edu', phone: '01012345678', phoneNormalized: '+201012345678', firstName: 'ولي أمر', lastName: 'سيف', assignedToId: null },
  ];
  const staffMemberships = [
    { role: 'AGENT', user: { id: 'u_rep1', firstName: 'أحمد', lastName: 'سالم', email: 'rep1@test.com', role: 'AGENT', isActive: true } },
    { role: 'AGENT', user: { id: 'u_rep2', firstName: 'سارة', lastName: 'محمود', email: 'rep2@test.com', role: 'AGENT', isActive: true } },
    { role: 'AGENT', user: { id: 'u_rep3', firstName: 'مريم', lastName: 'حسن', email: 'rep3@test.com', role: 'AGENT', isActive: true } },
  ];
  const notifications = [];

  notificationService.createNotification = async (payload) => {
    notifications.push(payload);
    return { id: `n_${notifications.length}` };
  };

  const mockPrisma = {
    company: {
      findUnique: async ({ where }) => (where.id === 'cmp_edu' ? { settings: companySettings } : null),
      update: async ({ where, data }) => {
        if (where.id === 'cmp_edu') companySettings = data.settings;
        return { id: where.id, settings: companySettings };
      },
    },
    userCompany: {
      findMany: async ({ where }) => (where.companyId === 'cmp_edu' ? staffMemberships : []),
    },
    user: {
      findMany: async () => [],
    },
    customer: {
      findFirst: async ({ where }) => {
        const variants = where?.OR?.flatMap((cond) => cond.phone?.in || (cond.phoneNormalized ? [cond.phoneNormalized] : [])) || [];
        return customersDb.find((c) => c.companyId === where.companyId && (c.phone === where.phone || variants.includes(c.phone) || variants.includes(c.phoneNormalized))) || null;
      },
      findMany: async ({ where }) => customersDb.filter((c) => c.companyId === where.companyId),
      create: async ({ data }) => {
        const row = { id: `cust_${customersDb.length + 1}`, assignedToId: null, ...data };
        customersDb.push(row);
        return row;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const c of customersDb) {
          if (c.id === where.id && c.companyId === where.companyId) {
            Object.assign(c, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    conversation: { findFirst: async () => null },
    activityLog: { create: async () => ({ id: 'log_1' }) },
    $executeRawUnsafe: async (sql, ...params) => {
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) return 1;
      if (sql.includes('INSERT INTO "education_demo_requests"')) {
        const [
          id, companyId, customerId, studentName, guardianName, phone,
          age, grade, locationPreference, branchId, preferredBranch,
          notes, sourceChannel, registeredByType, registeredByName, conversationId,
        ] = params;
        requestsDb.push({
          id, companyId, customerId, studentName, guardianName, phone,
          age, grade, locationPreference, branchId, preferredBranch,
          followUpStatus: 'NEW', assignedAttendeeId: null, assignedToId: null, assignedToName: null,
          notes, sourceChannel, registeredByType, registeredByName, conversationId,
          createdAt: new Date().toISOString(),
        });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_requests"') && sql.includes('"assignedToId"')) {
        const [assignedToId, assignedToName, recordId, companyId] = params;
        const row = requestsDb.find((r) => r.id === recordId && r.companyId === companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId;
        row.assignedToName = assignedToName;
        row.assignedAt = assignedToId ? new Date().toISOString() : null;
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_attendees"') && sql.includes('"assignedToId"')) {
        const [assignedToId, assignedToName, recordId, companyId] = params;
        const row = attendeesDb.find((a) => a.id === recordId && a.companyId === companyId);
        if (!row) return 0;
        row.assignedToId = assignedToId;
        row.assignedToName = assignedToName;
        row.assignedAt = assignedToId ? new Date().toISOString() : null;
        return 1;
      }
      return 1;
    },
    $queryRawUnsafe: async (sql, ...params) => {
      if (sql.includes('GROUP BY "assignedToId"')) {
        const counts = new Map();
        for (const r of requestsDb) {
          if (r.assignedToId && !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus)) {
            counts.set(r.assignedToId, (counts.get(r.assignedToId) || 0) + 1);
          }
        }
        return Array.from(counts.entries()).map(([userId, cnt]) => ({ userId, cnt }));
      }
      if (sql.includes('FROM "branches"')) {
        return [{ id: 'br_gleem', name: 'فرع جليم' }, { id: 'br_fouad', name: 'فرع فؤاد' }];
      }
      if (sql.includes('FROM "education_demo_requests" r')) {
        return [];
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('WHERE id = $1 AND "companyId" = $2')) {
        const [id, cid] = params;
        return requestsDb.filter((r) => r.id === id && r.companyId === cid);
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('WHERE "companyId" = $1')) {
        if (sql.includes('AND "assignedToId" IS NULL')) {
          return requestsDb.filter((r) => r.companyId === params[0] && !r.assignedToId && !r.assignedAttendeeId);
        }
        return requestsDb.filter((r) => r.companyId === params[0]);
      }
      if (sql.includes('FROM "education_demo_attendees"')) {
        return [];
      }
      return [];
    },
  };

  activePrismaGetter = () => mockPrisma;
  t.after(() => {
    activePrismaGetter = originalGetSharedPrisma;
    notificationService.createNotification = originalCreateNotification;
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
  });

  await t.test('auto-assigns incoming Demo Day requests via branch pool & round-robin, syncing CRM Customer', async () => {
    // 1. Request for br_gleem -> first rep in br_gleem pool (u_rep2)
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
    assert.strictEqual(customersDb[0].assignedToId, 'u_rep2');
    assert.ok(notifications.some((n) => n.userId === 'u_rep2' && n.type === 'EDUCATION_DEMO_LEAD_ASSIGNED'));

    // 2. Second request for br_gleem -> rotates to u_rep3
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

    // 3. Request for br_fouad (no branch pool) -> falls back to default pool (u_rep1)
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
    // Insert an unassigned request directly (created before auto-distribution was enabled)
    requestsDb.push({
      id: 'dreq_unassigned_1',
      companyId: 'cmp_edu',
      customerId: 'cust_1',
      studentName: 'عمر',
      phone: '01077778888',
      branchId: 'br_gleem',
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
    const updatedRow = requestsDb.find((r) => r.id === 'dreq_unassigned_1');
    assert.ok(updatedRow.assignedToId);

    // Manual reassign to u_rep1
    const manualRes = mockRes();
    await registrationsController.assignRegistrationAssignee(
      { user: ownerUser, params: { kind: 'DEMO_REQUEST', id: 'dreq_unassigned_1' }, body: { assignedToId: 'u_rep1' } },
      manualRes
    );
    assert.strictEqual(manualRes.state.statusCode, 200);
    assert.strictEqual(updatedRow.assignedToId, 'u_rep1');
    assert.strictEqual(updatedRow.assignedToName, 'أحمد سالم');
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
});
