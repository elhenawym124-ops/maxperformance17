/**
 * Controller-level tests for the demo-day WhatsApp operations that power the
 * demo-day page: manual reminder broadcast (one message per guardian + dedupe)
 * and the per-event delivery status endpoint.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    $queryRawUnsafe: jest.fn(),
    whatsAppNotificationLog: { findFirst: jest.fn(), findMany: jest.fn() },
    whatsAppNotificationTemplate: { findMany: jest.fn() },
    customerNotificationSchedule: { findMany: jest.fn() },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/educationNotificationService', () => {
  const actual = jest.requireActual('../../services/educationNotificationService');
  return {
    ...actual,
    notifyDemoDayRegistered: jest.fn(async () => ({ success: true, status: 'SENT' })),
    notifyDemoDayReminder: jest.fn(async () => ({ success: true })),
    notifyDemoDayFeedback: jest.fn(async () => ({ success: true })),
    notifyDemoDayNoShow: jest.fn(async () => ({ success: true })),
    notifyDemoDayUpdated: jest.fn(async () => ({ success: true })),
    __esModule: true,
  };
});

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn().mockResolvedValue(true),
  __esModule: true,
}));

jest.mock('../../services/educationDemoDayService', () => {
  const actual = jest.requireActual('../../services/educationDemoDayService');
  return { ...actual, ensureTablesExist: jest.fn(async () => {}), __esModule: true };
});

const sharedDatabase = require('../../services/sharedDatabase');
const notificationService = require('../../services/educationNotificationService');
const controller = require('../../controller/educationDemoDayController');

const prisma = sharedDatabase.getSharedPrismaClient();

const COMPANY_ID = 'company_codetreps';
const DEMO_ID = 'demo_1';
const futureEvent = {
  id: DEMO_ID,
  companyId: COMPANY_ID,
  title: 'ديمو داي السبت',
  scheduledAt: new Date(Date.now() + 26 * 60 * 60 * 1000),
  durationMinutes: 60,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'فرع جليم',
  capacity: 100,
  status: 'SCHEDULED',
  branchId: null,
  classroomId: null,
};
const attendees = [
  { id: 'att_1', phone: '01000000001', guardianName: 'Ahmed', studentName: 'لينا', attendanceStatus: 'REGISTERED' },
  { id: 'att_2', phone: '01000000001', guardianName: 'Ahmed', studentName: 'تيا', attendanceStatus: 'REGISTERED' },
  { id: 'att_3', phone: '01000000002', guardianName: 'Sara', studentName: 'عمر', attendanceStatus: 'CONFIRMED' },
];

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
};

const mockReq = (body = {}) => ({
  params: { id: DEMO_ID },
  body,
  query: {},
  headers: {},
  user: { role: 'COMPANY_ADMIN', companyId: COMPANY_ID },
});

describe('broadcastReminder — one message per guardian + no duplicates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) return [{ ...futureEvent }];
      if (sql.includes('FROM "education_demo_attendees"')) return attendees;
      return [];
    });
    // Guardian #2 already received a 24h reminder → must be skipped
    prisma.whatsAppNotificationLog.findFirst.mockImplementation(async ({ where }) =>
      Array.isArray(where?.recipientPhone?.in) && where.recipientPhone.in.includes('201000000002')
        ? { id: 'log_existing' }
        : null
    );
  });

  test('groups siblings into one message, skips recently reminded guardians, returns counts', async () => {
    const res = mockRes();
    await controller.broadcastReminder(mockReq({ type: '24h' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toMatchObject({ sent: 1, skipped: 1, failed: 0, totalGuardians: 2, total: 3 });
    expect(res.body.type).toBe('24h');

    expect(notificationService.notifyDemoDayReminder).toHaveBeenCalledTimes(1);
    expect(notificationService.notifyDemoDayReminder).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY_ID,
        type: '24h',
        attendee: expect.objectContaining({ phone: '01000000001', studentName: 'لينا و تيا' }),
      })
    );
  });

  test('passes the 2h reminder event type when requested', async () => {
    const res = mockRes();
    await controller.broadcastReminder(mockReq({ type: '2h' }), res);

    expect(res.body.type).toBe('2h');
    expect(prisma.whatsAppNotificationLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ rawEventType: 'education_demo_day_reminder_2h' }) })
    );
  });

  test('refuses to broadcast reminders for an event that already ended', async () => {
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) {
        return [{ ...futureEvent, scheduledAt: new Date(Date.now() - 5 * 60 * 60 * 1000) }];
      }
      return [];
    });
    const res = mockRes();
    await controller.broadcastReminder(mockReq({ type: '24h' }), res);

    expect(res.statusCode).toBe(400);
    expect(notificationService.notifyDemoDayReminder).not.toHaveBeenCalled();
  });
});

describe('sendDemoDayTestMessage — real test send from the page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) return [{ ...futureEvent }];
      if (sql.includes('FROM "branches"')) return [{ id: 'branch_1', name: 'فرع جليم', classrooms: null }];
      return [];
    });
  });

  test('sends the registration template with the real event data', async () => {
    const res = mockRes();
    await controller.sendDemoDayTestMessage(mockReq({ phone: '01041510027', type: 'registered' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ sent: true, eventType: 'education_demo_day_registered', phone: '01041510027' });
    expect(notificationService.notifyDemoDayRegistered).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY_ID,
        demoDay: expect.objectContaining({ id: DEMO_ID }),
        attendee: expect.objectContaining({ phone: '01041510027' }),
        bypassQuietHours: true,
      })
    );
  });

  test('supports the 2h reminder type', async () => {
    const res = mockRes();
    await controller.sendDemoDayTestMessage(mockReq({ phone: '01041510027', type: '2h' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.eventType).toBe('education_demo_day_reminder_2h');
    expect(notificationService.notifyDemoDayReminder).toHaveBeenCalledWith(
      expect.objectContaining({ type: '2h' })
    );
  });

  test('rejects an invalid phone number without sending', async () => {
    const res = mockRes();
    await controller.sendDemoDayTestMessage(mockReq({ phone: '123' }), res);

    expect(res.statusCode).toBe(400);
    expect(notificationService.notifyDemoDayRegistered).not.toHaveBeenCalled();
  });

  test('surfaces Meta failure instead of claiming success', async () => {
    notificationService.notifyDemoDayRegistered.mockResolvedValueOnce({
      success: false,
      reason: 'meta_template_not_approved',
      message: 'القالب غير معتمد',
    });
    const res = mockRes();
    await controller.sendDemoDayTestMessage(mockReq({ phone: '01041510027', type: 'registered' }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('القالب غير معتمد');
  });
});

describe('getDemoDayWhatsappStatus — delivery summary for the page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) return [{ ...futureEvent }];
      if (sql.includes('FROM "education_demo_attendees"')) return attendees;
      return [];
    });
    prisma.whatsAppNotificationLog.findMany.mockResolvedValue([
      {
        id: 'log_1', recipientPhone: '201000000001', rawEventType: 'education_demo_day_registered',
        status: 'READ', createdAt: new Date(), sentAt: new Date(), deliveredAt: new Date(),
        readAt: new Date(), failureReason: null,
      },
      {
        id: 'log_2', recipientPhone: '201000000002', rawEventType: 'education_demo_day_reminder_24h',
        status: 'FAILED', createdAt: new Date(), sentAt: new Date(), deliveredAt: null,
        readAt: null, failureReason: 'meta error',
      },
    ]);
    prisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      {
        id: 'tpl_1', eventType: 'education_demo_day_registered', channel: 'META_CLOUD',
        name: 'تأكيد', metaTemplateName: 'education_demo_day_registered_v2', metaTemplateStatus: 'APPROVED',
        hasButtons: true,
      },
      {
        id: 'tpl_2', eventType: 'education_demo_day_updated', channel: 'META_CLOUD',
        name: 'تغيير', metaTemplateName: 'education_demo_day_updated_v2', metaTemplateStatus: 'PENDING',
        hasButtons: true,
      },
    ]);
    prisma.customerNotificationSchedule.findMany.mockResolvedValue([
      { eventType: 'education_demo_day_reminder_2h', enabled: false, delayValue: 2, delayUnit: 'HOURS', activeChannel: 'AUTO' },
    ]);
  });

  test('aggregates per-event delivery statuses and maps student names to phones', async () => {
    const res = mockRes();
    await controller.getDemoDayWhatsappStatus(mockReq(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.attendeesCount).toBe(3);
    expect(res.body.data.guardiansCount).toBe(2);
    expect(res.body.data.summary.education_demo_day_registered).toMatchObject({ total: 1, sent: 1, read: 1, failed: 0 });
    expect(res.body.data.summary.education_demo_day_reminder_24h).toMatchObject({ total: 1, sent: 0, failed: 1 });

    expect(res.body.data.recent).toHaveLength(2);
    expect(res.body.data.recent[0]).toMatchObject({ studentName: expect.stringContaining('لينا') });
    expect(res.body.data.templates).toHaveLength(2);
    expect(res.body.data.schedule[0]).toMatchObject({ eventType: 'education_demo_day_reminder_2h', enabled: false });
  });

  test('returns 404 when the event does not belong to the company', async () => {
    prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
      if (sql.includes('FROM "education_demo_days"')) return [];
      return [];
    });
    const res = mockRes();
    await controller.getDemoDayWhatsappStatus(mockReq(), res);
    expect(res.statusCode).toBe(404);
  });
});
