const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const state = {
  sessions: [],
  members: [],
  attendance: [],
  rawCalls: [],
  execCalls: [],
  operations: [],
};

const mockPrisma = {
  educationGroupSession: {
    findFirst: async ({ where }) =>
      state.sessions.find((s) => s.id === where.id && s.companyId === where.companyId) || null,
  },
  educationGroupMember: {
    findFirst: async ({ where }) =>
      state.members.find(
        (m) =>
          m.companyId === where.companyId &&
          m.groupId === where.groupId &&
          m.studentId === where.studentId &&
          (!where.status || m.status === where.status)
      ) || null,
  },
  educationGroupAttendance: {
    findFirst: async ({ where }) => {
      const rows = state.attendance.filter(
        (a) =>
          a.companyId === where.companyId &&
          a.sessionId === where.sessionId &&
          a.studentId === where.studentId
      );
      rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return rows[0] || null;
    },
    findMany: async ({ where }) => {
      const rows = state.attendance.filter(
        (a) => a.companyId === where.companyId && a.sessionId === where.sessionId
      );
      return rows.map((row) => ({ ...row }));
    },
    create: async ({ data }) => {
      const row = {
        notes: null,
        notifiedParentAt: null,
        checkInAt: null,
        checkOutAt: null,
        pickedUpBy: null,
        createdAt: new Date(),
        ...data,
      };
      state.attendance.push(row);
      state.operations.push('insert');
      return row;
    },
    update: async ({ where, data }) => {
      const row = state.attendance.find((a) => a.id === where.id);
      if (!row) throw new Error('row not found');
      Object.assign(row, data);
      return row;
    },
  },
  educationStudent: {
    findMany: async () => [
      {
        id: 's1',
        firstName: 'آدم',
        lastName: 'مصطفى',
        phone: '01000000000',
        customer: { firstName: 'والد آدم', phone: '01000000000' },
      },
    ],
  },
  $queryRawUnsafe: async (sql, ...params) => {
    state.rawCalls.push({ sql, params });
    if (sql.includes('FROM "education_groups"')) return [{ id: 'g1' }];
    if (sql.includes('FROM "education_group_sessions"')) {
      return state.sessions.some((s) => s.id === params[0]) ? [{ id: params[0] }] : [];
    }
    return [];
  },
  $executeRawUnsafe: async (sql, ...params) => {
    state.execCalls.push({ sql, params });
    if (sql.includes('DELETE FROM "education_group_attendance"')) {
      state.attendance = state.attendance.filter(
        (a) => !(a.sessionId === params[0] && a.companyId === params[1])
      );
      state.operations.push('delete');
    }
    if (sql.includes('INSERT INTO "education_group_attendance"')) state.operations.push('insert');
    return 1;
  },
};

const sharedDbPath = require.resolve('../../services/sharedDatabase');
require.cache[sharedDbPath] = {
  id: sharedDbPath,
  filename: sharedDbPath,
  loaded: true,
  exports: { getSharedPrismaClient: () => mockPrisma },
};

let attSeq = 0;
const servicePath = require.resolve('../../services/educationGroupsService');
require.cache[servicePath] = {
  id: servicePath,
  filename: servicePath,
  loaded: true,
  exports: {
    ensureTablesExist: async () => {},
    generateGroupId: () => 'g_new',
    generateMemberId: () => 'm_new',
    generateSessionId: () => 'gs_new',
    generateAttId: () => `ega_test_${++attSeq}`,
  },
};

const controller = require('../../controller/educationGroupsController');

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
  attSeq = 0;
  state.sessions = [{ id: 'gs1', companyId: 'c-1', groupId: 'g1' }];
  state.members = [{ id: 'm1', companyId: 'c-1', groupId: 'g1', studentId: 's1', status: 'ACTIVE' }];
  state.attendance = [];
  state.rawCalls = [];
  state.execCalls = [];
  state.operations = [];
});

test('check-in creates an attendance row once and rejects non-members / unknown sessions', async () => {
  const res = makeRes();
  await controller.checkInGroupAttendance(makeReq({ studentId: 's1' }, { sessionId: 'gs1' }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.status, 'PRESENT');
  assert.ok(res.payload.data.checkInAt instanceof Date);
  assert.equal(state.attendance.length, 1);

  const again = makeRes();
  await controller.checkInGroupAttendance(makeReq({ studentId: 's1' }, { sessionId: 'gs1' }), again);
  assert.equal(again.payload.success, true);
  assert.equal(again.payload.message, 'الطالب مسجل الدخول بالفعل');
  assert.equal(state.attendance.length, 1);

  const nonMember = makeRes();
  await controller.checkInGroupAttendance(makeReq({ studentId: 's2' }, { sessionId: 'gs1' }), nonMember);
  assert.equal(nonMember.statusCode, 400);
  assert.equal(nonMember.payload.error, 'الطالب غير مسجل في هذه المجموعة');

  const unknownSession = makeRes();
  await controller.checkInGroupAttendance(makeReq({ studentId: 's1' }, { sessionId: 'nope' }), unknownSession);
  assert.equal(unknownSession.statusCode, 404);

  const missingStudent = makeRes();
  await controller.checkInGroupAttendance(makeReq({}, { sessionId: 'gs1' }), missingStudent);
  assert.equal(missingStudent.statusCode, 400);
});

test('check-out requires prior check-in and a pickup person', async () => {
  const noCheckIn = makeRes();
  await controller.checkOutGroupAttendance(
    makeReq({ studentId: 's1', pickedUpBy: 'والدة الطالب' }, { sessionId: 'gs1' }),
    noCheckIn
  );
  assert.equal(noCheckIn.statusCode, 400);
  assert.equal(noCheckIn.payload.error, 'لم يتم تسجيل دخول الطالب بعد');

  await controller.checkInGroupAttendance(makeReq({ studentId: 's1' }, { sessionId: 'gs1' }), makeRes());

  const missingPicker = makeRes();
  await controller.checkOutGroupAttendance(
    makeReq({ studentId: 's1', pickedUpBy: '  ' }, { sessionId: 'gs1' }),
    missingPicker
  );
  assert.equal(missingPicker.statusCode, 400);
  assert.equal(missingPicker.payload.error, 'اسم مستلم الطفل مطلوب');

  const res = makeRes();
  await controller.checkOutGroupAttendance(
    makeReq({ studentId: 's1', pickedUpBy: 'والدة الطالب' }, { sessionId: 'gs1' }),
    res
  );
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.pickedUpBy, 'والدة الطالب');
  assert.ok(res.payload.data.checkOutAt instanceof Date);

  const firstCheckOut = res.payload.data.checkOutAt;
  const duplicate = makeRes();
  await controller.checkOutGroupAttendance(
    makeReq({ studentId: 's1', pickedUpBy: 'شخص آخر' }, { sessionId: 'gs1' }),
    duplicate
  );
  assert.equal(duplicate.payload.message, 'تم تسجيل خروج الطالب بالفعل');
  assert.equal(state.attendance[0].checkOutAt, firstCheckOut);
});

test('getSessionAttendance returns stored rows and 404 for unknown sessions', async () => {
  await controller.checkInGroupAttendance(makeReq({ studentId: 's1' }, { sessionId: 'gs1' }), makeRes());
  const res = makeRes();
  await controller.getSessionAttendance(makeReq({}, { sessionId: 'gs1' }), res);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.data.length, 1);
  assert.equal(res.payload.data[0].studentId, 's1');
  assert.ok(res.payload.data[0].checkInAt);

  const missing = makeRes();
  await controller.getSessionAttendance(makeReq({}, { sessionId: 'nope' }), missing);
  assert.equal(missing.statusCode, 404);
});

test('recordSession preserves check-in/out data when attendance is re-recorded', async () => {
  const checkInAt = new Date('2026-12-31T15:00:00.000Z');
  const checkOutAt = new Date('2026-12-31T17:30:00.000Z');
  state.attendance = [
    {
      id: 'att-prev',
      companyId: 'c-1',
      sessionId: 'gs1',
      groupId: 'g1',
      studentId: 's1',
      status: 'PRESENT',
      checkInAt,
      checkOutAt,
      pickedUpBy: 'والد الطالب',
      createdAt: new Date('2026-12-31T14:59:00.000Z'),
    },
  ];

  const res = makeRes();
  await controller.recordSession(
    makeReq(
      {
        sessionId: 'gs1',
        sessionDate: '2026-12-31T16:00:00.000Z',
        teacherId: 't1',
        topic: 'مراجعة',
        attendanceList: [{ studentId: 's1', status: 'PRESENT' }],
        notifyAbsentWhatsApp: false,
      },
      { id: 'g1' }
    ),
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  const insertCall = state.execCalls.find((c) => c.sql.includes('INSERT INTO "education_group_attendance"'));
  assert.ok(insertCall, 'attendance insert must run');
  assert.ok(insertCall.sql.includes('"checkInAt"'));
  assert.equal(insertCall.params[8], checkInAt);
  assert.equal(insertCall.params[9], checkOutAt);
  assert.equal(insertCall.params[10], 'والد الطالب');
  assert.deepEqual(state.operations, ['delete', 'insert']);
});
