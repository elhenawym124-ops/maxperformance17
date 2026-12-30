jest.mock('../../services/educationNotificationService', () => ({ sendEducationNotification: jest.fn(async () => ({ success: true })) }));
const mockBalances = { p1: { due: 150 } };
jest.mock('../../services/educationPartners/partnerLedger', () => ({
  loadPartnerSettings: jest.fn(),
  partnerBalances: jest.fn(async () => mockBalances),
}));
jest.mock('../../services/notificationService', () => ({}));

const { sendEducationNotification } = require('../../services/educationNotificationService');
const { loadPartnerSettings } = require('../../services/educationPartners/partnerLedger');
const messages = require('../../services/educationPartners/partnerMessages');
const rules = require('../../services/educationPartners/commissionRules');

const now = new Date('2027-01-10T09:00:00Z');
const partner = { id: 'p1', companyId: 'c1', name: 'كريم سامي', phone: '01012345678' };
let notices;
let news;

const prisma = {
  company: { findUnique: async () => ({ name: 'مركز النور', isActive: true }) },
  educationPartner: { findMany: async () => [partner], findFirst: async () => partner },
  educationPartnerLogin: { findFirst: async () => ({ id: 'l1' }) },
  educationPartnerAccess: { findFirst: async () => null },
  educationPartnerNotice: {
    create: async ({ data }) => {
      if (notices.some((n) => n.partnerId === data.partnerId && n.kind === data.kind && n.dedupeKey === data.dedupeKey)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      const row = { id: `n${notices.length}`, status: 'SENDING', ...data };
      notices.push(row);
      return row;
    },
    update: async ({ where, data }) => Object.assign(notices.find((n) => n.id === where.id), data),
    findFirst: async ({ where }) => [...notices].reverse().find((n) => (typeof where.status === 'string' ? n.status === where.status : n.status !== 'SENDING')) || null,
  },
  educationPartnerAttributionLog: { findMany: jest.fn(async () => news.logs) },
  educationPartnerStudent: { findMany: async () => news.links },
  educationPartnerCommission: { findMany: jest.fn(async () => news.commissions) },
  educationStudent: { findMany: async ({ where }) => where.id.in.map((id) => ({ firstName: `${id} الاسم الكامل` })) },
};

beforeEach(() => {
  delete process.env.MAXP_DEV_COPY;
  notices = [];
  news = { logs: [{ studentId: 'يوسف' }, { studentId: 'اتشال' }], links: [{ studentId: 'يوسف' }], commissions: [{ amount: 150 }] };
  sendEducationNotification.mockClear();
  sendEducationNotification.mockResolvedValue({ success: true });
  loadPartnerSettings.mockResolvedValue({ notifyPartners: true, notifySince: '2027-01-08T00:00:00.000Z' });
});

describe('daily message to partners', () => {
  test('one message with new students by first name and money that became due, from the center number only', async () => {
    expect(await messages.sendPartnerDigests(prisma, { now })).toEqual({ companies: 1, sent: 1 });
    const sent = sendEducationNotification.mock.calls[0][0];
    expect(sent).toMatchObject({ companyId: 'c1', recipientPhone: '01012345678', deliveryStrategy: 'company' });
    expect(sent.templates).toContain('طلاب جدد: 1 (يوسف)');
    expect(sent.templates).toContain('150 ج.م');
    expect(sent.templates).toContain('/education/partner/login');
    expect(sent.templates).not.toContain('الكامل');
  });

  test('a second pass the same day sends nothing', async () => {
    await messages.sendPartnerDigests(prisma, { now });
    expect((await messages.sendPartnerDigests(prisma, { now })).sent).toBe(0);
    expect(sendEducationNotification).toHaveBeenCalledTimes(1);
  });

  test('off, on the development copy, without a phone or without news: nothing goes out', async () => {
    loadPartnerSettings.mockResolvedValueOnce({ notifyPartners: false, notifySince: null });
    await messages.sendPartnerDigests(prisma, { now });
    news = { logs: [], links: [], commissions: [] };
    await messages.sendPartnerDigests(prisma, { now });
    process.env.MAXP_DEV_COPY = 'true';
    news.commissions = [{ amount: 5 }];
    await messages.sendPartnerDigests(prisma, { now });
    expect((await messages.notifyPayout(prisma, { companyId: 'c1', payout: { id: 'x', partnerId: 'p1', amount: 5 } })).reason).toBe('dev_copy');
    expect(sendEducationNotification).not.toHaveBeenCalled();
  });

  test('news starts where the last sent message ended; a failed one is told again and explained to staff', async () => {
    sendEducationNotification.mockResolvedValueOnce({ success: false, reason: 'meta_template_not_approved' });
    expect((await messages.sendPartnerDigests(prisma, { now })).sent).toBe(0);
    expect(await messages.latestProblem(prisma, 'c1')).toContain('قالب معتمد');
    const day = (n) => new Date(now.getTime() + n * 86400000);
    prisma.educationPartnerAttributionLog.findMany.mockClear();
    await messages.sendPartnerDigests(prisma, { now: day(1) });
    await messages.sendPartnerDigests(prisma, { now: day(2) });
    const since = prisma.educationPartnerAttributionLog.findMany.mock.calls.map(([q]) => q.where.createdAt.gt.toISOString());
    expect(since).toEqual(['2027-01-08T00:00:00.000Z', day(1).toISOString()]);
    expect(await messages.latestProblem(prisma, 'c1')).toBeNull();
  });
});

describe('payout and refusal', () => {
  test('told once each, with the amount and the reason', async () => {
    const payout = { id: 'pay1', partnerId: 'p1', amount: 1250.5, method: 'INSTAPAY' };
    await messages.notifyPayout(prisma, { companyId: 'c1', payout });
    await messages.notifyPayout(prisma, { companyId: 'c1', payout });
    await messages.notifyRejected(prisma, { companyId: 'c1', request: { id: 'r1', partnerId: 'p1', amount: 80, reason: 'الرقم غلط' } });
    const texts = sendEducationNotification.mock.calls.map(([m]) => m.templates);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain('1,250.5 ج.م (إنستاباي)');
    expect(texts[1]).toContain('السبب: الرقم غلط');
  });

  test('a sender that breaks never breaks the staff action', async () => {
    sendEducationNotification.mockRejectedValueOnce(new Error('down'));
    await expect(messages.notifyPayout(prisma, { companyId: 'c1', payout: { id: 'pay2', partnerId: 'p1', amount: 10 } })).resolves.toMatchObject({ sent: false });
  });
});

describe('the switch', () => {
  test('is off unless saved as true, and keeps when it was turned on only while on', () => {
    expect(rules.readPartnerSettings('{}')).toMatchObject({ notifyPartners: false, notifySince: null });
    expect(rules.cleanPartnerSettings({ notifyPartners: 'true', notifySince: now })).toMatchObject({ notifyPartners: false, notifySince: null });
    expect(rules.cleanPartnerSettings({ notifyPartners: true, notifySince: now }).notifySince).toBe(now.toISOString());
  });
});
