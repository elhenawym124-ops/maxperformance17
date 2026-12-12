/**
 * لينك اللوكيشن للديمو داي — إرسال يدوي للحضور المؤكدين فقط.
 * يغطي: استهداف CONFIRMED فقط، دمج الأشقاء في رسالة واحدة،
 * رفض الفعالية المنتهية، ورفض الإرسال لما مفيش مؤكدين.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    $queryRawUnsafe: jest.fn(),
    whatsAppNotificationLog: { findFirst: jest.fn(), findMany: jest.fn() },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/educationNotificationService', () => {
  const actual = jest.requireActual('../../services/educationNotificationService');
  return {
    ...actual,
    notifyDemoDayLocation: jest.fn(async () => ({ success: true, status: 'SENT' })),
    __esModule: true,
  };
});

const sharedDatabase = require('../../services/sharedDatabase');
const notificationService = require('../../services/educationNotificationService');
const controller = require('../../controller/educationDemoDayLocationController');

const prisma = sharedDatabase.getSharedPrismaClient();

const COMPANY_ID = 'company_codetreps';
const DEMO_ID = 'demo_1';
const futureEvent = {
  id: DEMO_ID,
  companyId: COMPANY_ID,
  title: 'ديمو داي الأحد',
  scheduledAt: new Date(Date.now() + 26 * 60 * 60 * 1000),
  durationMinutes: 60,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'قاعة 1',
  branchId: 'branch_1',
  branchName: 'فرع جليم',
  branchAddress: '68 شارع فؤاد',
  branchCity: 'الإسكندرية',
};

const confirmedAttendees = [
  { id: 'att_1', phone: '01000000001', guardianName: 'Ahmed', studentName: 'لينا', attendanceStatus: 'CONFIRMED' },
  { id: 'att_2', phone: '01000000001', guardianName: 'Ahmed', studentName: 'تيا', attendanceStatus: 'CONFIRMED' },
  { id: 'att_3', phone: '01000000002', guardianName: 'Sara', studentName: 'عمر', attendanceStatus: 'CONFIRMED' },
];

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
};

const mockReq = () => ({
  params: { id: DEMO_ID },
  body: {},
  query: {},
  headers: {},
  user: { role: 'COMPANY_ADMIN', companyId: COMPANY_ID },
});

const mockDb = (eventRow, attendeeRows) => {
  prisma.$queryRawUnsafe.mockImplementation(async (sql) => {
    if (sql.includes('FROM "education_demo_days"')) return eventRow ? [{ ...eventRow }] : [];
    if (sql.includes('FROM "education_demo_attendees"')) return attendeeRows;
    return [];
  });
};

describe('broadcastLocationLink — لينك اللوكيشن للمؤكدين', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('sends one message per guardian and merges sibling names', async () => {
    mockDb(futureEvent, confirmedAttendees);
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ sent: 2, failed: 0, total: 3, totalGuardians: 2 });
    expect(notificationService.notifyDemoDayLocation).toHaveBeenCalledTimes(2);
    expect(notificationService.notifyDemoDayLocation).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY_ID,
        attendee: expect.objectContaining({ phone: '01000000001', studentName: 'لينا و تيا' }),
      })
    );
  });

  test('no confirmed attendees → 400 and nothing sent', async () => {
    mockDb(futureEvent, []);
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(notificationService.notifyDemoDayLocation).not.toHaveBeenCalled();
  });

  test('ended event → 400 and nothing sent', async () => {
    mockDb(
      { ...futureEvent, scheduledAt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
      confirmedAttendees
    );
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(400);
    expect(notificationService.notifyDemoDayLocation).not.toHaveBeenCalled();
  });

  test('unknown event → 404', async () => {
    mockDb(null, []);
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(404);
  });

  test('a failed send is reported without aborting the rest', async () => {
    mockDb(futureEvent, confirmedAttendees);
    notificationService.notifyDemoDayLocation
      .mockResolvedValueOnce({ success: false, error: 'no_session' })
      .mockResolvedValueOnce({ success: true });
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ sent: 1, failed: 1 });
  });

  test('every send failing → 502 with a clear message', async () => {
    mockDb(futureEvent, confirmedAttendees);
    notificationService.notifyDemoDayLocation.mockResolvedValue({ success: false, error: 'no_session' });
    const res = mockRes();

    await controller.broadcastLocationLink(mockReq(), res);

    expect(res.statusCode).toBe(502);
    expect(res.body.success).toBe(false);
    expect(res.body).toMatchObject({ sent: 0, failed: 2 });
  });
});

describe('buildDemoDayJoinLink', () => {
  test('points at the public join redirect for the demo day', () => {
    const link = notificationService.buildDemoDayJoinLink('demo_abc');
    expect(link).toMatch(/\/api\/v1\/education\/demo-day\/public\/join\/demo_abc$/);
  });

  test('returns empty string without an id', () => {
    expect(notificationService.buildDemoDayJoinLink('')).toBe('');
  });
});
