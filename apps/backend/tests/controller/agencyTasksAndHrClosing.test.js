let mockPrisma;
let mockCompanySettings = {};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (op) => op(),
}));

jest.mock('../../services/agencyFinanceBridgeService', () => ({
  withAgencyLock: async (prisma, companyId, fn) => fn(prisma),
}));

const {
  getAgencyTasks,
  createAgencyTask,
  updateAgencyTask,
} = require('../../controller/agencyController');
const attendanceService = require('../../services/hr/attendanceService');

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

describe('agency tasks & HR monthly attendance closing', () => {
  beforeEach(() => {
    mockCompanySettings = {};
    mockPrisma = {
      company: {
        findUnique: jest.fn(async () => ({ settings: JSON.stringify(mockCompanySettings) })),
        update: jest.fn(async ({ data }) => {
          mockCompanySettings = JSON.parse(data.settings);
          return { settings: data.settings };
        }),
      },
      user: {
        findMany: jest.fn(async () => [
          { id: 'u-1', firstName: 'أحمد', lastName: 'سيد', email: 'ahmed@h2m.test', role: 'MANAGER' },
        ]),
      },
      attendance: {
        findFirst: jest.fn(async () => ({ id: 'att-1', companyId: 'co-1', date: new Date('2026-12-15T00:00:00.000Z') })),
      },
    };
  });

  test('creates, lists, and updates scheduled agency tasks with client & assignee', async () => {
    mockCompanySettings = { agencyData: { clients: [{ id: 'cli-1', name: 'متجر النور' }], approvals: [], settings: {}, services: [] } };

    const createRes = makeRes();
    await createAgencyTask({
      user: { id: 'u-1', companyId: 'co-1', firstName: 'مدير', lastName: 'الوكالة' },
      body: {
        title: 'زيارة متابعة خطة يناير',
        activityType: 'VISIT',
        dueAt: '2026-12-30T14:00:00Z',
        reminderMinutesBefore: 60,
        clientId: 'cli-1',
        assigneeName: 'أحمد سيد',
        priority: 'HIGH',
      },
    }, createRes);

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.success).toBe(true);
    const taskId = createRes.body.data.id;
    expect(createRes.body.data).toMatchObject({
      activityType: 'VISIT',
      clientId: 'cli-1',
      clientName: 'متجر النور',
      assigneeId: 'u-1',
      assigneeName: 'أحمد سيد',
      status: 'PENDING',
    });
    expect(createRes.body.data.remindAt).toBe('2026-12-30T13:00:00.000Z');

    const listRes = makeRes();
    await getAgencyTasks({ user: { companyId: 'co-1' }, query: { activityType: 'VISIT' } }, listRes);
    expect(listRes.body.data).toHaveLength(1);

    const patchRes = makeRes();
    await updateAgencyTask({
      user: { companyId: 'co-1' },
      params: { taskId },
      body: { status: 'COMPLETED' },
    }, patchRes);
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.body.data.status).toBe('COMPLETED');
    expect(patchRes.body.data.completedAt).toBeTruthy();
  });

  test('closes and reopens HR attendance month and blocks manual edits while closed', async () => {
    attendanceService.prisma = mockPrisma;
    jest.spyOn(attendanceService, 'getMonthlyReport').mockResolvedValue({
      employees: [
        { id: 'u-1', presentDays: 20, lateDays: 2, absentDays: 1, totalWorkHours: 160, totalOvertimeHours: 5 },
      ],
    });

    const closed = await attendanceService.closeAttendanceMonth('co-1', {
      year: 2026,
      month: 12,
      actorId: 'u-1',
      actorName: 'أحمد سيد',
      notes: 'اعتماد ديسمبر',
      autoCalculatePayroll: false,
    });
    expect(closed.status).toBe('CLOSED');
    expect(closed.periodKey).toBe('2026-12');
    expect(closed.summary.totalEmployees).toBe(1);

    await expect(
      attendanceService.assertMonthNotClosed('co-1', '2026-12-15')
    ).rejects.toMatchObject({ code: 'ATTENDANCE_MONTH_CLOSED', statusCode: 400 });

    await expect(
      attendanceService.updateAttendance('co-1', 'att-1', { status: 'ABSENT' })
    ).rejects.toMatchObject({ code: 'ATTENDANCE_MONTH_CLOSED' });

    const reopened = await attendanceService.reopenAttendanceMonth('co-1', {
      year: 2026,
      month: 12,
      actorId: 'u-1',
      reason: 'تعديل بصمة',
    });
    expect(reopened.status).toBe('OPEN');
    await expect(attendanceService.assertMonthNotClosed('co-1', '2026-12-15')).resolves.toBeUndefined();
  });
});
