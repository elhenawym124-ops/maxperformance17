/**
 * نص رسالة «لينك اللوكيشن» نفسه — الرابط والمكان لازم يطلعوا في الرسالة
 * الفعلية اللي بتتبعت (contentOverride) مش في القالب بس.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    customerNotificationSchedule: { findUnique: jest.fn().mockResolvedValue(null) },
    whatsAppNotificationTemplate: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({
  sendNotification: jest.fn(async () => ({ success: true, status: 'SENT' })),
  __esModule: true,
}));

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn(async () => true),
  __esModule: true,
}));

const { sendNotification } = require('../../services/whatsapp/WhatsAppNotificationService');
const service = require('../../services/educationNotificationService');

const demoDay = {
  id: 'demo_1',
  title: 'ديمو داي الأحد',
  scheduledAt: new Date('2026-12-20T15:00:00.000Z'),
  durationMinutes: 90,
  locationType: 'OFFLINE',
  room: 'قاعة 1',
  branchName: 'فرع جليم',
};

const attendee = { studentName: 'يوسف محمد', guardianName: 'أ. محمد', phone: '01012345678' };

describe('notifyDemoDayLocation', () => {
  beforeEach(() => jest.clearAllMocks());

  test('renders the map link and the branch location into the actual message', async () => {
    const result = await service.notifyDemoDayLocation({ companyId: 'company_1', demoDay, attendee });

    expect(result).toMatchObject({ success: true });
    const payload = sendNotification.mock.calls[0][0];
    expect(payload.eventType).toBe('education_demo_day_location');
    expect(payload.contentOverride).toContain('/api/v1/education/demo-day/public/join/demo_1');
    expect(payload.contentOverride).toContain('فرع جليم — قاعة 1');
    expect(payload.contentOverride).toContain('يوسف محمد');
  });

  test('does nothing without a phone', async () => {
    const result = await service.notifyDemoDayLocation({ companyId: 'company_1', demoDay, attendee: { studentName: 'x' } });
    expect(result).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
