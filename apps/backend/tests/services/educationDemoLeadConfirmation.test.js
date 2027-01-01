const test = require('node:test');
const assert = require('node:assert');
const sharedDb = require('../../services/sharedDatabase');
const notificationService = require('../../services/notificationService');

const originalGetSharedPrisma = sharedDb.getSharedPrismaClient;
let activePrismaGetter = originalGetSharedPrisma;
sharedDb.getSharedPrismaClient = () => activePrismaGetter();

const distributionService = require('../../services/educationDemoLeadDistributionService');
const registrationsController = require('../../controller/educationRegistrationsController');

function mockRes() {
  const state = { statusCode: 200, body: null };
  return {
    status(code) { state.statusCode = code; return this; },
    json(payload) { state.body = payload; return this; },
    get state() { return state; },
  };
}

function stubSocket(t) {
  const socketService = require('../../services/socketService');
  const original = socketService.emitToCompany;
  const events = [];
  socketService.emitToCompany = (companyId, event, data) => {
    events.push({ companyId, event, data });
  };
  t.after(() => { socketService.emitToCompany = original; });
  return events;
}

function createConfirmationDb(initial = {}) {
  const state = {
    companies: new Map(Object.entries(initial.companies || {})),
    requests: structuredClone(initial.requests || []),
    attendees: structuredClone(initial.attendees || []),
    customers: structuredClone(initial.customers || []),
    demoDays: structuredClone(initial.demoDays || []),
    callLogs: structuredClone(initial.callLogs || []),
    assignments: structuredClone(initial.assignments || []),
    activityLogs: [],
    staff: initial.staff || [],
    activeLoadRows: initial.activeLoadRows || [],
    dailyRows: initial.dailyRows || [],
    workloadUnassigned: initial.workloadUnassigned || 0,
    workloadConfirmedRows: initial.workloadConfirmedRows || [],
    workloadSlaRows: initial.workloadSlaRows || [],
    statsTotal: initial.statsTotal || {},
    statsEmployees: initial.statsEmployees || [],
    queueCounts: initial.queueCounts || {},
    queueItems: initial.queueItems || [],
    rawQueries: [],
    executeCalls: [],
    lastAttendeeInsert: null,
    lastRequestUpdate: null,
    userRows: initial.userRows || [],
  };
  let clock = Date.now();
  const nextNow = () => new Date(clock++);
  const findReq = (id, companyId) => state.requests.find((r) => r.id === id && r.companyId === companyId);
  const findAtt = (id, companyId) => state.attendees.find((a) => a.id === id && a.companyId === companyId);
  const parseSettings = (raw) => {
    if (!raw) return {};
    if (typeof raw === 'object') return { ...raw };
    try { return JSON.parse(raw) || {}; } catch (_) { return {}; }
  };
  const updateLeadFields = (row, data) => {
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'function') row[k] = v(row[k]);
      else row[k] = v;
    }
  };

  const prisma = {
    company: {
      findUnique: async ({ where }) => (
        state.companies.has(where.id) ? { id: where.id, settings: state.companies.get(where.id) } : null
      ),
      update: async ({ where, data }) => {
        state.companies.set(where.id, data.settings);
        return { id: where.id, settings: data.settings };
      },
    },
    userCompany: {
      findMany: async ({ where }) => (state.staff || []).filter((m) => !where?.companyId || m.companyId === where.companyId),
    },
    user: {
      findMany: async ({ where }) => (state.userRows || []).filter((u) => !where?.id?.in || where.id.in.includes(u.id)),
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
          if (where.id && c.id !== where.id) continue;
          if (where.companyId && c.companyId !== where.companyId) continue;
          if (Object.prototype.hasOwnProperty.call(where, 'firstContactAt') && where.firstContactAt === null && c.firstContactAt) continue;
          if (where.leadStage?.not && c.leadStage === where.leadStage.not) continue;
          Object.assign(c, data);
          count += 1;
        }
        return { count };
      },
    },
    $transaction: async (fn) => fn(prisma),
    $executeRawUnsafe: async (sql, ...params) => {
      state.executeCalls.push({ sql, params });
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX') || sql.includes('ALTER TABLE')) return 1;
      if (sql.includes('INSERT INTO "education_demo_call_logs"')) {
        const [id, companyId, kind, recordId, userId, userName, channel, result, durationSeconds, notes, nextCallbackAt, telephonySessionId] = params;
        state.callLogs.push({
          id, companyId, kind, recordId, userId, userName, channel, result,
          durationSeconds, notes, nextCallbackAt, telephonySessionId,
          createdAt: nextNow(),
        });
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_call_logs"')) {
        const [result, notes, nextCallbackAt, id, companyId] = params;
        const row = state.callLogs.find((l) => l.id === id && l.companyId === companyId);
        if (!row) return 0;
        row.result = result;
        row.notes = notes;
        row.nextCallbackAt = nextCallbackAt;
        return 1;
      }
      if (sql.includes('INSERT INTO "education_demo_attendees"') && sql.includes('"education_demo_attendees"')) {
        if (sql.includes('"leadAssignedAt"')) {
          state.lastAttendeeInsert = { sql, params };
          const [id, companyId, demoDayId, customerId, studentName] = params;
          state.attendees.push({
            id, companyId, demoDayId, customerId, studentName,
            assignedToId: params[16], assignedToName: params[17], assignedAt: params[18],
            leadAssignedAt: params[19], assignmentStrategy: params[20],
            firstContactAt: params[21], lastCallAttemptAt: params[22], callAttempts: params[23],
            lastCallResult: params[24], nextCallbackAt: params[25], slaEscalatedAt: params[26],
            slaReassignedCount: params[27], confirmedAt: params[28], confirmedBy: params[29],
            attendanceStatus: params[9], conversionStatus: 'PENDING',
            createdAt: new Date(), updatedAt: new Date(),
          });
          return 1;
        }
        return 1;
      }
      if (sql.includes('UPDATE "education_demo_requests"')) {
        if (sql.includes('"callAttempts" = COALESCE')) {
          const [recordId, companyId, result, nextCb] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.callAttempts = Number(row.callAttempts || 0) + 1;
          row.lastCallAttemptAt = new Date();
          row.lastCallResult = result;
          row.firstContactAt = row.firstContactAt || new Date();
          row.nextCallbackAt = nextCb;
          return 1;
        }
        if (sql.includes('"lastCallResult" = $3') && sql.includes('"nextCallbackAt" = $4')) {
          const [recordId, companyId, result, nextCb] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.lastCallResult = result;
          row.nextCallbackAt = nextCb;
          return 1;
        }
        if (sql.includes('"cancelReason" = $3')) {
          const [recordId, companyId, reason] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.followUpStatus = 'CANCELLED';
          row.cancelReason = reason;
          row.nextCallbackAt = null;
          return 1;
        }
        if (sql.includes('"confirmedAt" = COALESCE')) {
          const [recordId, companyId, status, actorId] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.followUpStatus = status;
          row.confirmedAt = row.confirmedAt || new Date();
          row.confirmedBy = row.confirmedBy || actorId;
          row.firstContactAt = row.firstContactAt || new Date();
          row.nextCallbackAt = null;
          return 1;
        }
        if (sql.includes('"firstContactAt" = COALESCE("firstContactAt", NOW())') && sql.includes('"updatedAt"')) {
          const [recordId, companyId] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.firstContactAt = row.firstContactAt || new Date();
          return 1;
        }
        if (sql.includes('"followUpStatus" = $1') && sql.includes('"confirmedAt" = CASE')) {
          const [status, notesProvided, notes, id, companyId, confirmedBy] = params;
          const row = findReq(id, companyId);
          if (!row) return 0;
          row.followUpStatus = status;
          if (notesProvided) row.notes = notes;
          if (status === 'PHONE_CONFIRMED') {
            row.confirmedAt = row.confirmedAt || new Date();
            row.firstContactAt = row.firstContactAt || new Date();
            row.confirmedBy = row.confirmedBy || confirmedBy;
          }
          state.lastRequestUpdate = { sql, params };
          return 1;
        }
        if (sql.includes('"assignedDemoDayId" = $1')) {
          const [demoDayId, attendeeId, recordId, companyId] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          row.assignedDemoDayId = demoDayId;
          row.assignedAttendeeId = attendeeId;
          row.assignedAt = new Date();
          return 1;
        }
        if (sql.includes('"assignedToId" = $1') && sql.includes('"leadAssignedAt" = CASE')) {
          const [assignedToId, assignedToName, recordId, companyId, strategy] = params;
          const row = findReq(recordId, companyId);
          if (!row) return 0;
          const sameOwner = row.assignedToId === assignedToId;
          row.assignedToId = assignedToId;
          row.assignedToName = assignedToName;
          if (!assignedToId) row.leadAssignedAt = null;
          else if (!sameOwner) { row.leadAssignedAt = new Date(); row.slaEscalatedAt = null; }
          row.assignmentStrategy = strategy;
          return 1;
        }
        if (sql.includes('"followUpStatus" = $1')) {
          const [status, notesProvided, notes, id, companyId] = params;
          const row = findReq(id, companyId);
          if (!row) return 0;
          row.followUpStatus = status;
          if (notesProvided) row.notes = notes;
          return 1;
        }
        return 0;
      }
      if (sql.includes('UPDATE "education_demo_attendees"')) {
        if (sql.includes('"callAttempts" = COALESCE')) {
          const [recordId, companyId, result, nextCb] = params;
          const row = findAtt(recordId, companyId);
          if (!row) return 0;
          row.callAttempts = Number(row.callAttempts || 0) + 1;
          row.lastCallAttemptAt = new Date();
          row.lastCallResult = result;
          row.firstContactAt = row.firstContactAt || new Date();
          row.nextCallbackAt = nextCb;
          return 1;
        }
        if (sql.includes('"lastCallResult" = $3') && sql.includes('"nextCallbackAt" = $4')) {
          const [recordId, companyId, result, nextCb] = params;
          const row = findAtt(recordId, companyId);
          if (!row) return 0;
          row.lastCallResult = result;
          row.nextCallbackAt = nextCb;
          return 1;
        }
        if (sql.includes('"cancelReason" = $3')) {
          const [recordId, companyId, reason] = params;
          const row = findAtt(recordId, companyId);
          if (!row) return 0;
          row.attendanceStatus = 'CANCELLED';
          row.cancelReason = reason;
          row.nextCallbackAt = null;
          return 1;
        }
        if (sql.includes('"confirmedAt" = COALESCE')) {
          const [recordId, companyId, status, actorId] = params;
          const row = findAtt(recordId, companyId);
          if (!row) return 0;
          row.attendanceStatus = status;
          row.confirmedAt = row.confirmedAt || new Date();
          row.confirmedBy = row.confirmedBy || actorId;
          row.firstContactAt = row.firstContactAt || new Date();
          row.nextCallbackAt = null;
          return 1;
        }
        if (sql.includes('"firstContactAt" = COALESCE("firstContactAt", NOW())') && sql.includes('"updatedAt"')) {
          const [recordId, companyId] = params;
          const row = findAtt(recordId, companyId);
          if (!row) return 0;
          row.firstContactAt = row.firstContactAt || new Date();
          return 1;
        }
        if (sql.includes('"attendanceStatus" = $1') && sql.includes('"confirmedAt" = CASE')) {
          const [status, notesProvided, notes, id, companyId, confirmedBy] = params;
          const row = findAtt(id, companyId);
          if (!row) return 0;
          row.attendanceStatus = status;
          if (notesProvided) row.notes = notes;
          if (status === 'CONFIRMED') {
            row.confirmedAt = row.confirmedAt || new Date();
            row.firstContactAt = row.firstContactAt || new Date();
            row.confirmedBy = row.confirmedBy || confirmedBy;
          }
          state.lastRequestUpdate = { sql, params };
          return 1;
        }
        if (sql.includes('"attendanceStatus" = $1')) {
          const [status, notesProvided, notes, id, companyId] = params;
          const row = findAtt(id, companyId);
          if (!row) return 0;
          row.attendanceStatus = status;
          if (notesProvided) row.notes = notes;
          return 1;
        }
      }
      return 1;
    },
    $queryRawUnsafe: async (sql, ...params) => {
      state.rawQueries.push({ sql, params });
      if (sql.includes('FOR UPDATE') && /FROM "(education_demo_requests|education_demo_attendees)"/.test(sql)) {
        const table = sql.includes('education_demo_requests') ? 'education_demo_requests' : 'education_demo_attendees';
        const row = table === 'education_demo_requests'
          ? findReq(params[0], params[1])
          : findAtt(params[0], params[1]);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_call_logs"') && sql.includes('"telephonySessionId" = $4')) {
        const [companyId, kind, recordId, sessionId] = params;
        const row = state.callLogs.find((l) => l.companyId === companyId && l.kind === kind && l.recordId === recordId && l.telephonySessionId === sessionId);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_call_logs"') && sql.includes('ORDER BY "createdAt" DESC') && sql.includes('LIMIT 1')) {
        const [companyId, kind, recordId] = params;
        const allowed = sql.includes("('reached', 'callback')") ? ['reached', 'callback'] : ['unreached', 'busy'];
        const rows = state.callLogs
          .filter((l) => l.companyId === companyId && l.kind === kind && l.recordId === recordId && allowed.includes(l.result))
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return rows.length ? [{ createdAt: rows[0].createdAt }] : [];
      }
      if (sql.includes('SELECT COUNT(*)::int AS cnt FROM "education_demo_call_logs"')) {
        const [companyId, kind, recordId, since] = params;
        const cnt = state.callLogs.filter((l) => (
          l.companyId === companyId && l.kind === kind && l.recordId === recordId
          && ['unreached', 'busy'].includes(l.result)
          && (!since || new Date(l.createdAt) > new Date(since))
        )).length;
        return [{ cnt }];
      }
      if (sql.includes('(SELECT COUNT(*)::int FROM "education_demo_requests"') && params.length === 2) {
        const [companyId, customerId] = params;
        const reqCount = state.requests.filter((r) => (
          r.companyId === companyId && r.customerId === customerId
          && !r.assignedAttendeeId && ['NEW', 'PHONE_CONFIRMED'].includes(r.followUpStatus || 'NEW')
        )).length;
        const attCount = state.attendees.filter((a) => (
          a.companyId === companyId && a.customerId === customerId
          && ['REGISTERED', 'CONFIRMED'].includes(a.attendanceStatus || 'REGISTERED')
        )).length;
        return [{ cnt: reqCount + attCount }];
      }
      if (sql.includes('FROM "education_demo_requests"') && /WHERE\s+"companyId"\s*=\s*\$1\s+AND\s+"id"\s*=\s*\$2/.test(sql)) {
        const row = findReq(params[1], params[0]);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_requests"') && /WHERE\s+"id"\s*=\s*\$1\s+AND\s+"companyId"\s*=\s*\$2/.test(sql)) {
        const row = findReq(params[0], params[1]);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_attendees" a') && sql.includes('WHERE a."companyId" = $1 AND a."id" = $2')) {
        const row = findAtt(params[1], params[0]);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_attendees" a') && /WHERE a\."id"\s*=\s*\$1\s+AND a\."companyId"\s*=\s*\$2/.test(sql)) {
        const row = findAtt(params[0], params[1]);
        return row ? [row] : [];
      }
      if (sql.includes('FROM "education_demo_requests"') && sql.includes('WHERE "companyId" = $1 AND "assignedAttendeeId" = $2')) {
        return state.requests.filter((r) => r.companyId === params[0] && r.assignedAttendeeId === params[1]);
      }
      if (sql.includes('FROM "education_demo_call_logs"') && sql.includes('SELECT "id", "kind", "recordId"')) {
        const companyId = params[0];
        const recordId = params[1];
        const requestId = params[2];
        return state.callLogs.filter((l) => {
          if (l.companyId !== companyId) return false;
          if (sql.includes('"kind" = \'DEMO_BOOKING\'')) {
            if (l.kind === 'DEMO_BOOKING' && l.recordId === recordId) return true;
            if (requestId && l.kind === 'DEMO_REQUEST' && l.recordId === requestId) return true;
            return false;
          }
          return l.kind === 'DEMO_REQUEST' && l.recordId === recordId;
        });
      }
      if (sql.includes('FROM "education_demo_lead_assignments"') && sql.includes('ORDER BY "assignedAt"')) {
        const companyId = params[0];
        const recordId = params[1];
        const requestId = params[2];
        return state.assignments.filter((a) => a.companyId === companyId && (
          (sql.includes('"kind" = \'DEMO_BOOKING\'')
            ? ((a.kind === 'DEMO_BOOKING' && a.recordId === recordId) || (requestId && a.kind === 'DEMO_REQUEST' && a.recordId === requestId))
            : (a.kind === 'DEMO_REQUEST' && a.recordId === recordId))
        ));
      }
      if (sql.includes('FROM "education_demo_days" d')) {
        const [demoDayId, companyId] = params;
        const day = state.demoDays.find((d) => d.id === demoDayId && d.companyId === companyId);
        return day ? [day] : [];
      }
      if (sql.includes('SELECT COUNT(*)::int AS total FROM "education_demo_attendees"')) {
        const [demoDayId, companyId] = params;
        const total = state.attendees.filter((a) => a.companyId === companyId && a.demoDayId === demoDayId && (a.attendanceStatus || 'REGISTERED') !== 'CANCELLED').length;
        return [{ total }];
      }
      if (sql.includes('SELECT * FROM "education_demo_requests"') && sql.includes('= ANY($2::text[])')) {
        const [companyId, ids] = params;
        return state.requests.filter((r) => r.companyId === companyId && ids.includes(r.id) && !r.assignedAttendeeId);
      }
      if (sql.includes('SELECT id, "studentName", phone FROM "education_demo_attendees"')) {
        const [demoDayId, companyId] = params;
        return state.attendees.filter((a) => a.companyId === companyId && a.demoDayId === demoDayId && (a.attendanceStatus || 'REGISTERED') !== 'CANCELLED');
      }
      if (sql.includes('COUNT(*) FILTER (WHERE') && sql.includes('FROM base')) {
        return [state.queueCounts];
      }
      if (sql.includes('LEFT JOIN LATERAL')) {
        return state.queueItems;
      }
      if (sql.includes('"confirmedAt" >= $2')) {
        return state.workloadConfirmedRows;
      }
      if (sql.includes('"firstContactAt" IS NULL') && sql.includes('COALESCE("leadAssignedAt", "assignedAt") < $2')) {
        return state.workloadSlaRows;
      }
      if (sql.includes('SELECT (') && sql.includes('"assignedToId" IS NULL') && sql.includes('"assignedAttendeeId" IS NULL') && params.length === 1) {
        return [{ cnt: state.workloadUnassigned }];
      }
      if (sql.includes('GROUP BY "assignedToId"') && sql.includes('"assignedAttendeeId"') && !sql.includes('"assignedTs"')) {
        return state.activeLoadRows;
      }
      if (sql.includes('"assignedTs"')) {
        return state.dailyRows;
      }
      if (sql.includes('WITH leads AS')) {
        if (sql.includes('GROUP BY "userId"')) return state.statsEmployees;
        return [state.statsTotal];
      }
      return [];
    },
  };
  return { prisma, state };
}

function setConfig(db, companyId, config) {
  const existing = db.state.companies.get(companyId);
  const settings = existing ? (typeof existing === 'string' ? JSON.parse(existing) : { ...existing }) : {};
  settings.demoDayLeadDistribution = config;
  db.state.companies.set(companyId, JSON.stringify(settings));
}

function setup(t, initial = {}) {
  const db = createConfirmationDb(initial);
  activePrismaGetter = () => db.prisma;
  t.after(() => { activePrismaGetter = originalGetSharedPrisma; });
  const socketEvents = stubSocket(t);
  return { db, socketEvents };
}

function leadRequest(overrides = {}) {
  return {
    id: 'r1', companyId: 'cmp1', customerId: 'cust1', studentName: 'طالب', guardianName: 'ولي',
    phone: '01000000001', followUpStatus: 'NEW', assignedAttendeeId: null,
    assignedToId: 'emp1', assignedToName: 'موظف', callAttempts: 0, lastCallResult: null,
    firstContactAt: null, lastCallAttemptAt: null, nextCallbackAt: null,
    confirmedAt: null, confirmedBy: null, cancelReason: null, notes: 'lead note',
    leadAssignedAt: new Date(), assignedAt: null, ...overrides,
  };
}

function leadAttendee(overrides = {}) {
  return {
    id: 'att1', companyId: 'cmp1', demoDayId: 'day1', customerId: 'cust1',
    studentName: 'طالب', guardianName: 'ولي', phone: '01000000001', attendanceStatus: 'REGISTERED',
    assignedToId: 'emp1', assignedToName: 'موظف', callAttempts: 0, lastCallResult: null,
    firstContactAt: null, lastCallAttemptAt: null, nextCallbackAt: null,
    confirmedAt: null, confirmedBy: null, cancelReason: null, notes: 'lead note',
    leadAssignedAt: new Date(), assignedAt: null, convertedStudentId: null, ...overrides,
  };
}

function testActor(overrides = {}) {
  return { id: 'emp1', name: 'موظف', role: 'AGENT', isSupervisor: false, ...overrides };
}

/* ------------------------------------------------------------------ */
/* logLeadCall                                                         */
/* ------------------------------------------------------------------ */

test('logLeadCall — validation, recording, whatsapp contact, and audit/socket after commit', async (t) => {
  const { db, socketEvents } = setup(t, {
    companies: { cmp1: null },
    requests: [
      leadRequest({ id: 'r1' }),
      leadRequest({ id: 'r2', customerId: 'cust2', firstContactAt: null, nextCallbackAt: new Date(Date.now() + 3600000), callAttempts: 0 }),
      leadRequest({ id: 'r_other', companyId: 'cmp2', assignedToId: 'emp2' }),
    ],
    customers: [
      { id: 'cust1', companyId: 'cmp1', firstContactAt: null },
      { id: 'cust2', companyId: 'cmp1', firstContactAt: new Date('2025-01-01T00:00:00Z') },
    ],
  });
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false } });
  const actor = testActor();

  const rejectsWith = async (payload, status, code) => {
    await assert.rejects(
      () => distributionService.logLeadCall({ companyId: 'cmp1', actor, prismaClient: db.prisma, ...payload }),
      (err) => err.status === status && (!code || err.code === code)
    );
  };
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: 'reached', channel: 'WRONG' }, 400);
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: 'nope' }, 400);
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: null, channel: 'PHONE' }, 400);
  await rejectsWith({ kind: 'BAD', id: 'r1', result: 'reached' }, 400);
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: 'callback' }, 400);
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: 'callback', nextCallbackAt: new Date(Date.now() - 60000) }, 400);
  await rejectsWith({ kind: 'DEMO_REQUEST', id: 'r1', result: 'callback', nextCallbackAt: new Date(Date.now() + 61 * 86400000) }, 400);

  // Normal call: attempts, first contact, log, CRM firstContactAt when null
  const first = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r1', result: 'reached', channel: 'PHONE',
    notes: 'called', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(first.callAttempts, 1);
  assert.strictEqual(first.lastCallResult, 'reached');
  assert.ok(first.firstContactAt);
  const r1 = db.state.requests.find((r) => r.id === 'r1');
  assert.strictEqual(r1.callAttempts, 1);
  assert.strictEqual(r1.lastCallResult, 'reached');
  assert.ok(r1.lastCallAttemptAt);
  assert.ok(r1.firstContactAt);
  assert.strictEqual(r1.notes, 'lead note', 'lead notes must not be overwritten');
  assert.strictEqual(db.state.callLogs.length, 1);
  assert.strictEqual(db.state.callLogs[0].notes, 'called');
  assert.strictEqual(db.state.customers.find((c) => c.id === 'cust1').firstContactAt instanceof Date, true);
  assert.ok(db.state.activityLogs.some((l) => l.action === 'LOG_DEMO_LEAD_CALL'));
  assert.ok(socketEvents.some((e) => e.event === 'education:demo-lead-call-logged'));

  // Callback sets nextCallbackAt; non-callback clears it
  const future = new Date(Date.now() + 2 * 3600000);
  const cb = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r1', result: 'callback',
    nextCallbackAt: future, actor, prismaClient: db.prisma,
  });
  assert.strictEqual(cb.callAttempts, 2);
  assert.strictEqual(new Date(cb.nextCallbackAt).getTime(), future.getTime());
  const reached = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r1', result: 'reached',
    nextCallbackAt: future, actor, prismaClient: db.prisma,
  });
  assert.strictEqual(reached.nextCallbackAt, null);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r1').nextCallbackAt, null);

  // WHATSAPP with no result: touches only firstContactAt
  const existingCb = db.state.requests.find((r) => r.id === 'r2').nextCallbackAt;
  const wa = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r2', channel: 'WHATSAPP', notes: 'wa msg',
    actor, prismaClient: db.prisma,
  });
  assert.strictEqual(wa.channel, 'WHATSAPP');
  assert.strictEqual(wa.result, null);
  assert.strictEqual(wa.callAttempts, 0);
  assert.strictEqual(wa.lastCallResult, null);
  assert.ok(wa.firstContactAt);
  const r2 = db.state.requests.find((r) => r.id === 'r2');
  assert.strictEqual(r2.callAttempts, 0);
  assert.strictEqual(r2.lastCallResult, null);
  assert.strictEqual(new Date(r2.nextCallbackAt).getTime(), new Date(existingCb).getTime());
  assert.strictEqual(db.state.callLogs.filter((l) => l.recordId === 'r2')[0].channel, 'WHATSAPP');
  assert.strictEqual(db.state.callLogs.filter((l) => l.recordId === 'r2')[0].result, null);

  // Another company's lead is not visible
  await assert.rejects(
    () => distributionService.logLeadCall({
      companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_other', result: 'reached', actor, prismaClient: db.prisma,
    }),
    (err) => err.status === 404
  );
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_other').callAttempts, 0);
});

test('logLeadCall — no-answer interval and maximum, with 0 meaning no limit', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null },
    requests: [leadRequest({ id: 'r_int' }), leadRequest({ id: 'r_max' }), leadRequest({ id: 'r_free' })],
  });
  const actor = testActor();

  // interval 30 minutes
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 30, maxCallsNoAnswer: 0, requireCancelReason: false } });
  await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_int', result: 'unreached', actor, prismaClient: db.prisma });
  await assert.rejects(
    () => distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_int', result: 'busy', actor, prismaClient: db.prisma }),
    (err) => err.status === 429 && err.nextAllowedAt instanceof Date && err.nextAllowedAt.getTime() > Date.now()
  );
  // move the previous log outside the window -> allowed
  db.state.callLogs.filter((l) => l.recordId === 'r_int').forEach((l) => { l.createdAt = new Date(Date.now() - 31 * 60000); });
  const allowed = await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_int', result: 'busy', actor, prismaClient: db.prisma });
  assert.strictEqual(allowed.callAttempts, 2);

  // maxCallsNoAnswer 2, interval 0
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 2, requireCancelReason: false } });
  await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_max', result: 'unreached', actor, prismaClient: db.prisma });
  await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_max', result: 'busy', actor, prismaClient: db.prisma });
  await assert.rejects(
    () => distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_max', result: 'unreached', actor, prismaClient: db.prisma }),
    (err) => err.status === 409 && err.code === 'MAX_NO_ANSWER'
  );
  // reached resets the no-answer counter
  await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_max', result: 'reached', actor, prismaClient: db.prisma });
  const afterReset = await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_max', result: 'unreached', actor, prismaClient: db.prisma });
  assert.strictEqual(afterReset.callAttempts, 4);

  // 0 means no limit for both interval and maximum
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false } });
  for (let i = 1; i <= 5; i += 1) {
    const res = await distributionService.logLeadCall({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_free', result: 'unreached', actor, prismaClient: db.prisma });
    assert.strictEqual(res.callAttempts, i);
  }
});

test('logLeadCall — existing telephony session updates same row without attempt or limits', async (t) => {
  const old = new Date(Date.now() - 60000);
  const { db } = setup(t, {
    companies: { cmp1: null },
    requests: [leadRequest({ id: 'r_tel', callAttempts: 0, lastCallResult: null, nextCallbackAt: null })],
    callLogs: [
      { id: 'log_existing', companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_tel', channel: 'TELEPHONY', result: 'busy', notes: 'started', nextCallbackAt: null, telephonySessionId: 'sess_1', createdAt: old },
      { id: 'log_no_answer_other', companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_tel', channel: 'PHONE', result: 'unreached', notes: null, nextCallbackAt: null, telephonySessionId: null, createdAt: new Date() },
    ],
  });
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 60, maxCallsNoAnswer: 1, requireCancelReason: false } });
  const actor = testActor();
  const logsBefore = db.state.callLogs.length;

  const future = new Date(Date.now() + 3600000);
  const first = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_tel', result: 'reached', channel: 'TELEPHONY',
    notes: 'finished', telephonySessionId: 'sess_1', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(first.sessionUpdated, true);
  assert.strictEqual(db.state.callLogs.length, logsBefore, 'no new call log row');
  const existing = db.state.callLogs.find((l) => l.id === 'log_existing');
  assert.strictEqual(existing.result, 'reached');
  assert.strictEqual(existing.notes, 'finished');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_tel').callAttempts, 0);
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_tel').lastCallResult, 'reached');
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_tel').nextCallbackAt, null);

  const second = await distributionService.logLeadCall({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_tel', result: 'callback', channel: 'TELEPHONY',
    notes: 'again', nextCallbackAt: future, telephonySessionId: 'sess_1', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(second.sessionUpdated, true);
  assert.strictEqual(db.state.callLogs.length, logsBefore);
  assert.strictEqual(db.state.callLogs.find((l) => l.id === 'log_existing').result, 'callback');
  assert.strictEqual(db.state.callLogs.find((l) => l.id === 'log_existing').notes, 'again');
  assert.strictEqual(new Date(db.state.requests.find((r) => r.id === 'r_tel').nextCallbackAt).getTime(), future.getTime());
  assert.strictEqual(db.state.requests.find((r) => r.id === 'r_tel').callAttempts, 0);
});

/* ------------------------------------------------------------------ */
/* confirmLead / cancelLead                                            */
/* ------------------------------------------------------------------ */

test('confirmLead — once, twice idempotent, ownership and not-open rules', async (t) => {
  const { db, socketEvents } = setup(t, {
    companies: { cmp1: null },
    requests: [
      leadRequest({ id: 'r1', nextCallbackAt: new Date(Date.now() + 100000), customerId: 'cust1' }),
      leadRequest({ id: 'r_colleague', assignedToId: 'emp2' }),
      leadRequest({ id: 'r_cancelled', followUpStatus: 'CANCELLED' }),
      leadRequest({ id: 'r_placed', assignedAttendeeId: 'att_x' }),
    ],
    attendees: [leadAttendee({ id: 'att1' })],
    customers: [{ id: 'cust1', companyId: 'cmp1', firstContactAt: null }],
  });
  const actor = testActor();
  const first = await distributionService.confirmLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r1', notes: 'confirmed by phone', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(first.status, 'PHONE_CONFIRMED');
  assert.strictEqual(first.confirmedBy, 'emp1');
  assert.ok(first.confirmedAt);
  assert.ok(first.firstContactAt);
  assert.strictEqual(first.nextCallbackAt, null);
  const r1 = db.state.requests.find((r) => r.id === 'r1');
  assert.strictEqual(r1.followUpStatus, 'PHONE_CONFIRMED');
  assert.ok(r1.confirmedAt);
  assert.strictEqual(r1.confirmedBy, 'emp1');
  assert.strictEqual(r1.nextCallbackAt, null);
  assert.ok(db.state.customers.find((c) => c.id === 'cust1').firstContactAt);
  const logsAfterFirst = db.state.activityLogs.length;
  const socketsAfterFirst = socketEvents.length;

  const again = await distributionService.confirmLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r1', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(again.success, true);
  assert.strictEqual(again.alreadyConfirmed, true);
  assert.strictEqual(db.state.activityLogs.length, logsAfterFirst, 'no duplicate audit on second confirm');
  assert.strictEqual(socketEvents.length, socketsAfterFirst, 'no duplicate socket on second confirm');

  await assert.rejects(
    () => distributionService.confirmLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_colleague', actor, prismaClient: db.prisma }),
    (err) => err.status === 404
  );
  await assert.rejects(
    () => distributionService.confirmLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_cancelled', actor, prismaClient: db.prisma }),
    (err) => err.status === 409
  );
  await assert.rejects(
    () => distributionService.confirmLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_placed', actor, prismaClient: db.prisma }),
    (err) => err.status === 409
  );

  const booking = await distributionService.confirmLead({
    companyId: 'cmp1', kind: 'DEMO_BOOKING', id: 'att1', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(booking.status, 'CONFIRMED');
  assert.strictEqual(db.state.attendees.find((a) => a.id === 'att1').attendanceStatus, 'CONFIRMED');
});

test('cancelLead — reason requirement, already cancelled, status guards, LOST only when nothing else open', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null, cmp2: null },
    requests: [
      leadRequest({ id: 'r_reason', customerId: 'c_reason', nextCallbackAt: new Date(Date.now() + 100000) }),
      leadRequest({ id: 'r_no_reason', customerId: 'c_plain' }),
      leadRequest({ id: 'r_attended', followUpStatus: 'ATTENDED' }),
      leadRequest({ id: 'r_placed', assignedAttendeeId: 'att_existing' }),
      leadRequest({ id: 'r_has_other', customerId: 'c_other' }),
      leadRequest({ id: 'r_converted', customerId: 'c_converted' }),
      leadRequest({ id: 'r_other_company', companyId: 'cmp2', customerId: 'c_cmp2' }),
    ],
    attendees: [
      leadAttendee({ id: 'att_open_other', companyId: 'cmp1', customerId: 'c_other', attendanceStatus: 'REGISTERED' }),
      leadAttendee({ id: 'att_attended', companyId: 'cmp1', attendanceStatus: 'ATTENDED' }),
    ],
    customers: [
      { id: 'c_reason', companyId: 'cmp1', leadStage: 'NEW_LEAD' },
      { id: 'c_plain', companyId: 'cmp1', leadStage: 'NEW_LEAD' },
      { id: 'c_other', companyId: 'cmp1', leadStage: 'NEW_LEAD' },
      { id: 'c_converted', companyId: 'cmp1', leadStage: 'CONVERTED' },
      { id: 'c_cmp2', companyId: 'cmp2', leadStage: 'NEW_LEAD' },
    ],
  });
  const actor = testActor();
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: true } });

  await assert.rejects(
    () => distributionService.cancelLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_reason', reason: '  ', actor, prismaClient: db.prisma }),
    (err) => err.status === 400 && err.code === 'CANCEL_REASON_REQUIRED'
  );
  const cancelled = await distributionService.cancelLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_reason', reason: 'no interest', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(cancelled.status, 'CANCELLED');
  assert.strictEqual(cancelled.customerMarkedLost, true);
  const rReason = db.state.requests.find((r) => r.id === 'r_reason');
  assert.strictEqual(rReason.followUpStatus, 'CANCELLED');
  assert.strictEqual(rReason.cancelReason, 'no interest');
  assert.strictEqual(rReason.nextCallbackAt, null);
  assert.strictEqual(db.state.customers.find((c) => c.id === 'c_reason').leadStage, 'LOST');

  const logsBefore = db.state.activityLogs.length;
  const again = await distributionService.cancelLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_reason', reason: '', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(again.alreadyCancelled, true);
  assert.strictEqual(db.state.activityLogs.length, logsBefore);

  // requireCancelReason off -> no reason is fine
  setConfig(db, 'cmp1', { callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false } });
  const noReason = await distributionService.cancelLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_no_reason', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(noReason.cancelReason, null);
  assert.strictEqual(db.state.customers.find((c) => c.id === 'c_plain').leadStage, 'LOST');

  await assert.rejects(
    () => distributionService.cancelLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_attended', actor, prismaClient: db.prisma }),
    (err) => err.status === 409
  );
  await assert.rejects(
    () => distributionService.cancelLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_placed', actor, prismaClient: db.prisma }),
    (err) => err.status === 409
  );
  await assert.rejects(
    () => distributionService.cancelLead({ companyId: 'cmp1', kind: 'DEMO_BOOKING', id: 'att_attended', actor, prismaClient: db.prisma }),
    (err) => err.status === 409
  );
  await assert.rejects(
    () => distributionService.cancelLead({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_other_company', actor: testActor({ isSupervisor: true, role: 'OWNER' }), prismaClient: db.prisma }),
    (err) => err.status === 404
  );

  // Another open booking for the same customer -> not LOST
  const hasOther = await distributionService.cancelLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_has_other', reason: 'x', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(hasOther.customerMarkedLost, false);
  assert.strictEqual(db.state.customers.find((c) => c.id === 'c_other').leadStage, 'NEW_LEAD');

  // CONVERTED customer is never downgraded to LOST
  const converted = await distributionService.cancelLead({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_converted', reason: 'x', actor, prismaClient: db.prisma,
  });
  assert.strictEqual(converted.customerMarkedLost, false);
  assert.strictEqual(db.state.customers.find((c) => c.id === 'c_converted').leadStage, 'CONVERTED');
});

/* ------------------------------------------------------------------ */
/* queue / history / workload / stats                                  */
/* ------------------------------------------------------------------ */

test('confirmation queue — SQL level paging/filtering, forced me for employee, escaped search', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null },
    queueCounts: { ALL: 2, UNASSIGNED: 1, NEW: 2, CALLBACK_DUE: 1, SLA_BREACHED: 1, NO_ANSWER: 1, CONFIRMED: 1 },
    queueItems: [{
      kind: 'DEMO_REQUEST', id: 'r1', studentName: 'اسم', guardianName: null, phone: '010',
      age: 9, branchId: 'br1', branchName: 'فرع', locationType: 'OFFLINE', sourceChannel: 'FACEBOOK',
      status: 'NEW', assignedToId: 'emp1', assignedToName: 'موظف', leadAssignedAt: new Date(),
      firstContactAt: null, callAttempts: 0, noAnswerCount: 2, lastCallResult: 'unreached',
      lastCallAttemptAt: null, nextCallbackAt: new Date(Date.now() - 1000),
      nextAllowedNoAnswerAt: new Date(Date.now() + 1000), maxNoAnswerReached: false,
      slaBreached: true, confirmedAt: null, demoDayId: null, demoDayTitle: null, demoDayAt: null,
      conversationId: null, customerId: 'cust1', createdAt: new Date(),
      notes: 'عايزة تفاصيل الكامب [ATTR: {"source":"FACEBOOK"}]',
    }],
  });
  setConfig(db, 'cmp1', {
    callCycle: { intervalMinutes: 30, maxCallsNoAnswer: 3, requireCancelReason: false },
    sla: { enabled: true, enabledAt: '2025-01-01T00:00:00.000Z', firstContactMinutes: 15 },
  });
  const employee = testActor();
  const res = await distributionService.getConfirmationQueue({
    companyId: 'cmp1',
    assignedTo: 'other_employee',
    bucket: 'CALLBACK_DUE',
    search: '50%_\\x',
    page: 2,
    limit: 500,
    actor: employee,
    isSupervisor: false,
    prismaClient: db.prisma,
  });
  assert.strictEqual(res.page, 2);
  assert.strictEqual(res.limit, 100, 'limit clamped to max 100');
  assert.strictEqual(res.total, 1);
  assert.strictEqual(res.isSupervisor, false);
  assert.strictEqual(res.items[0].noAnswerCount, 2);
  assert.strictEqual(res.items[0].maxNoAnswerReached, false);
  assert.strictEqual(res.items[0].slaBreached, true);
  assert.strictEqual(res.items[0].samePhoneCount, 1);
  assert.strictEqual(res.items[0].notes, 'عايزة تفاصيل الكامب', 'staff see the note without the tag');
  assert.strictEqual(res.counts.NO_ANSWER, 1);
  const countQuery = db.state.rawQueries.find((q) => q.sql.includes('COUNT(*) FILTER'));
  const itemQuery = db.state.rawQueries.find((q) => q.sql.includes('LEFT JOIN LATERAL'));
  assert.ok(countQuery && itemQuery);
  assert.ok(itemQuery.sql.includes('r.notes AS notes') && itemQuery.sql.includes('a.notes AS notes'));
  assert.ok(itemQuery.sql.includes('samePhoneCount'));
  assert.ok(itemQuery.sql.includes('PARTITION BY RIGHT('));
  assert.ok(!countQuery.sql.includes('samePhoneCount'));
  assert.ok(countQuery.params.includes('emp1'), 'employee forced to me');
  assert.ok(!countQuery.params.includes('other_employee'), 'requested other employee ignored for agent');
  assert.ok(itemQuery.params.includes('emp1'));
  assert.ok(itemQuery.params.includes('%50\\%\\_\\\\x%'), 'search wildcard escaped as bound parameter');
  assert.ok(!itemQuery.sql.includes('50%_\\x'), 'search text not interpolated');
  assert.ok(itemQuery.sql.includes('LIMIT $') && itemQuery.sql.includes('OFFSET $'));

  // Supervisor can request another assignedTo; company isolation via companyId param
  const supervisor = testActor({ id: 'sup1', role: 'OWNER', isSupervisor: true });
  db.state.rawQueries.length = 0;
  const supRes = await distributionService.getConfirmationQueue({
    companyId: 'cmp1', assignedTo: 'other_employee', bucket: 'ALL', actor: supervisor,
    isSupervisor: true, prismaClient: db.prisma,
  });
  assert.strictEqual(supRes.total, 2);
  assert.strictEqual(supRes.isSupervisor, true);
  const supQuery = db.state.rawQueries.find((q) => q.sql.includes('COUNT(*) FILTER'));
  assert.ok(supQuery.params.includes('cmp1'));
  assert.ok(supQuery.params.includes('other_employee'));

  await assert.rejects(
    () => distributionService.getConfirmationQueue({ companyId: 'cmp1', bucket: 'NOPE', actor: employee, prismaClient: db.prisma }),
    (err) => err.status === 400
  );
});

test('lead history, workload and stats calculations', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null },
    requests: [leadRequest({ id: 'r_hist', customerId: 'cust1' })],
    callLogs: [
      { id: 'l1', companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_hist', channel: 'PHONE', result: 'unreached', notes: 'n1', createdAt: new Date('2026-01-02T10:00:00Z'), nextCallbackAt: null, telephonySessionId: null, userId: 'emp1', userName: 'موظف', durationSeconds: 10 },
    ],
    assignments: [
      { id: 'a1', companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_hist', fromUserId: null, toUserId: 'emp1', toUserName: 'موظف', assignedBy: 'AUTO', strategy: 'ROUND_ROBIN', ruleName: null, reason: null, isActive: true, assignedAt: new Date('2026-01-02T09:00:00Z') },
    ],
    staff: [{
      companyId: 'cmp1', role: 'AGENT', user: { id: 'emp1', firstName: 'أحمد', lastName: 'سالم', email: 'a@test.com', role: 'AGENT', isActive: true, availability: 'available', timezone: 'Africa/Cairo' },
    }],
    activeLoadRows: [{ userId: 'emp1', cnt: 3 }],
    dailyRows: [{ userId: 'emp1', cnt: 2 }],
    workloadUnassigned: 4,
    workloadConfirmedRows: [{ userId: 'emp1', cnt: 2 }],
    workloadSlaRows: [{ userId: 'emp1', cnt: 1 }],
    statsTotal: { assigned: 4, contacted: 3, confirmed: 2, converted: 1, avgSpeedToLeadMinutes: 15.555 },
    statsEmployees: [{ userId: 'emp1', assignedToName: 'أحمد سالم', assigned: 2, contacted: 2, confirmed: 1, converted: 1, avgSpeedToLeadMinutes: 10 }],
  });
  setConfig(db, 'cmp1', {
    callCycle: { intervalMinutes: 30, maxCallsNoAnswer: 3, requireCancelReason: false },
    sla: { enabled: true, enabledAt: '2025-01-01T00:00:00.000Z', firstContactMinutes: 15 },
    maxOpenLeads: 5,
    dailyCap: 4,
    memberDailyQuotas: { emp1: 7 },
  });

  const myHistory = await distributionService.getLeadHistory({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_hist', actor: testActor(), isSupervisor: false, prismaClient: db.prisma,
  });
  assert.strictEqual(myHistory.callLogs.length, 1);
  assert.strictEqual(myHistory.assignments.length, 1);
  await assert.rejects(
    () => distributionService.getLeadHistory({ companyId: 'cmp1', kind: 'DEMO_REQUEST', id: 'r_hist', actor: testActor({ id: 'emp2' }), prismaClient: db.prisma }),
    (err) => err.status === 404
  );

  const workload = await distributionService.getWorkload('cmp1', db.prisma, { now: new Date('2026-01-05T10:00:00Z') });
  assert.strictEqual(workload.unassignedCount, 4);
  assert.strictEqual(workload.employees.length, 1);
  assert.deepStrictEqual(workload.employees[0], {
    id: 'emp1', name: 'أحمد سالم', online: false, availability: 'available',
    openCount: 3, todayConfirmedCount: 2, slaBreachedCount: 1,
    dailyAssignedCount: 2, dailyCap: 7, maxOpenLeads: 5,
  });

  const stats = await distributionService.getConfirmationStats({
    companyId: 'cmp1', startDate: '2026-01-01', endDate: '2026-01-31', strategy: 'ROUND_ROBIN', prismaClient: db.prisma,
  });
  assert.strictEqual(stats.totals.assigned, 4);
  assert.strictEqual(stats.totals.converted, 1);
  assert.strictEqual(stats.totals.conversionRate, 25);
  assert.strictEqual(stats.totals.avgSpeedToLeadMinutes, 15.56);
  assert.strictEqual(stats.employees[0].name, 'أحمد سالم');
  assert.strictEqual(stats.employees[0].conversionRate, 50);
  assert.strictEqual(stats.employees.length, 1);

  const statsSql = db.state.rawQueries.filter((q) => q.sql.includes('WITH leads AS'));
  assert.ok(statsSql.length >= 2);
  assert.ok(statsSql.every((q) => q.sql.includes('UPPER(COALESCE(r."assignmentStrategy", \'\')) = UPPER($4)')));
  assert.ok(statsSql.every((q) => q.params[0] === 'cmp1' && q.params[3] === 'ROUND_ROBIN'));

  await assert.rejects(
    () => distributionService.getConfirmationStats({ companyId: 'cmp1', startDate: '2026-02-01', endDate: '2026-01-01', prismaClient: db.prisma }),
    (err) => err.status === 400
  );
  await assert.rejects(
    () => distributionService.getConfirmationStats({ companyId: 'cmp1', startDate: '2024-01-01', endDate: '2026-01-01', prismaClient: db.prisma }),
    (err) => err.status === 400
  );
});

/* ------------------------------------------------------------------ */
/* Existing registration controller fixes                              */
/* ------------------------------------------------------------------ */

test('assignDemoDayRequests carries lead call-cycle state to new booking; follow-up status fills confirmation fields', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null },
    demoDays: [{
      id: 'day1', companyId: 'cmp1', title: 'ديمو داي', scheduledAt: new Date(Date.now() + 86400000),
      durationMinutes: 60, locationType: 'OFFLINE', branchId: 'br1', branchName: 'فرع', branchClassrooms: null,
      room: 'قاعة', capacity: 20, status: 'SCHEDULED', classroomId: null,
    }],
    requests: [
      leadRequest({
        id: 'req_carry', customerId: 'cust1', followUpStatus: 'PHONE_CONFIRMED',
        assignedToId: 'emp1', assignedToName: 'موظف', assignedAt: null,
        leadAssignedAt: new Date('2026-01-01T10:00:00Z'),
        assignmentStrategy: 'WEIGHTED',
        firstContactAt: new Date('2026-01-01T10:05:00Z'),
        lastCallAttemptAt: new Date('2026-01-01T10:10:00Z'),
        callAttempts: 3,
        lastCallResult: 'reached',
        nextCallbackAt: new Date('2026-01-01T12:00:00Z'),
        slaEscalatedAt: new Date('2026-01-01T10:30:00Z'),
        slaReassignedCount: 2,
        confirmedAt: new Date('2026-01-01T10:20:00Z'),
        confirmedBy: 'emp1',
        callbackRemindedAt: new Date('2026-01-01T11:50:00Z'),
        branchId: 'br1', sourceChannel: 'WHATSAPP', registeredByType: 'EMPLOYEE', registeredByName: 'موظف',
      }),
      leadRequest({ id: 'req_followup', followUpStatus: 'NEW', customerId: 'cust2' }),
    ],
  });
  const notificationOrig = notificationService.createNotification;
  notificationService.createNotification = async (payload) => ({ id: 'n1', ...payload });
  t.after(() => { notificationService.createNotification = notificationOrig; });
  const eduNotif = require('../../services/educationNotificationService');
  const originalNotifyRegistered = eduNotif.notifyDemoDayRegistered;
  if (typeof originalNotifyRegistered === 'function') {
    eduNotif.notifyDemoDayRegistered = async () => ({ success: true });
    t.after(() => { eduNotif.notifyDemoDayRegistered = originalNotifyRegistered; });
  }
  const owner = { id: 'owner1', companyId: 'cmp1', role: 'OWNER', name: 'المالك' };

  const res = mockRes();
  await registrationsController.assignDemoDayRequests(
    { user: owner, body: { demoDayId: 'day1', requestIds: ['req_carry'] }, params: {} },
    res
  );
  assert.strictEqual(res.state.statusCode, 200);
  assert.strictEqual(res.state.body.data.assignedCount, 1);
  const insert = db.state.lastAttendeeInsert;
  assert.ok(insert, 'attendee inserted');
  for (const col of [
    'leadAssignedAt', 'assignmentStrategy', 'firstContactAt', 'lastCallAttemptAt',
    'callAttempts', 'lastCallResult', 'nextCallbackAt', 'slaEscalatedAt',
    'slaReassignedCount', 'confirmedAt', 'confirmedBy', 'callbackRemindedAt',
  ]) {
    assert.ok(insert.sql.includes(`"${col}"`), `INSERT must carry ${col}`);
  }
  const p = insert.params;
  assert.strictEqual(new Date(p[19]).getTime(), new Date('2026-01-01T10:00:00Z').getTime());
  assert.strictEqual(p[20], 'WEIGHTED');
  assert.strictEqual(new Date(p[21]).getTime(), new Date('2026-01-01T10:05:00Z').getTime());
  assert.strictEqual(new Date(p[22]).getTime(), new Date('2026-01-01T10:10:00Z').getTime());
  assert.strictEqual(p[23], 3);
  assert.strictEqual(p[24], 'reached');
  assert.strictEqual(new Date(p[25]).getTime(), new Date('2026-01-01T12:00:00Z').getTime());
  assert.strictEqual(new Date(p[26]).getTime(), new Date('2026-01-01T10:30:00Z').getTime());
  assert.strictEqual(p[27], 2);
  assert.strictEqual(new Date(p[28]).getTime(), new Date('2026-01-01T10:20:00Z').getTime());
  assert.strictEqual(p[29], 'emp1');
  assert.strictEqual(new Date(p[30]).getTime(), new Date('2026-01-01T11:50:00Z').getTime());

  // Old board follow-up status fills confirmedAt/confirmedBy/firstContactAt for PHONE_CONFIRMED
  const followReq = db.state.requests.find((r) => r.id === 'req_followup');
  followReq.confirmedAt = null;
  followReq.confirmedBy = null;
  followReq.firstContactAt = null;
  const statusRes = mockRes();
  await registrationsController.updateRegistrationFollowUpStatus(
    { user: { id: 'u9', companyId: 'cmp1', role: 'OWNER' }, params: { kind: 'DEMO_REQUEST', id: 'req_followup' }, body: { followUpStatus: 'PHONE_CONFIRMED' } },
    statusRes
  );
  assert.strictEqual(statusRes.state.statusCode, 200);
  assert.strictEqual(followReq.followUpStatus, 'PHONE_CONFIRMED');
  assert.ok(followReq.confirmedAt);
  assert.ok(followReq.firstContactAt);
  assert.strictEqual(followReq.confirmedBy, 'u9');
  assert.ok(db.state.lastRequestUpdate.sql.includes('"confirmedAt" = CASE WHEN $1 = \'PHONE_CONFIRMED\''));
});

test('finished-event bookings are excluded from distribution, queue and workload queries', async (t) => {
  const { db } = setup(t, {
    companies: { cmp1: null },
    staff: [{
      companyId: 'cmp1',
      role: 'AGENT',
      user: {
        id: 'emp1', firstName: 'أحمد', lastName: 'سالم', email: 'a@test.com',
        role: 'AGENT', isActive: true, availability: 'available', timezone: 'Africa/Cairo',
      },
    }],
  });
  setConfig(db, 'cmp1', {
    enabled: true,
    strategy: 'ROUND_ROBIN',
    assigneeUserIds: ['emp1'],
    notifyAssignee: false,
    callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false },
    sla: { enabled: true, enabledAt: '2025-01-01T00:00:00.000Z', firstContactMinutes: 15 },
  });
  await distributionService.getConfirmationQueue({
    companyId: 'cmp1', actor: testActor({ isSupervisor: true }), isSupervisor: true, prismaClient: db.prisma,
  });
  await distributionService.getWorkload('cmp1', db.prisma, { now: new Date('2026-01-05T10:00:00Z') });
  await distributionService.distributeUnassignedLeads('cmp1', db.prisma);

  const isUpcomingFilter = (sql) => (
    sql.includes('"education_demo_days" ev')
    && sql.includes("NOT IN ('CANCELLED', 'COMPLETED')")
    && sql.includes('make_interval')
  );
  const queueQueries = db.state.rawQueries.filter((q) => q.sql.includes('WITH base AS'));
  assert.ok(queueQueries.length >= 2);
  assert.ok(queueQueries.every((q) => isUpcomingFilter(q.sql)), 'queue booking branch uses upcomingEventSql');

  const workloadUnassigned = db.state.rawQueries.find((q) => (
    q.sql.includes('AS cnt') && q.sql.includes('FROM "education_demo_attendees" a') && q.params.length === 1
  ));
  assert.ok(workloadUnassigned && isUpcomingFilter(workloadUnassigned.sql), 'workload unassigned excludes finished bookings');

  const workloadSla = db.state.rawQueries.find((q) => (
    q.sql.includes('"firstContactAt" IS NULL') && q.sql.includes('COALESCE("leadAssignedAt", "assignedAt") < $2')
  ));
  assert.ok(workloadSla && isUpcomingFilter(workloadSla.sql), 'workload SLA count excludes finished bookings');

  const distributeBooking = db.state.rawQueries.find((q) => (
    q.sql.includes('FROM "education_demo_attendees" a') && q.sql.includes('LIMIT 200')
  ));
  assert.ok(distributeBooking && isUpcomingFilter(distributeBooking.sql), 'distribution excludes finished bookings');

  const staffActive = db.state.rawQueries.find((q) => (
    q.sql.includes('GROUP BY "assignedToId"') && q.sql.includes('"assignedAttendeeId" IS NULL')
  ));
  assert.ok(staffActive && isUpcomingFilter(staffActive.sql), 'active load excludes finished bookings');
});

test('SLA enabledAt is set on enable, ignored from request, and cleared on disable', async (t) => {
  const { db } = setup(t, { companies: { cmp1: null } });
  const actor = { id: 'owner1', name: 'المالك' };
  const enabled = await distributionService.updateDistributionConfig(
    'cmp1',
    { sla: { enabled: true, enabledAt: '1999-01-01T00:00:00.000Z', firstContactMinutes: 20 } },
    actor,
    db.prisma
  );
  assert.ok(enabled.sla.enabledAt);
  assert.notStrictEqual(enabled.sla.enabledAt, '1999-01-01T00:00:00.000Z');
  const enabledAt = enabled.sla.enabledAt;

  const updated = await distributionService.updateDistributionConfig(
    'cmp1',
    { sla: { enabledAt: '2000-01-01T00:00:00.000Z', firstContactMinutes: 25 } },
    actor,
    db.prisma
  );
  assert.strictEqual(updated.sla.enabledAt, enabledAt);
  assert.strictEqual(updated.sla.firstContactMinutes, 25);

  const disabled = await distributionService.updateDistributionConfig(
    'cmp1',
    { sla: { enabled: false } },
    actor,
    db.prisma
  );
  assert.strictEqual(disabled.sla.enabledAt, null);
});

test('applyAssignmentToRecord preserves leadAssignedAt for same owner and clears SLA escalation for new owner', async (t) => {
  const original = new Date('2026-01-01T10:00:00Z');
  const { db } = setup(t, {
    companies: { cmp1: null },
    requests: [leadRequest({ id: 'r_assign', assignedToId: 'emp1', leadAssignedAt: original, slaEscalatedAt: new Date() })],
  });
  const actor = { id: 'owner1', name: 'المالك' };
  await distributionService.applyAssignmentToRecord({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_assign',
    assignee: { id: 'emp1', name: 'موظف' }, notifyAssignee: false, syncCustomerOwner: false,
    prismaClient: db.prisma, actor, strategy: 'MANUAL',
  });
  let row = db.state.requests.find((r) => r.id === 'r_assign');
  assert.strictEqual(new Date(row.leadAssignedAt).getTime(), original.getTime(), 'same owner keeps timestamp');
  assert.ok(row.slaEscalatedAt);

  await distributionService.applyAssignmentToRecord({
    companyId: 'cmp1', kind: 'DEMO_REQUEST', recordId: 'r_assign',
    assignee: { id: 'emp2', name: 'موظف آخر' }, notifyAssignee: false, syncCustomerOwner: false,
    prismaClient: db.prisma, actor, strategy: 'MANUAL',
  });
  row = db.state.requests.find((r) => r.id === 'r_assign');
  assert.notStrictEqual(new Date(row.leadAssignedAt).getTime(), original.getTime(), 'new owner restarts timestamp');
  assert.strictEqual(row.slaEscalatedAt, null, 'new owner clears SLA escalation');
});
