/**
 * Tests for educationNotificationCron.runDemoDayFollowUps
 * — متابعة الحاضرين (استبيان/خصم) والغائبين (إعادة جدولة) بعد انتهاء الديمو داي.
 */

jest.mock('../../services/sharedDatabase', () => {
  const mockPrisma = {
    educationDemoDay: { findMany: jest.fn() },
    educationDemoAttendee: { findMany: jest.fn(), updateMany: jest.fn() },
    customerNotificationSchedule: { findMany: jest.fn() },
    whatsAppNotificationLog: { findFirst: jest.fn() },
  };
  return { getSharedPrismaClient: () => mockPrisma, __esModule: true };
});

jest.mock('../../services/educationNotificationService', () => ({
  notifyDemoDayRegistered: jest.fn().mockResolvedValue({ success: true }),
  notifyDemoDayReminder: jest.fn().mockResolvedValue({ success: true }),
  notifyDemoDayFeedback: jest.fn().mockResolvedValue({ success: true }),
  notifyDemoDayNoShow: jest.fn().mockResolvedValue({ success: true }),
  __esModule: true,
}));

jest.mock('../../services/educationAuditService', () => ({
  logEducationEvent: jest.fn().mockResolvedValue(true),
  __esModule: true,
}));

const sharedDatabase = require('../../services/sharedDatabase');
const educationNotificationService = require('../../services/educationNotificationService');
const { runDemoDayFollowUps } = require('../../cron/educationNotificationCron');

const mockPrisma = sharedDatabase.getSharedPrismaClient();

const NOW = new Date('2026-12-08T18:00:00.000Z');
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 3600 * 1000);

const buildDemoDay = (overrides = {}) => ({
  id: 'demo_1',
  companyId: 'company_codetreps',
  title: 'ديمو داي — ورشة بناء أول لعبة',
  status: 'COMPLETED',
  scheduledAt: hoursAgo(6),
  durationMinutes: 45,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'A1',
  ...overrides,
});

const attendee = (id, attendanceStatus, phone) => ({
  id,
  phone,
  guardianName: `ولي ${id}`,
  studentName: `طالب ${id}`,
  age: 10,
  attendanceStatus,
});

describe('educationNotificationCron.runDemoDayFollowUps', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.educationDemoDay.findMany.mockResolvedValue([buildDemoDay()]);
    mockPrisma.customerNotificationSchedule.findMany.mockResolvedValue([]);
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue(null);
    mockPrisma.educationDemoAttendee.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.educationDemoAttendee.findMany.mockResolvedValue([
      attendee('att_attended', 'ATTENDED', '01000000001'),
      attendee('att_no_show', 'NO_SHOW', '01000000002'),
    ]);
  });

  test('sends feedback to present attendees and reschedule invite to no-shows after the event ends', async () => {
    const result = await runDemoDayFollowUps(NOW);

    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          demoDayId: 'demo_1',
          companyId: 'company_codetreps',
          attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
        }),
        data: expect.objectContaining({ attendanceStatus: 'NO_SHOW' }),
      })
    );

    expect(educationNotificationService.notifyDemoDayFeedback).toHaveBeenCalledTimes(1);
    expect(educationNotificationService.notifyDemoDayFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'company_codetreps', attendee: expect.objectContaining({ id: 'att_attended' }) })
    );

    expect(educationNotificationService.notifyDemoDayNoShow).toHaveBeenCalledTimes(1);
    expect(educationNotificationService.notifyDemoDayNoShow).toHaveBeenCalledWith(
      expect.objectContaining({ attendee: expect.objectContaining({ id: 'att_no_show' }) })
    );

    expect(result).toEqual({ feedbackSent: 1, noShowSent: 1, markedNoShow: 1 });
  });

  test('does nothing while the event is still running', async () => {
    mockPrisma.educationDemoDay.findMany.mockResolvedValue([
      buildDemoDay({ status: 'SCHEDULED', scheduledAt: hoursAgo(0.25), durationMinutes: 60 }),
    ]);

    const result = await runDemoDayFollowUps(NOW);

    expect(result).toEqual({ feedbackSent: 0, noShowSent: 0, markedNoShow: 0 });
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.educationDemoAttendee.findMany).not.toHaveBeenCalled();
    expect(educationNotificationService.notifyDemoDayFeedback).not.toHaveBeenCalled();
    expect(educationNotificationService.notifyDemoDayNoShow).not.toHaveBeenCalled();
  });

  test('respects the per-company schedule (disabled = no message)', async () => {
    mockPrisma.customerNotificationSchedule.findMany.mockResolvedValue([
      { eventType: 'education_demo_day_attended_feedback', enabled: false, delayValue: 2, delayUnit: 'HOURS' },
      { eventType: 'education_demo_day_no_show', enabled: false, delayValue: 3, delayUnit: 'HOURS' },
    ]);

    const result = await runDemoDayFollowUps(NOW);

    expect(result).toEqual({ feedbackSent: 0, noShowSent: 0, markedNoShow: 0 });
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.educationDemoAttendee.findMany).not.toHaveBeenCalled();
  });

  test('waits for the configured delay before sending feedback', async () => {
    mockPrisma.customerNotificationSchedule.findMany.mockResolvedValue([
      { eventType: 'education_demo_day_attended_feedback', enabled: true, delayValue: 12, delayUnit: 'HOURS' },
    ]);

    const result = await runDemoDayFollowUps(NOW);

    expect(result.feedbackSent).toBe(0);
    expect(educationNotificationService.notifyDemoDayFeedback).not.toHaveBeenCalled();
    expect(educationNotificationService.notifyDemoDayNoShow).toHaveBeenCalledTimes(1);
  });

  test('skips attendees already notified for this event', async () => {
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({ id: 'log_1' });

    const result = await runDemoDayFollowUps(NOW);

    expect(result).toEqual({ feedbackSent: 0, noShowSent: 0, markedNoShow: 1 });
    expect(educationNotificationService.notifyDemoDayFeedback).not.toHaveBeenCalled();
    expect(educationNotificationService.notifyDemoDayNoShow).not.toHaveBeenCalled();
  });
});
