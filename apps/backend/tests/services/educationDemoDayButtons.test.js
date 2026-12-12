/**
 * 🎓 أزرار قوالب الديمو داي — تأكيد الحضور / طلب موعد بديل.
 * يثبت إن:
 *  - الضغط على "confirm" من قالب ديمو داي بيأكد الحاضرين وبيبعت رد، من غير أي لمس لمسارات الأوردر.
 *  - أي زر من قالب غير تعليمي بيسيب المسار القديم زي ما هو (handled:false).
 *  - fallback بالرقم بعد فشل مسار الأوردر بيشتغل للديمو داي.
 */

const mockPrisma = {
  whatsAppNotificationLog: { findFirst: jest.fn() },
  educationDemoAttendee: { findMany: jest.fn(), groupBy: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
  educationDemoDay: { findMany: jest.fn(), findFirst: jest.fn() },
  notification: { create: jest.fn() },
  whatsAppMessage: { findFirst: jest.fn() },
  order: { findFirst: jest.fn() },
  guestCart: { findMany: jest.fn() },
  orderStatusConfig: { findFirst: jest.fn() },
  orderStatusHistory: { create: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn((fn) => fn()),
}));

const mockSendText = jest.fn().mockResolvedValue({ success: true });
jest.mock('../../services/whatsapp/WhatsAppMessageHandler', () => ({ sendText: mockSendText }));
jest.mock('../../services/educationAuditService', () => ({ logEducationEvent: jest.fn().mockResolvedValue(null) }));
jest.mock('../../services/taskNotificationService', () => ({ handleExecutionResponse: jest.fn() }));

const demoDayButtonService = require('../../services/educationDemoDayButtonService');

const DAY = {
  id: 'demo_1',
  title: 'ديمو داي السبت',
  scheduledAt: '2026-12-12T17:00:00.000Z',
  durationMinutes: 45,
  locationType: 'OFFLINE',
  meetingLink: null,
  room: 'قاعة 1',
  status: 'SCHEDULED',
};

const ATTENDEE = {
  id: 'att_1',
  demoDayId: 'demo_1',
  studentName: 'عمر كريم',
  guardianName: 'Weaam Elgzairly',
  phone: '01004433046',
  attendanceStatus: 'REGISTERED',
  notes: null,
};

const REMOTE_JID = '201004433046@s.whatsapp.net';

describe('educationDemoDayButtonService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({
      rawEventType: 'education_demo_day_registered',
      eventType: 'ANNOUNCEMENT',
      recipientPhone: '201004433046',
    });
    mockPrisma.educationDemoAttendee.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      // استعلام «الموجودين بالفعل في الفعالية الهدف» — افتراضيًا مفيش تكرار.
      if (where.demoDayId) return [];
      return [{ ...ATTENDEE }];
    });
    mockPrisma.educationDemoAttendee.groupBy.mockResolvedValue([]);
    mockPrisma.notification.create.mockResolvedValue({ id: 'notif_1' });
    mockPrisma.educationDemoAttendee.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.educationDemoAttendee.update.mockResolvedValue({});
    mockPrisma.educationDemoDay.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.id && Array.isArray(where.id.in)) return [DAY];
      if (where.id && where.id.not) return [{ id: 'demo_2', title: 'ديمو داي الأحد', scheduledAt: '2026-12-13T17:00:00.000Z', room: 'قاعة 2', locationType: 'OFFLINE' }];
      return [DAY];
    });
    mockPrisma.order.findFirst.mockResolvedValue(null);
    mockPrisma.whatsAppMessage.findFirst.mockResolvedValue(null);
    mockPrisma.guestCart.findMany.mockResolvedValue([]);
  });

  it('normalizes the demo-day button payloads and button text (emoji-safe)', () => {
    expect(demoDayButtonService.normalizePayload('confirm')).toBe('confirm');
    expect(demoDayButtonService.normalizePayload('reschedule')).toBe('reschedule');
    expect(demoDayButtonService.normalizePayload('تأكيد الحضور')).toBe('confirm');
    expect(demoDayButtonService.normalizePayload('✅ هحضر')).toBe('confirm');
    expect(demoDayButtonService.normalizePayload('🔁 محتاج موعد بديل')).toBe('reschedule');
    expect(demoDayButtonService.normalizePayload('❌ مش هحضر')).toBe('cancel');
    expect(demoDayButtonService.normalizePayload('⏰ هتأخر')).toBe('late');
    expect(demoDayButtonService.normalizePayload('🎓 عايز أحجز')).toBe('interested');
    expect(demoDayButtonService.normalizePayload('📞 كلمني')).toBe('contact');
    expect(demoDayButtonService.normalizePayload('تمام')).toBe('ack');
    expect(demoDayButtonService.normalizePayload('تأكيد الأوردر')).toBeNull();
    expect(demoDayButtonService.normalizePayload('تأكيد')).toBeNull();
    expect(demoDayButtonService.normalizePayload('تأجيل')).toBeNull();
  });

  it('does not hijack non-education buttons while a context match is required', async () => {
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({
      rawEventType: 'ORDER_SHIPPED',
      eventType: 'SHIPPED',
      recipientPhone: '201004433046',
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'confirm',
      text: 'تأكيد',
      contextMessageId: 'wamid.order.2',
      requireContextMatch: true,
    });

    expect(result.handled).toBe(false);
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
  });

  it('falls back to the sender phone when the order path already failed', async () => {
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue(null);

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'confirm',
      text: 'تأكيد الحضور',
      contextMessageId: null,
      requireEducationContext: false,
    });

    expect(result.handled).toBe(true);
    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalled();
  });

  it('builds phone candidates for Meta jids', () => {
    const phones = demoDayButtonService.buildPhoneCandidates(REMOTE_JID);
    expect(phones).toContain('201004433046');
    expect(phones).toContain('01004433046');
    expect(phones).toContain('+201004433046');
  });

  it('confirms the attendee and replies when the context template is a demo day', async () => {
    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'confirm',
      text: 'تأكيد الحضور',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('confirm');
    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: 'comp_1', id: { in: ['att_1'] } }),
        data: { attendanceStatus: 'CONFIRMED' },
      })
    );
    const replyText = mockSendText.mock.calls[0][2];
    expect(replyText).toContain('تم تأكيد الحضور');
    expect(replyText).toContain('عمر كريم');
    expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
  });

  it('ignores confirm buttons coming from a non-education template', async () => {
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({
      rawEventType: 'ORDER_SHIPPED',
      eventType: 'SHIPPED',
      recipientPhone: '201004433046',
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'confirm',
      text: 'تأكيد',
      contextMessageId: 'wamid.order.1',
    });

    expect(result.handled).toBe(false);
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    expect(mockSendText).not.toHaveBeenCalled();
  });

  it('records a reschedule request and offers the next demo days', async () => {
    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'reschedule',
      text: 'طلب موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('reschedule');
    expect(mockPrisma.educationDemoAttendee.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'att_1' } })
    );
    const savedNotes = mockPrisma.educationDemoAttendee.update.mock.calls[0][0].data.notes;
    expect(savedNotes).toContain('طلب إعادة جدولة من واتساب');
    const replyText = mockSendText.mock.calls[0][2];
    expect(replyText).toContain('موعد بديل');
  });

  it('cancels the attendee and frees the seat when the guardian apologizes', async () => {
    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'cancel',
      text: 'مش هحضر',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('cancel');
    expect(result.changed).toBe(1);
    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'comp_1',
          id: { in: ['att_1'] },
          attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
        }),
        data: expect.objectContaining({ attendanceStatus: 'CANCELLED' }),
      })
    );
    const replyText = mockSendText.mock.calls[0][2];
    expect(replyText).toContain('تم إلغاء حضور');
    expect(replyText).toContain('موعد بديل');
  });

  it('lets a recently cancelled guardian request a new slot from the apology reply', async () => {
    mockPrisma.educationDemoAttendee.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.demoDayId) return [];
      return [{ ...ATTENDEE, attendanceStatus: 'CANCELLED' }];
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'reschedule',
      text: 'موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('reschedule');
    const where = mockPrisma.educationDemoAttendee.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).toContain('CANCELLED');
    const replyText = mockSendText.mock.calls[0][2];
    expect(replyText).toContain('موعد بديل');
  });

  it('moves a cancelled attendee back to REGISTERED when a new slot is selected', async () => {
    mockPrisma.educationDemoAttendee.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.demoDayId) return [];
      return [{ ...ATTENDEE, attendanceStatus: 'CANCELLED' }];
    });
    mockPrisma.educationDemoDay.findFirst.mockResolvedValue({
      id: 'demo_2',
      title: 'ديمو داي الأحد',
      scheduledAt: '2099-12-13T17:00:00.000Z',
      durationMinutes: 45,
      locationType: 'OFFLINE',
      meetingLink: null,
      room: 'قاعة 2',
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'slot_demo_2',
      text: 'موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('slot');
    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: 'comp_1', id: { in: ['att_1'] } }),
        data: { demoDayId: 'demo_2', attendanceStatus: 'REGISTERED' },
      })
    );
  });

  it('re-offers fresh slots instead of staying silent when the selected slot is full', async () => {
    mockPrisma.educationDemoDay.findFirst.mockResolvedValue({
      id: 'demo_2',
      title: 'ديمو داي الأحد',
      scheduledAt: '2099-12-13T17:00:00.000Z',
      durationMinutes: 45,
      locationType: 'OFFLINE',
      meetingLink: null,
      room: 'قاعة 2',
      capacity: 10,
    });
    mockPrisma.educationDemoDay.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.id && Array.isArray(where.id.in)) return [DAY];
      return [
        { id: 'demo_2', title: 'ديمو داي الأحد', scheduledAt: '2099-12-13T17:00:00.000Z', room: 'قاعة 2', capacity: 10 },
        { id: 'demo_3', title: 'ديمو داي الاثنين', scheduledAt: '2099-12-14T17:00:00.000Z', room: 'قاعة 3', capacity: 10 },
      ];
    });
    mockPrisma.educationDemoAttendee.groupBy.mockResolvedValue([
      { demoDayId: 'demo_2', _count: { _all: 10 } },
    ]);

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'slot_demo_2',
      text: 'موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('slot_full');
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    const replyText = mockSendText.mock.calls[0][2];
    expect(replyText).toContain('اكتمل');
    // الموعد المكتمل ميتعرضش تاني — بنعرض اللي بعده بس.
    expect(replyText).toContain('١٤ ديسمبر');
    expect(replyText).not.toContain('١٣ ديسمبر');
  });

  it('re-offers fresh slots when the selected slot is stale', async () => {
    mockPrisma.educationDemoDay.findFirst.mockResolvedValue(null);
    mockPrisma.educationDemoDay.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.id && Array.isArray(where.id.in)) return [DAY];
      return [];
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'slot_missing',
      text: 'موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('slot_unavailable');
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    expect(mockSendText.mock.calls[0][2]).toContain('مش متاح');
  });

  it('does not duplicate a student already registered on the selected slot', async () => {
    mockPrisma.educationDemoAttendee.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.demoDayId) return [{ studentName: 'عمر كريم' }];
      return [{ ...ATTENDEE }];
    });
    mockPrisma.educationDemoDay.findFirst.mockResolvedValue({
      id: 'demo_2',
      title: 'ديمو داي الأحد',
      scheduledAt: '2099-12-13T17:00:00.000Z',
      durationMinutes: 45,
      locationType: 'OFFLINE',
      meetingLink: null,
      room: 'قاعة 2',
      capacity: 10,
    });

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'slot_demo_2',
      text: 'موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('slot');
    expect(result.changed).toBe(0);
    expect(mockPrisma.educationDemoAttendee.updateMany).not.toHaveBeenCalled();
    expect(mockSendText.mock.calls[0][2]).toContain('مسجل بالفعل');
  });

  it('alerts the staff when no upcoming demo day has open seats', async () => {
    mockPrisma.educationDemoDay.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      if (where.id && Array.isArray(where.id.in)) return [DAY];
      return [{ id: 'demo_2', title: 'ديمو داي الأحد', scheduledAt: '2026-12-13T17:00:00.000Z', room: 'قاعة 2', capacity: 10 }];
    });
    mockPrisma.educationDemoAttendee.groupBy.mockResolvedValue([
      { demoDayId: 'demo_2', _count: { _all: 10 } },
    ]);

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'reschedule',
      text: 'طلب موعد بديل',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(true);
    expect(result.action).toBe('reschedule');
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ companyId: 'comp_1', type: 'EDUCATION_DEMO_RESCHEDULE' }),
      })
    );
    expect(mockSendText.mock.calls[0][2]).toContain('هيتواصل معاك');
  });

  it('does nothing when the sender has no demo-day registration', async () => {
    mockPrisma.educationDemoAttendee.findMany.mockResolvedValue([]);

    const result = await demoDayButtonService.handleDemoDayButton({
      companyId: 'comp_1',
      sessionId: 'sess_1',
      remoteJid: REMOTE_JID,
      payload: 'confirm',
      text: 'تأكيد الحضور',
      contextMessageId: 'wamid.demo.1',
    });

    expect(result.handled).toBe(false);
    expect(mockSendText).not.toHaveBeenCalled();
  });
});

describe('WhatsAppInteractionService demo-day routing', () => {
  const WhatsAppInteractionService = require('../../services/whatsapp/WhatsAppInteractionService');

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({
      rawEventType: 'education_demo_day_registered',
      eventType: 'ANNOUNCEMENT',
      recipientPhone: '201004433046',
    });
    mockPrisma.educationDemoAttendee.findMany.mockImplementation(async (args = {}) => {
      const where = args.where || {};
      // استعلام «الموجودين بالفعل في الفعالية الهدف» — افتراضيًا مفيش تكرار.
      if (where.demoDayId) return [];
      return [{ ...ATTENDEE }];
    });
    mockPrisma.educationDemoAttendee.groupBy.mockResolvedValue([]);
    mockPrisma.notification.create.mockResolvedValue({ id: 'notif_1' });
    mockPrisma.educationDemoAttendee.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.educationDemoDay.findMany.mockResolvedValue([DAY]);
    mockPrisma.order.findFirst.mockResolvedValue(null);
    mockPrisma.whatsAppMessage.findFirst.mockResolvedValue(null);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('routes a demo-day confirm button without touching order logic', async () => {
    const result = await WhatsAppInteractionService.handleButtonResponse(
      'sess_1',
      'comp_1',
      REMOTE_JID,
      { type: 'button', payload: 'confirm', text: 'تأكيد الحضور', contextMessageId: 'wamid.demo.1' }
    );

    expect(result?.handled).toBe(true);
    expect(mockPrisma.order.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.educationDemoAttendee.updateMany).toHaveBeenCalled();
  });

  it('keeps the legacy order path for confirm buttons from order templates', async () => {
    mockPrisma.whatsAppNotificationLog.findFirst.mockResolvedValue({
      rawEventType: 'ORDER_SHIPPED',
      eventType: 'SHIPPED',
      recipientPhone: '201004433046',
    });
    mockPrisma.educationDemoAttendee.findMany.mockResolvedValue([]);

    const result = await WhatsAppInteractionService.handleButtonResponse(
      'sess_1',
      'comp_1',
      REMOTE_JID,
      { type: 'button', payload: 'confirm', text: 'تأكيد الأوردر', contextMessageId: 'wamid.order.1' }
    );

    expect(result).toBeNull();
    expect(mockPrisma.order.findFirst).toHaveBeenCalled();
  });
});
