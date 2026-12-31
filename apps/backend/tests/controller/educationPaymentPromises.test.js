const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const state = { enrollments: [], members: [], students: [], promises: [], audits: [], seq: 0 };

const mockPrisma = {
  educationEnrollment: {
    findFirst: async ({ where }) =>
      state.enrollments.find(
        (e) => e.id === where.id && e.companyId === where.companyId && (!where.isActive || e.isActive === where.isActive)
      ) || null,
  },
  educationGroupMember: {
    findFirst: async ({ where }) =>
      state.members.find(
        (m) =>
          m.id === where.id &&
          m.companyId === where.companyId &&
          (!where.status || m.status === where.status)
      ) || null,
  },
  educationStudent: {
    findFirst: async ({ where }) =>
      state.students.find((s) => s.id === where.id && s.companyId === where.companyId) || null,
  },
  educationPaymentPromise: {
    findMany: async ({ where }) => {
      const rows = state.promises.filter(
        (p) => p.companyId === where.companyId && (!where.status || p.status === where.status)
      );
      return [...rows].sort((a, b) => new Date(a.promisedDate) - new Date(b.promisedDate));
    },
    findFirst: async ({ where }) =>
      state.promises.find((p) => p.id === where.id && p.companyId === where.companyId) || null,
    create: async ({ data }) => {
      const row = {
        id: `pp_${++state.seq}`,
        resolvedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      state.promises.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = state.promises.find((p) => p.id === where.id);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
  },
  $executeRawUnsafe: async () => 1,
};

const sharedDbPath = require.resolve('../../services/sharedDatabase');
require.cache[sharedDbPath] = {
  id: sharedDbPath,
  filename: sharedDbPath,
  loaded: true,
  exports: { getSharedPrismaClient: () => mockPrisma },
};
const auditPath = require.resolve('../../services/educationAuditService');
require.cache[auditPath] = {
  id: auditPath,
  filename: auditPath,
  loaded: true,
  exports: {
    logEducationEvent: async (event) => {
      state.audits.push(event);
      return null;
    },
  },
};

const controller = require('../../controller/educationPaymentPromisesController');

const makeRes = () => ({
  statusCode: 200,
  payload: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.payload = body;
    return this;
  },
});

const makeReq = (body = {}, params = {}, query = {}) => ({
  body,
  params,
  query,
  user: { id: 'u-1', companyId: 'c-1', role: 'COMPANY_ADMIN', firstName: 'سارة', lastName: 'عادل' },
  headers: {},
});

beforeEach(() => {
  state.seq = 0;
  state.audits = [];
  state.enrollments = [
    {
      id: 'e1',
      companyId: 'c-1',
      isActive: true,
      studentId: 's1',
      student: { id: 's1', firstName: 'آدم', lastName: 'مصطفى' },
    },
  ];
  state.members = [{ id: 'm1', companyId: 'c-1', status: 'ACTIVE', studentId: 's2' }];
  state.students = [
    { id: 's1', companyId: 'c-1', firstName: 'آدم', lastName: 'مصطفى' },
    { id: 's2', companyId: 'c-1', firstName: 'عمر', lastName: 'زياد' },
  ];
  state.promises = [];
});

test('creates a promise for an enrollment and logs it', async () => {
  const res = makeRes();
  await controller.createPromise(
    makeReq({ enrollmentId: 'e1', amount: 500, promisedDate: '2027-01-05T00:00:00.000Z', notes: 'بعد الراتب' }),
    res
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.status, 'OPEN');
  assert.equal(res.payload.data.studentName, 'آدم مصطفى');
  assert.equal(res.payload.data.amount, 500);
  assert.equal(res.payload.data.enrollmentId, 'e1');
  assert.equal(state.audits[0].action, 'CREATE_PAYMENT_PROMISE');
});

test('validates promise payload and unknown links', async () => {
  const both = makeRes();
  await controller.createPromise(makeReq({ enrollmentId: 'e1', groupMemberId: 'm1', amount: 100, promisedDate: '2027-01-05' }), both);
  assert.equal(both.statusCode, 400);

  const none = makeRes();
  await controller.createPromise(makeReq({ amount: 100, promisedDate: '2027-01-05' }), none);
  assert.equal(none.statusCode, 400);

  const badAmount = makeRes();
  await controller.createPromise(makeReq({ enrollmentId: 'e1', amount: 0, promisedDate: '2027-01-05' }), badAmount);
  assert.equal(badAmount.statusCode, 400);

  const badDate = makeRes();
  await controller.createPromise(makeReq({ enrollmentId: 'e1', amount: 100, promisedDate: 'not-a-date' }), badDate);
  assert.equal(badDate.statusCode, 400);

  const unknown = makeRes();
  await controller.createPromise(makeReq({ enrollmentId: 'ghost', amount: 100, promisedDate: '2027-01-05' }), unknown);
  assert.equal(unknown.statusCode, 404);
});

test('creates a promise for a group member and resolves the student name', async () => {
  const res = makeRes();
  await controller.createPromise(
    makeReq({ groupMemberId: 'm1', amount: 300, promisedDate: '2027-01-05T00:00:00.000Z' }),
    res
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.data.studentName, 'عمر زياد');
  assert.equal(res.payload.data.groupMemberId, 'm1');
  assert.equal(res.payload.data.enrollmentId, null);
});

test('lists promises by status and flags overdue open promises', async () => {
  const day = 24 * 60 * 60 * 1000;
  state.promises = [
    { id: 'p1', companyId: 'c-1', status: 'OPEN', promisedDate: new Date(Date.now() - 2 * day), studentName: 'آدم' },
    { id: 'p2', companyId: 'c-1', status: 'OPEN', promisedDate: new Date(Date.now() + 2 * day), studentName: 'عمر' },
    { id: 'p3', companyId: 'c-1', status: 'KEPT', promisedDate: new Date(Date.now() - 5 * day), studentName: 'ملك' },
    { id: 'p4', companyId: 'other', status: 'OPEN', promisedDate: new Date(Date.now() - day), studentName: 'أخرى' },
  ];

  const open = makeRes();
  await controller.listPromises(makeReq({}, {}, {}), open);
  assert.equal(open.payload.data.length, 2);
  assert.equal(open.payload.data[0].id, 'p1');
  assert.equal(open.payload.data[0].isOverdue, true);
  assert.equal(open.payload.data[1].isOverdue, false);

  const all = makeRes();
  await controller.listPromises(makeReq({}, {}, { status: 'ALL' }), all);
  assert.equal(all.payload.data.length, 3);

  const invalid = makeRes();
  await controller.listPromises(makeReq({}, {}, { status: 'WHATEVER' }), invalid);
  assert.equal(invalid.statusCode, 400);
});

test('updates promise status with resolvedAt and rejects bad status/unknown id', async () => {
  state.promises = [{ id: 'p1', companyId: 'c-1', status: 'OPEN', promisedDate: new Date() }];
  const res = makeRes();
  await controller.updatePromiseStatus(makeReq({ status: 'KEPT' }, { id: 'p1' }), res);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.status, 'KEPT');
  assert.ok(res.payload.data.resolvedAt instanceof Date);
  assert.equal(state.audits[0].action, 'UPDATE_PAYMENT_PROMISE');

  const invalid = makeRes();
  await controller.updatePromiseStatus(makeReq({ status: 'NOPE' }, { id: 'p1' }), invalid);
  assert.equal(invalid.statusCode, 400);

  const unknown = makeRes();
  await controller.updatePromiseStatus(makeReq({ status: 'BROKEN' }, { id: 'ghost' }), unknown);
  assert.equal(unknown.statusCode, 404);
});
