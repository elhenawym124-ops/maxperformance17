/**
 * Tests for demo-day follow-up message rendering:
 * - الحاضر: استبيان/خصم — السطور اللي متغيّراتها مش متاحة (كود الخصم/رابط الاستبيان) لازم تتشال.
 * - الغايب: دعوة إعادة جدولة بالعنوان الصحيح للفعالية.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    customerNotificationSchedule: { findUnique: jest.fn().mockResolvedValue(null) },
    whatsAppNotificationTemplate: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({
  sendNotification: jest.fn(async () => ({ success: true, messageId: 'wa_msg_1' })),
  __esModule: true,
}));

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn().mockResolvedValue(true),
  __esModule: true,
}));

const { sendNotification } = require('../../services/whatsapp/WhatsAppNotificationService');
const educationNotificationService = require('../../services/educationNotificationService');

const demoDay = {
  id: 'demo_1',
  companyId: 'company_codetreps',
  title: 'ديمو داي — ورشة بناء أول لعبة',
  scheduledAt: new Date('2026-12-06T12:00:00.000Z'),
  durationMinutes: 45,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'A1',
};

const attendee = {
  id: 'att_1',
  phone: '01000000001',
  guardianName: 'أ. محمد',
  studentName: 'يوسف محمد',
  age: 10,
};

const lastContent = () => String(sendNotification.mock.calls.at(-1)[0].contentOverride || '');

describe('demo-day follow-up messages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('feedback drops discount/survey lines when no code or link is available', async () => {
    await educationNotificationService.notifyDemoDayFeedback({
      companyId: 'company_codetreps',
      demoDay,
      attendee,
    });

    const content = lastContent();
    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'education_demo_day_attended_feedback', recipientPhone: attendee.phone })
    );
    expect(content).toContain('يوسف محمد');
    expect(content).not.toMatch(/\{discountCode\}|\{surveyLink\}|discountCode|surveyLink/);
    expect(content).not.toContain('كود خصم');
    expect(content).not.toContain('رأيكم يهمنا');
  });

  test('feedback always offers a conversion action (discount + rating) without blank placeholders', async () => {
    await educationNotificationService.notifyDemoDayFeedback({
      companyId: 'company_codetreps',
      demoDay,
      attendee,
      discountCode: 'DEMO15',
      surveyLink: 'https://codetreps.maxp.online/survey/1',
    });

    const content = lastContent();
    // الكود واللينك متحوّلين لأزرار في القالب — النص لازم يفضل مكتمل بدون متغيرات فارغة
    expect(content).toContain('خصم خاص للحاضرين');
    expect(content).toContain('رأيك يهمنا');
    expect(content).not.toContain('{');
  });

  test('no-show message asks for a reschedule with the event title and time', async () => {
    await educationNotificationService.notifyDemoDayNoShow({
      companyId: 'company_codetreps',
      demoDay,
      attendee,
    });

    const content = lastContent();
    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'education_demo_day_no_show' })
    );
    expect(content).toContain('ديمو داي — ورشة بناء أول لعبة');
    expect(content).toContain('يوسف محمد');
    expect(content).not.toContain('{');
  });
});
