/**
 * Tests for the demo-day change message:
 * - describeDemoDayChanges: الموعد / المكان / الرابط / الإلغاء
 * - notifyDemoDayUpdated: النص اللي بيتولّد فعلًا
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    customerNotificationSchedule: { findUnique: jest.fn().mockResolvedValue(null) },
    whatsAppNotificationTemplate: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({
  sendNotification: jest.fn(async () => ({ success: true, messageId: 'wa_msg_change' })),
  __esModule: true,
}));

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn().mockResolvedValue(true),
  __esModule: true,
}));

const { sendNotification } = require('../../services/whatsapp/WhatsAppNotificationService');
const {
  describeDemoDayChanges,
  notifyDemoDayUpdated,
} = require('../../services/educationNotificationService');

const baseEvent = {
  id: 'demo_1',
  companyId: 'company_codetreps',
  title: 'ديمو داي — ورشة بناء أول لعبة',
  status: 'SCHEDULED',
  scheduledAt: new Date('2026-12-15T13:00:00.000Z'),
  durationMinutes: 45,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'قاعة A1',
  branchName: 'فرع سموحة',
  classroomName: 'قاعة A1',
  branchId: 'branch_1',
  classroomId: 'room_1',
};

const attendee = {
  id: 'att_1',
  phone: '01000000001',
  guardianName: 'أ. محمد',
  studentName: 'يوسف محمد',
  age: 10,
};

const lastContent = () => String(sendNotification.mock.calls.at(-1)[0].contentOverride || '');

describe('describeDemoDayChanges', () => {
  test('detects a date/time change only', () => {
    const next = { ...baseEvent, scheduledAt: new Date('2026-12-16T15:30:00.000Z') };
    const changes = describeDemoDayChanges(baseEvent, next);

    expect(changes.changed).toBe(true);
    expect(changes.timeChanged).toBe(true);
    expect(changes.locationChanged).toBe(false);
    expect(changes.lines).toHaveLength(1);
    expect(changes.lines[0]).toContain('📅 الموعد الجديد');
  });

  test('detects a venue change (branch/room)', () => {
    const next = { ...baseEvent, room: 'قاعة B2', classroomName: 'قاعة B2' };
    const changes = describeDemoDayChanges(baseEvent, next);

    expect(changes.changed).toBe(true);
    expect(changes.locationChanged).toBe(true);
    expect(changes.lines).toHaveLength(1);
    expect(changes.lines[0]).toContain('📍 المكان الجديد');
    expect(changes.lines[0]).toContain('فرع سموحة');
    expect(changes.lines[0]).toContain('قاعة B2');
  });

  test('detects an online meeting-link change', () => {
    const previous = { ...baseEvent, locationType: 'ONLINE', meetingLink: 'https://meet.google.com/old' };
    const next = { ...baseEvent, locationType: 'ONLINE', meetingLink: 'https://meet.google.com/new' };
    const changes = describeDemoDayChanges(previous, next);

    expect(changes.locationChanged).toBe(true);
    expect(changes.lines[0]).toContain('🔗 رابط الحضور الجديد');
    expect(changes.lines[0]).toContain('https://meet.google.com/new');
  });

  test('a cancelled event reports the cancellation only', () => {
    const next = { ...baseEvent, status: 'CANCELLED', scheduledAt: new Date('2026-12-18T10:00:00.000Z') };
    const changes = describeDemoDayChanges(baseEvent, next);

    expect(changes.changed).toBe(true);
    expect(changes.cancelled).toBe(true);
    expect(changes.lines).toHaveLength(1);
    expect(changes.lines[0]).toContain('⛔');
    expect(changes.lines.join(' ')).not.toContain('📅');
  });

  test('no relevant change when only capacity or title differ', () => {
    const next = { ...baseEvent, capacity: 40, title: 'اسم جديد' };
    const changes = describeDemoDayChanges(baseEvent, next);

    expect(changes.changed).toBe(false);
    expect(changes.lines).toHaveLength(0);
  });
});

describe('notifyDemoDayUpdated', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('sends the change summary with the new time and old-free text', async () => {
    const next = { ...baseEvent, scheduledAt: new Date('2026-12-16T15:30:00.000Z') };

    await notifyDemoDayUpdated({
      companyId: 'company_codetreps',
      demoDay: next,
      attendee,
      previous: baseEvent,
    });

    const content = lastContent();
    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'education_demo_day_updated', recipientPhone: attendee.phone })
    );
    expect(content).toContain('يوسف محمد');
    expect(content).toContain('📅 الموعد الجديد');
    expect(content).not.toContain('{');
    expect(content).not.toContain('📍 المكان الجديد');
  });

  test('sends a cancellation notice for a cancelled event', async () => {
    const next = { ...baseEvent, status: 'CANCELLED' };

    await notifyDemoDayUpdated({
      companyId: 'company_codetreps',
      demoDay: next,
      attendee,
      previous: baseEvent,
    });

    const content = lastContent();
    expect(content).toContain('اتلغت');
    expect(content).not.toContain('📅');
  });

  test('does nothing when nothing relevant changed', async () => {
    const result = await notifyDemoDayUpdated({
      companyId: 'company_codetreps',
      demoDay: { ...baseEvent, capacity: 50 },
      attendee,
      previous: baseEvent,
    });

    expect(result).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
