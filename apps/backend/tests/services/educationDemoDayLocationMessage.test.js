/**
 * نص رسالة «لينك اللوكيشن» نفسه — لازم ياخد لينك الخرائط المحفوظ على الفعالية
 * أو على الفرع المربوط بيها، مش لينك redirect داخلي.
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

const baseDemoDay = {
  id: 'demo_1',
  title: 'ديمو داي الأحد',
  scheduledAt: new Date('2026-12-20T15:00:00.000Z'),
  durationMinutes: 90,
  locationType: 'OFFLINE',
  room: 'قاعة 1',
  branchName: 'فرع جليم',
  branchAddress: '68 شارع فؤاد',
  branchCity: 'الإسكندرية',
};

const attendee = { studentName: 'يوسف محمد', guardianName: 'أ. محمد', phone: '01012345678' };

const sentContent = () => sendNotification.mock.calls[0][0].contentOverride;

describe('buildDemoDayLocationLink', () => {
  test('offline: uses the branch maps link stored on the branch record', () => {
    expect(service.buildDemoDayLocationLink({
      ...baseDemoDay,
      branchGoogleMapsUrl: 'https://maps.app.goo.gl/branch-link',
    })).toBe('https://maps.app.goo.gl/branch-link');
  });

  test('offline: an explicit link on the demo day overrides the branch link', () => {
    expect(service.buildDemoDayLocationLink({
      ...baseDemoDay,
      googleMapsUrl: 'https://maps.app.goo.gl/demo-override',
      branchGoogleMapsUrl: 'https://maps.app.goo.gl/branch-link',
    })).toBe('https://maps.app.goo.gl/demo-override');
  });

  test('offline: falls back to a maps search built from the branch address', () => {
    const link = service.buildDemoDayLocationLink(baseDemoDay);
    expect(link).toContain('maps.google.com/?q=');
    expect(decodeURIComponent(link)).toContain('68 شارع فؤاد');
  });

  test('online: uses the meeting link', () => {
    expect(service.buildDemoDayLocationLink({
      ...baseDemoDay,
      locationType: 'ONLINE',
      meetingLink: 'https://meet.google.com/abc-defg-hij',
    })).toBe('https://meet.google.com/abc-defg-hij');
  });

  test('online without a meeting link: falls back to the public join redirect', () => {
    const link = service.buildDemoDayLocationLink({ ...baseDemoDay, locationType: 'ONLINE', meetingLink: null });
    expect(link).toMatch(/\/api\/v1\/education\/demo-day\/public\/join\/demo_1$/);
  });
});

describe('notifyDemoDayLocation', () => {
  beforeEach(() => jest.clearAllMocks());

  test('prints the branch maps link and the branch location into the actual message', async () => {
    const result = await service.notifyDemoDayLocation({
      companyId: 'company_1',
      demoDay: { ...baseDemoDay, branchGoogleMapsUrl: 'https://maps.app.goo.gl/branch-link' },
      attendee,
    });

    expect(result).toMatchObject({ success: true });
    const payload = sendNotification.mock.calls[0][0];
    expect(payload.eventType).toBe('education_demo_day_location');
    expect(payload.contentOverride).toContain('https://maps.app.goo.gl/branch-link');
    expect(payload.contentOverride).toContain('فرع جليم — قاعة 1');
    expect(payload.contentOverride).toContain('يوسف محمد');
    expect(payload.contentOverride).not.toContain('/public/join/');
  });

  test('does nothing without a phone', async () => {
    const result = await service.notifyDemoDayLocation({ companyId: 'company_1', demoDay: baseDemoDay, attendee: { studentName: 'x' } });
    expect(result).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
