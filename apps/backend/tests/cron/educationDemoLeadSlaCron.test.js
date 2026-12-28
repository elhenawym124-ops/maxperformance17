let mockPrisma;
let state;

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('../../services/notificationService', () => ({
  createNotification: jest.fn(async () => ({ id: 'notif_1' })),
}));

jest.mock('../../services/socketService', () => ({
  emitToCompany: jest.fn(),
}));

jest.mock('../../services/educationDemoLeads/staff', () => ({
  listEligibleStaff: jest.fn(async () => []),
  enrichStaffAvailability: jest.fn(async ({ staffList }) => staffList || []),
}));

jest.mock('../../services/educationDemoLeads/picking', () => ({
  resolveCandidateForLead: jest.fn(),
}));

jest.mock('../../services/educationDemoLeads/assignments', () => ({
  applyAssignmentToRecord: jest.fn(),
}));

jest.mock('../../services/educationDemoLeads/transaction', () => ({
  runWithCompanyLock: jest.fn(async (prisma, companyId, fn) => fn(prisma)),
}));

jest.mock('../../services/educationDemoLeads/sideEffects', () => ({
  queueAudit: jest.fn(),
  runEffects: jest.fn(async () => {}),
}));

const notificationService = require('../../services/notificationService');
const socketService = require('../../services/socketService');
const picking = require('../../services/educationDemoLeads/picking');
const assignments = require('../../services/educationDemoLeads/assignments');
const { runEducationDemoLeadSlaPass } = require('../../cron/educationDemoLeadSlaCron');

function demoConfig(overrides = {}) {
  return {
    demoDayLeadDistribution: {
      strategy: 'ROUND_ROBIN',
      assigneeUserIds: ['owner_1', 'owner_2'],
      callCycle: { intervalMinutes: 0, maxCallsNoAnswer: 0, requireCancelReason: false },
      sla: {
        enabled: true,
        enabledAt: '2025-01-01T00:00:00.000Z',
        firstContactMinutes: 15,
        autoReassignMinutes: 0,
        maxAutoReassigns: 2,
        notifySupervisorOnBreach: false,
        ...(overrides.sla || {}),
      },
      workingHours: { enabled: false, timezone: 'Africa/Cairo', days: [], start: '09:00', end: '18:00', ...(overrides.workingHours || {}) },
      supervisorUserIds: overrides.supervisorUserIds || [],
      ...(overrides.extra || {}),
    },
  };
}

function addCompany(id, configOverrides = {}) {
  const settings = demoConfig(configOverrides);
  state.companySettings.set(id, settings);
  state.companyRows.push({ id, settings: JSON.stringify(settings) });
}

function requestRow(overrides = {}) {
  const now = overrides.now || new Date();
  return {
    id: 'req_1',
    companyId: 'cmp_1',
    kind: 'DEMO_REQUEST',
    customerId: 'cust_1',
    studentName: 'Student Name',
    phone: '01012345678',
    assignedToId: 'owner_1',
    assignedToName: 'Owner One',
    assignedAttendeeId: null,
    followUpStatus: 'NEW',
    firstContactAt: null,
    leadAssignedAt: new Date(now.getTime() - 120 * 60000),
    createdAt: new Date(now.getTime() - 120 * 60000),
    slaEscalatedAt: null,
    slaReassignedCount: 0,
    nextCallbackAt: null,
    callbackRemindedAt: null,
    ...overrides,
  };
}

function attendeeRow(overrides = {}) {
  return {
    id: 'att_1',
    companyId: 'cmp_1',
    kind: 'DEMO_BOOKING',
    demoDayId: 'day_1',
    customerId: 'cust_1',
    studentName: 'Student Name',
    phone: '01012345678',
    assignedToId: 'owner_1',
    assignedToName: 'Owner One',
    attendanceStatus: 'REGISTERED',
    firstContactAt: null,
    leadAssignedAt: new Date(Date.now() - 120 * 60000),
    createdAt: new Date(Date.now() - 120 * 60000),
    slaEscalatedAt: null,
    slaReassignedCount: 0,
    nextCallbackAt: null,
    callbackRemindedAt: null,
    eventFinished: false,
    ...overrides,
  };
}

function setupPrisma() {
  mockPrisma = {
    $queryRawUnsafe: jest.fn(async (sql, ...params) => {
      if (sql.includes('FROM "companies"') && sql.includes('LIKE')) {
        return state.companyRows;
      }
      if (sql.includes('AS "slaReassignedCount"') && sql.includes('ORDER BY "leadAssignedAt"')) {
        const [companyId, freshness, enabledAt] = params;
        if (state.failCompanies.has(companyId)) throw new Error('company query failed');
        const freshMs = new Date(freshness).getTime();
        const enabledMs = new Date(enabledAt).getTime();
        const rows = [];
        for (const row of state.requests) {
          if (row.companyId !== companyId) continue;
          if (row.assignedAttendeeId) continue;
          if ((row.followUpStatus || 'NEW') !== 'NEW') continue;
          if (!row.assignedToId || row.firstContactAt) continue;
          if (new Date(row.createdAt).getTime() < freshMs) continue;
          if (new Date(row.leadAssignedAt).getTime() < enabledMs) continue;
          rows.push({ ...row, kind: 'DEMO_REQUEST' });
        }
        for (const row of state.attendees) {
          if (row.companyId !== companyId || row.eventFinished) continue;
          if ((row.attendanceStatus || 'REGISTERED') !== 'REGISTERED') continue;
          if (!row.assignedToId || row.firstContactAt) continue;
          if (new Date(row.createdAt).getTime() < freshMs) continue;
          if (new Date(row.leadAssignedAt).getTime() < enabledMs) continue;
          rows.push({ ...row, kind: 'DEMO_BOOKING' });
        }
        return rows.sort((a, b) => new Date(a.leadAssignedAt) - new Date(b.leadAssignedAt));
      }
      if (sql.includes('"slaEscalatedAt" IS NULL') && sql.includes('RETURNING "id", "assignedToId"')) {
        const isRequest = sql.includes('"education_demo_requests"');
        const row = (isRequest ? state.requests : state.attendees).find((r) => r.id === params[0] && r.companyId === params[1]);
        if (!row || row.slaEscalatedAt) return [];
        row.slaEscalatedAt = new Date();
        return [{ id: row.id, assignedToId: row.assignedToId }];
      }
      if (sql.includes('FOR UPDATE')) {
        const isRequest = sql.includes('"education_demo_requests"');
        const row = (isRequest ? state.requests : state.attendees).find((r) => r.id === params[0] && r.companyId === params[1]);
        if (!row) return [];
        if (!row.assignedToId || row.firstContactAt) return [];
        if (isRequest && ((row.followUpStatus || 'NEW') !== 'NEW' || row.assignedAttendeeId)) return [];
        if (!isRequest && ((row.attendanceStatus || 'REGISTERED') !== 'REGISTERED' || row.eventFinished)) return [];
        return [{ ...row }];
      }
      if (sql.includes('BETWEEN $1 AND $2')) {
        const fromMs = new Date(params[0]).getTime();
        const toMs = new Date(params[1]).getTime();
        const rows = [];
        for (const row of state.requests) {
          if (!row.nextCallbackAt || row.callbackRemindedAt) continue;
          if (row.assignedAttendeeId) continue;
          if (!['NEW', 'PHONE_CONFIRMED'].includes(row.followUpStatus || 'NEW')) continue;
          const ts = new Date(row.nextCallbackAt).getTime();
          if (ts < fromMs || ts > toMs) continue;
          rows.push({ ...row, kind: 'DEMO_REQUEST' });
        }
        for (const row of state.attendees) {
          if (!row.nextCallbackAt || row.callbackRemindedAt || row.eventFinished) continue;
          if (!['REGISTERED', 'CONFIRMED'].includes(row.attendanceStatus || 'REGISTERED')) continue;
          const ts = new Date(row.nextCallbackAt).getTime();
          if (ts < fromMs || ts > toMs) continue;
          rows.push({ ...row, kind: 'DEMO_BOOKING' });
        }
        return rows;
      }
      if (sql.includes('"callbackRemindedAt" IS NULL') && sql.includes('RETURNING "id", "assignedToId"')) {
        const isRequest = sql.includes('"education_demo_requests"');
        const row = (isRequest ? state.requests : state.attendees).find((r) => r.id === params[0] && r.companyId === params[1]);
        if (!row || row.callbackRemindedAt) return [];
        row.callbackRemindedAt = new Date();
        return [{ id: row.id, assignedToId: row.assignedToId }];
      }
      return [];
    }),
    $executeRawUnsafe: jest.fn(async (sql, ...params) => {
      if (sql.includes('"slaReassignedCount" = COALESCE')) {
        const isRequest = sql.includes('"education_demo_requests"');
        const row = (isRequest ? state.requests : state.attendees).find((r) => r.id === params[0] && r.companyId === params[1]);
        if (row) {
          row.slaReassignedCount = Number(row.slaReassignedCount || 0) + 1;
          row.slaEscalatedAt = null;
        }
      }
      return 1;
    }),
    company: {
      findUnique: jest.fn(async ({ where }) => {
        const settings = state.companySettings.get(where.id);
        return { id: where.id, settings: settings ? JSON.stringify(settings) : null };
      }),
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  state = {
    companyRows: [],
    companySettings: new Map(),
    requests: [],
    attendees: [],
    failCompanies: new Set(),
  };
  setupPrisma();
  picking.resolveCandidateForLead.mockResolvedValue({ candidate: null, strategy: 'ROUND_ROBIN' });
  assignments.applyAssignmentToRecord.mockImplementation(async ({ companyId, kind, recordId, assignee }) => {
    const rows = kind === 'DEMO_REQUEST' ? state.requests : state.attendees;
    const row = rows.find((r) => r.id === recordId && r.companyId === companyId);
    if (row) {
      row.assignedToId = assignee.id;
      row.assignedToName = assignee.name;
      row.leadAssignedAt = new Date();
      row.slaEscalatedAt = null;
      row.assignmentStrategy = 'SLA_AUTO_REASSIGN';
    }
    return { assignedToId: assignee.id, assignedToName: assignee.name, assignmentId: 'assign_1' };
  });
});

describe('educationDemoLeadSlaCron', () => {
  test('alerts once, groups per employee, and emits ids/counts only', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { firstContactMinutes: 15, autoReassignMinutes: 0 }, supervisorUserIds: ['sup_1'] });
    state.requests.push(
      requestRow({ id: 'req_1', companyId: 'cmp_1', assignedToId: 'owner_1', now }),
      requestRow({ id: 'req_2', companyId: 'cmp_1', assignedToId: 'owner_1', now })
    );
    const first = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(first.alerts).toBe(2);
    expect(first.reassigned).toBe(0);
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
    expect(notificationService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'cmp_1',
      userId: 'owner_1',
      metadata: expect.objectContaining({ count: 2, leadIds: ['req_1', 'req_2'] }),
    }));
    expect(socketService.emitToCompany).toHaveBeenCalledWith(
      'cmp_1',
      'education:demo-lead-sla-breach',
      expect.objectContaining({ ids: ['req_1', 'req_2'], count: 2 })
    );
    const sockPayload = socketService.emitToCompany.mock.calls[0][2];
    expect(JSON.stringify(sockPayload)).not.toContain('01012345678');
    expect(JSON.stringify(sockPayload)).not.toContain('Student Name');

    jest.clearAllMocks();
    const second = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(second.alerts).toBe(0);
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });

  test('alerts supervisors when enabled', async () => {
    const now = new Date();
    addCompany('cmp_1', {
      sla: { firstContactMinutes: 15, autoReassignMinutes: 0, notifySupervisorOnBreach: true },
      supervisorUserIds: ['sup_1', 'sup_2'],
    });
    state.requests.push(requestRow({ now }));
    await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    const supervisorCalls = notificationService.createNotification.mock.calls
      .map(([arg]) => arg)
      .filter((arg) => arg.userId && arg.userId.startsWith('sup_'));
    expect(supervisorCalls.map((c) => c.userId).sort()).toEqual(['sup_1', 'sup_2']);
  });

  test('reassigns with engine excluding current owner and increments count', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { firstContactMinutes: 999, autoReassignMinutes: 30, maxAutoReassigns: 2 } });
    state.requests.push(requestRow({ id: 'req_reassign', assignedToId: 'owner_1', now }));
    picking.resolveCandidateForLead.mockResolvedValue({ candidate: { id: 'owner_2', name: 'Owner Two' }, strategy: 'ROUND_ROBIN' });
    const result = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(result.alerts).toBe(0);
    expect(result.reassigned).toBe(1);
    expect(picking.resolveCandidateForLead).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'cmp_1',
      excludeUserIds: ['owner_1'],
    }));
    expect(assignments.applyAssignmentToRecord).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'cmp_1',
      recordId: 'req_reassign',
      strategy: 'SLA_AUTO_REASSIGN',
      fromUserId: 'owner_1',
      assignee: expect.objectContaining({ id: 'owner_2' }),
    }));
    const row = state.requests.find((r) => r.id === 'req_reassign');
    expect(row.slaReassignedCount).toBe(1);
    expect(row.slaEscalatedAt).toBeNull();
  });

  test('respects maxAutoReassigns', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { firstContactMinutes: 999, autoReassignMinutes: 30, maxAutoReassigns: 2 } });
    state.requests.push(requestRow({ id: 'req_max', slaReassignedCount: 2, now }));
    picking.resolveCandidateForLead.mockResolvedValue({ candidate: { id: 'owner_2', name: 'Owner Two' } });
    const result = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(result.reassigned).toBe(0);
    expect(picking.resolveCandidateForLead).not.toHaveBeenCalled();
    expect(state.requests[0].assignedToId).toBe('owner_1');
  });

  test('nobody suitable keeps lead with owner and retries next pass', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { firstContactMinutes: 999, autoReassignMinutes: 30, maxAutoReassigns: 2 } });
    state.requests.push(requestRow({ id: 'req_keep', now }));
    picking.resolveCandidateForLead.mockResolvedValue({ candidate: null });
    const first = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(first.reassigned).toBe(0);
    expect(picking.resolveCandidateForLead).toHaveBeenCalledTimes(1);
    expect(state.requests[0].assignedToId).toBe('owner_1');
    await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(picking.resolveCandidateForLead).toHaveBeenCalledTimes(2);
    expect(state.requests[0].slaReassignedCount).toBe(0);
  });

  test('old leads assigned before enabledAt are untouched', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { enabledAt: new Date(now.getTime() - 10 * 60000).toISOString(), firstContactMinutes: 0, autoReassignMinutes: 0 } });
    state.requests.push(requestRow({
      id: 'req_old',
      now,
      leadAssignedAt: new Date(now.getTime() - 2 * 3600000),
      createdAt: new Date(now.getTime() - 2 * 3600000),
      slaEscalatedAt: new Date(now.getTime() - 3600000),
    }));
    const result = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(result.alerts).toBe(0);
    expect(result.reassigned).toBe(0);
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });

  test('outside working hours nothing happens; night leads are not late at opening', async () => {
    const now = new Date('2026-01-06T07:05:00.000Z'); // Tuesday 09:05 Cairo
    addCompany('cmp_1', {
      sla: { firstContactMinutes: 15, autoReassignMinutes: 0 },
      workingHours: { enabled: true, timezone: 'Africa/Cairo', days: ['WED'], start: '09:00', end: '17:00' },
    });
    state.requests.push(requestRow({ id: 'req_outside', now }));
    const outside = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(outside.alerts).toBe(0);

    state.companyRows = [];
    state.companySettings = new Map();
    state.requests = [];
    addCompany('cmp_1', {
      sla: { firstContactMinutes: 15, autoReassignMinutes: 0 },
      workingHours: { enabled: true, timezone: 'Africa/Cairo', days: ['TUE'], start: '09:00', end: '17:00' },
    });
    state.requests.push(requestRow({
      id: 'req_night',
      now,
      leadAssignedAt: new Date('2026-01-05T21:00:00.000Z'), // 23:00 Cairo previous night
      createdAt: new Date('2026-01-05T21:00:00.000Z'),
    }));
    const opened = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(opened.alerts).toBe(0);

    const later = new Date('2026-01-06T07:20:00.000Z'); // 09:20 Cairo, now > 15m from 09:00
    const late = await runEducationDemoLeadSlaPass({ now: later, prismaClient: mockPrisma });
    expect(late.alerts).toBe(1);
  });

  test('one failing company does not stop the others', async () => {
    const now = new Date();
    addCompany('cmp_fail', { sla: { firstContactMinutes: 15, autoReassignMinutes: 0 } });
    addCompany('cmp_ok', { sla: { firstContactMinutes: 15, autoReassignMinutes: 0 } });
    state.failCompanies.add('cmp_fail');
    state.requests.push(requestRow({ id: 'req_ok', companyId: 'cmp_ok', now }));
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const result = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    consoleSpy.mockRestore();
    expect(result.alerts).toBe(1);
    expect(notificationService.createNotification).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'cmp_ok' }));
  });

  test('callback reminder goes once to owner; no owner goes to supervisors or nobody', async () => {
    const now = new Date();
    // Company without any SLA setting - reminders need no setting.
    state.companySettings.set('cmp_cb', { demoDayLeadDistribution: { sla: { enabled: false }, supervisorUserIds: ['sup_cb'] } });
    state.requests.push(requestRow({
      id: 'req_cb',
      companyId: 'cmp_cb',
      assignedToId: 'owner_cb',
      nextCallbackAt: new Date(now.getTime() + 2 * 60000),
      now,
    }));
    state.requests.push(requestRow({
      id: 'req_cb_unowned',
      companyId: 'cmp_cb',
      assignedToId: null,
      nextCallbackAt: new Date(now.getTime() - 10 * 60000),
      now,
    }));
    const first = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(first.reminders).toBe(2);
    expect(notificationService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'cmp_cb', userId: 'owner_cb', type: 'EDUCATION_DEMO_LEAD_CALLBACK_DUE',
    }));
    expect(notificationService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'cmp_cb', userId: 'sup_cb', type: 'EDUCATION_DEMO_LEAD_CALLBACK_DUE',
    }));

    jest.clearAllMocks();
    const second = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(second.reminders).toBe(0);
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });

  test('finished-event booking is excluded from SLA candidates', async () => {
    const now = new Date();
    addCompany('cmp_1', { sla: { firstContactMinutes: 15, autoReassignMinutes: 0 } });
    state.attendees.push(attendeeRow({ id: 'att_finished', companyId: 'cmp_1', eventFinished: true, now }));
    const result = await runEducationDemoLeadSlaPass({ now, prismaClient: mockPrisma });
    expect(result.alerts).toBe(0);
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });
});
