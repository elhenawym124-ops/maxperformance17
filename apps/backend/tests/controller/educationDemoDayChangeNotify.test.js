/**
 * Controller-level tests: تعديل فعالية الديمو داي لازم يبعت رسالة تغيير للمسجلين
 * (موعد / مكان / رابط / إلغاء) ويرجّع عدد اللي اتبعتلهم في response.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    $queryRawUnsafe: jest.fn(),
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/educationNotificationService', () => {
  const actual = jest.requireActual('../../services/educationNotificationService');
  return { ...actual, notifyDemoDayUpdated: jest.fn(async () => ({ success: true })) };
});

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn().mockResolvedValue(true),
  __esModule: true,
}));

const sharedDatabase = require('../../services/sharedDatabase');
const notificationService = require('../../services/educationNotificationService');
const controller = require('../../controller/educationDemoDayController');

const prisma = sharedDatabase.getSharedPrismaClient();

const COMPANY_ID = 'company_codetreps';
// Relative dates: a finished event sends no change message, so a fixed date expires.
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
const currentEvent = {
  id: 'demo_1',
  companyId: COMPANY_ID,
  title: 'ديمو داي — ورشة بناء أول لعبة',
  description: null,
  subjectId: null,
  teacherId: null,
  scheduledAt: inDays(3),
  durationMinutes: 45,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'A1',
  capacity: 20,
  status: 'SCHEDULED',
  notes: null,
  branchId: 'branch_1',
  classroomId: 'room_1',
  googleMapsUrl: 'https://maps.app.goo.gl/x',
};
const branchRows = [{ id: 'branch_1', name: 'فرع سموحة', classrooms: '[{"id":"room_1","name":"قاعة A1"}]' }];
const attendeeRows = [
  { id: 'att_1', phone: '01000000001', guardianName: 'ولي 1', studentName: 'طالب 1', age: 9 },
  { id: 'att_2', phone: '01000000002', guardianName: 'ولي 2', studentName: 'طالب 2', age: 11 },
];

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
};

const mockReq = (body) => ({
  params: { id: 'demo_1' },
  body,
  headers: {},
  user: { role: 'COMPANY_ADMIN', companyId: COMPANY_ID },
});

describe('educationDemoDayController.updateDemoDay — change notification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('googleMapsUrl') && sql.includes('FROM "branches"')) return [];
      if (sql.includes('SELECT * FROM "education_demo_days"')) return [{ ...currentEvent }];
      if (sql.includes('FROM "branches"')) return branchRows;
      if (sql.includes('FROM "education_demo_attendees"')) return attendeeRows;
      return [];
    });
  });

  test('notifies every registered/confirmed attendee when the time changes', async () => {
    const res = mockRes();
    await controller.updateDemoDay(mockReq({ scheduledAt: inDays(4).toISOString() }), res);

    expect(res.body.success).toBe(true);
    expect(res.body.data.changeNotification).toEqual({
      changed: true,
      cancelled: false,
      timeChanged: true,
      locationChanged: false,
      total: 2,
      sent: 2,
    });
    expect(notificationService.notifyDemoDayUpdated).toHaveBeenCalledTimes(2);
    expect(notificationService.notifyDemoDayUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY_ID,
        demoDay: expect.objectContaining({ branchName: 'فرع سموحة', classroomName: 'قاعة A1' }),
        attendee: expect.objectContaining({ phone: '01000000001' }),
        changes: expect.objectContaining({ timeChanged: true }),
      })
    );
  });

  test('does not query or message attendees when only capacity changes', async () => {
    const res = mockRes();
    await controller.updateDemoDay(mockReq({ capacity: 30 }), res);

    expect(res.body.success).toBe(true);
    expect(res.body.data.changeNotification.changed).toBe(false);
    expect(notificationService.notifyDemoDayUpdated).not.toHaveBeenCalled();
    expect(
      prisma.$queryRawUnsafe.mock.calls.some(([sql]) => String(sql).includes('FROM "education_demo_attendees"'))
    ).toBe(false);
  });

  test('sends a cancellation notice when the event status becomes CANCELLED', async () => {
    const res = mockRes();
    await controller.updateDemoDay(mockReq({ status: 'CANCELLED' }), res);

    expect(res.body.data.changeNotification.cancelled).toBe(true);
    expect(res.body.data.changeNotification.sent).toBe(2);
    expect(notificationService.notifyDemoDayUpdated).toHaveBeenCalledTimes(2);
  });

  test('skips messaging for an event that already ended', async () => {
    const res = mockRes();
    await controller.updateDemoDay(mockReq({ scheduledAt: '2026-01-01T10:00:00.000Z' }), res);

    expect(res.body.data.changeNotification.changed).toBe(true);
    expect(res.body.data.changeNotification.sent).toBe(0);
    expect(notificationService.notifyDemoDayUpdated).not.toHaveBeenCalled();
  });
});
