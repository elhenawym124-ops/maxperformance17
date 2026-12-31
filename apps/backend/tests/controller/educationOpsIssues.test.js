const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const state = { issues: [], audits: [], seq: 0, students: [] };

const mockPrisma = {
  educationStudent: {
    findFirst: async ({ where }) =>
      state.students.find((s) => s.id === where.id && s.companyId === where.companyId) || null,
  },
  educationOpsIssue: {
    findMany: async ({ where }) => {
      const rows = state.issues.filter(
        (i) =>
          i.companyId === where.companyId &&
          (!where.status || i.status === where.status) &&
          (!where.studentId || i.studentId === where.studentId)
      );
      return [...rows].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },
    findFirst: async ({ where }) =>
      state.issues.find((i) => i.id === where.id && i.companyId === where.companyId) || null,
    create: async ({ data }) => {
      const row = {
        id: `iss_${++state.seq}`,
        status: 'OPEN',
        resolvedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      state.issues.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = state.issues.find((i) => i.id === where.id);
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

const controller = require('../../controller/educationOpsIssuesController');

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
  user: { id: 'u-1', companyId: 'c-1', role: 'TEAM_LEADER', firstName: 'سارة', lastName: 'عادل' },
  headers: {},
});

beforeEach(() => {
  state.seq = 0;
  state.audits = [];
  state.issues = [];
  state.students = [];
});

test('creates an ops issue with defaults and logs it', async () => {
  const res = makeRes();
  await controller.createIssue(
    makeReq({
      title: 'ولي أمر غير راضٍ عن موعد الحصة',
      description: 'اتصل وطلب تعديل الموعد',
      category: 'COMPLAINT',
      severity: 'HIGH',
      studentName: 'آدم مصطفى',
      phone: '01001234567',
    }),
    res
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.status, 'OPEN');
  assert.equal(res.payload.data.category, 'COMPLAINT');
  assert.equal(res.payload.data.severity, 'HIGH');
  assert.equal(res.payload.data.createdByName, 'سارة عادل');
  assert.equal(state.audits[0].action, 'CREATE_OPS_ISSUE');

  const defaults = makeRes();
  await controller.createIssue(makeReq({ title: 'ملاحظة عامة' }), defaults);
  assert.equal(defaults.statusCode, 201);
  assert.equal(defaults.payload.data.category, 'NOTE');
  assert.equal(defaults.payload.data.severity, 'MEDIUM');
});

test('rejects invalid ops issue payloads', async () => {
  const noTitle = makeRes();
  await controller.createIssue(makeReq({ title: '   ' }), noTitle);
  assert.equal(noTitle.statusCode, 400);

  const badCategory = makeRes();
  await controller.createIssue(makeReq({ title: 'x', category: 'UNKNOWN' }), badCategory);
  assert.equal(badCategory.statusCode, 400);

  const badSeverity = makeRes();
  await controller.createIssue(makeReq({ title: 'x', severity: 'EXTREME' }), badSeverity);
  assert.equal(badSeverity.statusCode, 400);

  const badDue = makeRes();
  await controller.createIssue(makeReq({ title: 'x', dueDate: 'not-a-date' }), badDue);
  assert.equal(badDue.statusCode, 400);
});

test('lists issues by status within the tenant and flags bad status', async () => {
  state.issues = [
    { id: 'i1', companyId: 'c-1', status: 'OPEN', title: 'مفتوح', createdAt: new Date('2026-12-30T10:00:00Z') },
    { id: 'i2', companyId: 'c-1', status: 'RESOLVED', title: 'تم حله', createdAt: new Date('2026-12-31T10:00:00Z') },
    { id: 'i3', companyId: 'other', status: 'OPEN', title: 'شركة أخرى', createdAt: new Date() },
  ];

  const open = makeRes();
  await controller.listIssues(makeReq({}, {}, {}), open);
  assert.equal(open.payload.data.length, 1);
  assert.equal(open.payload.data[0].id, 'i1');

  const all = makeRes();
  await controller.listIssues(makeReq({}, {}, { status: 'ALL' }), all);
  assert.equal(all.payload.data.length, 2);
  assert.equal(all.payload.data[0].id, 'i2');

  const invalid = makeRes();
  await controller.listIssues(makeReq({}, {}, { status: 'NOPE' }), invalid);
  assert.equal(invalid.statusCode, 400);
});

test('links an issue to a student of the same tenant with server-side identity', async () => {
  state.students = [
    { id: 'st1', companyId: 'c-1', firstName: 'آدم', lastName: 'مصطفى', phone: '', customer: { phone: '01001234567' } },
    { id: 'st2', companyId: 'other', firstName: 'طالب', lastName: 'أخرى', phone: '01000000000', customer: null },
  ];

  const res = makeRes();
  await controller.createIssue(
    makeReq({
      title: 'متابعة الطالب',
      studentId: 'st1',
      studentName: 'اسم مزيف',
      phone: '09999999999',
    }),
    res
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.data.studentId, 'st1');
  assert.equal(res.payload.data.studentName, 'آدم مصطفى');
  assert.equal(res.payload.data.phone, '01001234567');
  assert.equal(state.issues.length, 1);

  const crossTenant = makeRes();
  await controller.createIssue(makeReq({ title: 'اختبار', studentId: 'st2' }), crossTenant);
  assert.equal(crossTenant.statusCode, 400);
  assert.equal(state.issues.length, 1);

  const unknown = makeRes();
  await controller.createIssue(makeReq({ title: 'اختبار', studentId: 'ghost' }), unknown);
  assert.equal(unknown.statusCode, 400);
});

test('filters issues by linked student within the tenant', async () => {
  state.issues = [
    { id: 'i1', companyId: 'c-1', status: 'OPEN', studentId: 'st1', title: 'أ', createdAt: new Date() },
    { id: 'i2', companyId: 'c-1', status: 'OPEN', studentId: 'st2', title: 'ب', createdAt: new Date() },
    { id: 'i3', companyId: 'other', status: 'OPEN', studentId: 'st1', title: 'ج', createdAt: new Date() },
  ];

  const res = makeRes();
  await controller.listIssues(makeReq({}, {}, { status: 'ALL', studentId: 'st1' }), res);
  assert.equal(res.payload.data.length, 1);
  assert.equal(res.payload.data[0].id, 'i1');
});

test('resolves an issue with a resolution note and validates updates', async () => {
  state.issues = [{ id: 'i1', companyId: 'c-1', status: 'OPEN', title: 'شكوى', createdAt: new Date() }];

  const res = makeRes();
  await controller.updateIssue(makeReq({ status: 'RESOLVED', resolutionNote: 'تم التواصل مع ولي الأمر' }, { id: 'i1' }), res);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.status, 'RESOLVED');
  assert.equal(res.payload.data.resolutionNote, 'تم التواصل مع ولي الأمر');
  assert.ok(res.payload.data.resolvedAt instanceof Date);
  assert.equal(state.audits[0].action, 'UPDATE_OPS_ISSUE');

  const invalid = makeRes();
  await controller.updateIssue(makeReq({ status: 'NOPE' }, { id: 'i1' }), invalid);
  assert.equal(invalid.statusCode, 400);

  const empty = makeRes();
  await controller.updateIssue(makeReq({}, { id: 'i1' }), empty);
  assert.equal(empty.statusCode, 400);

  const unknown = makeRes();
  await controller.updateIssue(makeReq({ status: 'RESOLVED' }, { id: 'ghost' }), unknown);
  assert.equal(unknown.statusCode, 404);
});
