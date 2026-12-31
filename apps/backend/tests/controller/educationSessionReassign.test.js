const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const state = {
  teachers: [],
  sessions: [],
  groupSessions: [],
  updates: [],
  audits: [],
};

const mockPrisma = {
  educationTeacher: {
    findFirst: async ({ where }) =>
      state.teachers.find(
        (t) =>
          t.id === where.id &&
          t.companyId === where.companyId &&
          (where.isActive === undefined || t.isActive === where.isActive)
      ) || null,
  },
  educationSession: {
    findFirst: async ({ where }) =>
      state.sessions.find((s) => s.id === where.id && s.companyId === where.companyId) || null,
    update: async ({ where, data }) => {
      const row = state.sessions.find((s) => s.id === where.id);
      Object.assign(row, data);
      state.updates.push({ model: 'educationSession', where, data });
      return row;
    },
  },
  educationGroupSession: {
    findFirst: async ({ where }) =>
      state.groupSessions.find((s) => s.id === where.id && s.companyId === where.companyId) || null,
    update: async ({ where, data }) => {
      const row = state.groupSessions.find((s) => s.id === where.id);
      Object.assign(row, data);
      state.updates.push({ model: 'educationGroupSession', where, data });
      return row;
    },
  },
};

const sharedDbPath = require.resolve('../../services/sharedDatabase');
require.cache[sharedDbPath] = {
  id: sharedDbPath,
  filename: sharedDbPath,
  loaded: true,
  exports: { getSharedPrismaClient: () => mockPrisma },
};

for (const [rel, exports] of [
  ['../../services/educationNotificationService', {}],
  [
    '../../services/educationAuditService',
    {
      logEducationEvent: async (event) => {
        state.audits.push(event);
        return null;
      },
    },
  ],
  ['../../services/educationLabelService', { getSingularTeacherLabel: () => 'المدرس' }],
]) {
  const p = require.resolve(rel);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}

const controller = require('../../controller/educationSessionsController');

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

const makeReq = (body = {}, params = {}) => ({
  body,
  params,
  user: { id: 'u-1', companyId: 'c-1', role: 'COMPANY_ADMIN' },
  headers: {},
});

beforeEach(() => {
  state.teachers = [
    { id: 't1', companyId: 'c-1', name: 'مها حسن', isActive: true },
    { id: 't2', companyId: 'c-1', name: 'أحمد فتحي', isActive: true },
    { id: 't3', companyId: 'c-1', name: 'مدرس موقوف', isActive: false },
  ];
  state.sessions = [
    { id: 'ps1', companyId: 'c-1', teacherId: 't1', status: 'SCHEDULED', studentId: 's1' },
    { id: 'ps2', companyId: 'c-1', teacherId: 't1', status: 'CONFIRMED', studentId: 's2' },
  ];
  state.groupSessions = [
    { id: 'gs1', companyId: 'c-1', teacherId: 't1', status: 'SCHEDULED', groupId: 'g1' },
    { id: 'gs2', companyId: 'c-1', teacherId: 't1', status: 'COMPLETED', groupId: 'g1' },
  ];
  state.updates = [];
  state.audits = [];
});

test('assigns a substitute to a scheduled private session and logs the change', async () => {
  const res = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't2', sessionType: 'PRIVATE' }, { id: 'ps1' }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.teacherId, 't2');
  assert.equal(res.payload.message, 'تم إسناد أحمد فتحي بديلًا لهذه الحصة');
  assert.equal(state.sessions[0].teacherId, 't2');
  assert.equal(state.updates.length, 1);
  assert.equal(state.audits[0].action, 'REASSIGN_TEACHER');
});

test('rejects missing/inactive teachers, non-scheduled private sessions, and unknown sessions', async () => {
  const missing = makeRes();
  await controller.reassignTeacher(makeReq({}, { id: 'ps1' }), missing);
  assert.equal(missing.statusCode, 400);

  const inactive = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't3' }, { id: 'ps1' }), inactive);
  assert.equal(inactive.statusCode, 400);
  assert.equal(inactive.payload.error, 'المدرس البديل غير موجود أو غير نشط');

  const confirmed = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't2' }, { id: 'ps2' }), confirmed);
  assert.equal(confirmed.statusCode, 409);

  const unknown = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't2' }, { id: 'nope' }), unknown);
  assert.equal(unknown.statusCode, 404);

  const same = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't1' }, { id: 'ps1' }), same);
  assert.equal(same.payload.message, 'نفس المدرس مسند بالفعل');
  assert.equal(state.updates.length, 0);
});

test('assigns a substitute to a scheduled group session but not a completed one', async () => {
  const res = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't2', sessionType: 'GROUP' }, { id: 'gs1' }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(state.groupSessions[0].teacherId, 't2');
  assert.equal(state.audits[0].entityType, 'GROUP_SESSION');

  const completed = makeRes();
  await controller.reassignTeacher(makeReq({ teacherId: 't2', sessionType: 'GROUP' }, { id: 'gs2' }), completed);
  assert.equal(completed.statusCode, 409);
  assert.equal(state.groupSessions[1].teacherId, 't1');
});
