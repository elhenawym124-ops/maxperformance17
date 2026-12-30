jest.mock('../../services/educationPartners/partnerLedger', () => ({
  partnerBalances: jest.fn(async () => ({ p1: { due: 50, pending: 20 } })),
  loadPartnerSettings: jest.fn(async () => ({ contractAlertDays: 30 })),
}));
jest.mock('../../services/notificationService', () => ({
  resolveCompanyRecipientUserIds: jest.fn(async () => ['u1', 'u2']),
  createNotification: jest.fn(async (n) => ({ id: `n-${n.userId}` })),
}));

const rules = require('../../services/educationPartners/commissionRules');
const alerts = require('../../services/educationPartners/contractAlerts');
const { buildPartnerReport } = require('../../services/educationPartners/partnerReport');
const { readRange } = require('../../controller/educationPartnerReportsController');
const ledger = require('../../services/educationPartners/partnerLedger');
const notificationService = require('../../services/notificationService');

describe('partner settings', () => {
  test('missing values take the defaults', () => {
    expect(rules.readPartnerSettings('{}')).toEqual({ holdDays: 14, defaultMarketerRate: 10, defaultSchoolRate: 10, contractAlertDays: 30, notifyPartners: false, notifySince: null });
  });

  test('new key wins over the old one, and values are clamped to their range', () => {
    const saved = JSON.stringify({
      educationSettings: { partners: { holdDays: 3 } },
      educationPartnerSettings: { holdDays: '200', defaultMarketerRate: -5, defaultSchoolRate: '7.5', contractAlertDays: 0 },
    });
    expect(rules.readPartnerSettings(saved)).toEqual({ holdDays: 90, defaultMarketerRate: 0, defaultSchoolRate: 7.5, contractAlertDays: 0, notifyPartners: false, notifySince: null });
    expect(rules.readPartnerSettings({ educationSettings: { partners: { holdDays: 3 } } }).holdDays).toBe(3);
  });
});

describe('contract end alerts', () => {
  const now = new Date('2027-01-10T08:00:00Z'); // 10:00 Cairo
  const partner = (over = {}) => ({ id: 'p1', companyId: 'c1', name: 'مدرسة النور', isActive: true, contractStatus: 'ACTIVE', ...over });

  test('days left count Cairo calendar days', () => {
    expect(alerts.contractDaysLeft(new Date('2027-01-10T21:30:00Z'), now)).toBe(0); // 23:30 Cairo, same day
    expect(alerts.contractDaysLeft(new Date('2027-01-10T22:30:00Z'), now)).toBe(1); // 00:30 Cairo, next day
    expect(alerts.contractDaysLeft(null, now)).toBeNull();
  });

  test('only running contracts inside the window are picked', () => {
    const list = [
      partner({ id: 'a', contractEnd: new Date('2027-01-20T00:00:00Z') }),
      partner({ id: 'b', contractEnd: new Date('2027-03-20T00:00:00Z') }),
      partner({ id: 'c', contractEnd: new Date('2027-01-05T00:00:00Z') }),
      partner({ id: 'd', contractEnd: new Date('2027-01-20T00:00:00Z'), isActive: false }),
      partner({ id: 'e', contractEnd: new Date('2027-01-20T00:00:00Z'), contractStatus: 'DRAFT' }),
      partner({ id: 'f', contractEnd: null }),
    ];
    expect(alerts.partnersEndingSoon(list, 30, now).map((x) => x.partner.id)).toEqual(['a']);
    expect(alerts.partnersEndingSoon(list, 0, now)).toEqual([]);
  });

  test('each manager gets one alert per contract end, never twice', async () => {
    const sentTitles = new Set(['u2']);
    const prisma = {
      educationPartner: { findMany: jest.fn(async () => [partner({ contractEnd: new Date('2027-01-15T00:00:00Z') })]) },
      notification: { findFirst: jest.fn(async ({ where }) => (sentTitles.has(where.userId) ? { id: 'old' } : null)) },
    };
    const result = await alerts.sendContractAlerts(prisma, { now });
    expect(result).toEqual({ companies: 1, sent: 1 });
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
    const call = notificationService.createNotification.mock.calls[0][0];
    expect(call).toMatchObject({ companyId: 'c1', userId: 'u1', type: alerts.ALERT_TYPE });
    expect(call.title).toContain('2027-01-15');
    expect(call.message).toContain('باقي 5 يوم');
    expect(call.metadata.url).toBe('/admin/education/partners/p1');
  });

  test('alerts are off when the company sets zero days', async () => {
    notificationService.createNotification.mockClear();
    ledger.loadPartnerSettings.mockResolvedValueOnce({ contractAlertDays: 0 });
    const prisma = {
      educationPartner: { findMany: jest.fn(async () => [partner({ contractEnd: new Date('2027-01-15T00:00:00Z') })]) },
      notification: { findFirst: jest.fn(async () => null) },
    };
    expect(await alerts.sendContractAlerts(prisma, { now })).toEqual({ companies: 1, sent: 0 });
    expect(notificationService.createNotification).not.toHaveBeenCalled();
  });
});

describe('report range', () => {
  test('defaults to the current Cairo month and covers whole Cairo days', () => {
    const range = readRange({}, new Date('2027-01-31T23:00:00Z')); // already Feb 1st in Cairo
    expect(range.fromDay).toBe('2027-02-01');
    expect(range.toDay).toBe('2027-02-01');
    expect(range.from.toISOString()).toBe('2027-01-31T22:00:00.000Z');
    expect(range.to.toISOString()).toBe('2027-02-01T21:59:59.999Z');
  });

  test('a reversed range collapses to one day and junk is ignored', () => {
    const range = readRange({ from: '2027-01-10', to: '2027-01-01' });
    expect([range.fromDay, range.toDay]).toEqual(['2027-01-10', '2027-01-10']);
    expect(readRange({ from: 'x', to: '2027-01-05' }, new Date('2027-01-20T10:00:00Z')).fromDay).toBe('2027-01-01');
  });
});

describe('partner report', () => {
  test('sums payments in range by payment date, payouts in range, and current balances', async () => {
    const from = new Date('2027-01-01T00:00:00Z');
    const to = new Date('2027-01-31T23:59:59Z');
    const paidAt = { pay1: '2027-01-05', pay2: '2026-12-20', pay3: '2027-01-12' };
    const prisma = {
      educationPartner: { findMany: jest.fn(async () => [{ id: 'p1', name: 'أ', kind: 'MARKETER' }, { id: 'p2', name: 'ب', kind: 'SCHOOL' }]) },
      educationPartnerStudent: {
        findMany: jest.fn(async () => [
          { partnerId: 'p1', attributedAt: new Date('2026-12-01T00:00:00Z') },
          { partnerId: 'p1', attributedAt: new Date('2027-01-03T00:00:00Z') },
          { partnerId: 'p2', attributedAt: new Date('2027-01-04T00:00:00Z') },
        ]),
      },
      educationPartnerCommission: {
        findMany: jest.fn(async () => [
          { partnerId: 'p1', paymentId: 'pay1', entryType: 'EARNING', baseAmount: 1000, amount: 100 },
          { partnerId: 'p1', paymentId: 'pay1', entryType: 'ADJUSTMENT', baseAmount: -200, amount: -20 },
          { partnerId: 'p1', paymentId: 'pay2', entryType: 'EARNING', baseAmount: 500, amount: 50 },
          { partnerId: 'p2', paymentId: 'pay3', entryType: 'EARNING', baseAmount: 300, amount: 30 },
        ]),
      },
      educationPartnerPayout: { findMany: jest.fn(async () => [{ partnerId: 'p1', amount: 40 }]) },
      educationPayment: {
        findMany: jest.fn(async ({ where }) =>
          where.id.in.filter((id) => new Date(paidAt[id]) >= where.paidAt.gte && new Date(paidAt[id]) <= where.paidAt.lte).map((id) => ({ id }))
        ),
      },
    };
    const report = await buildPartnerReport(prisma, 'c1', { from, to });
    const p1 = report.rows.find((r) => r.id === 'p1');
    expect(p1).toMatchObject({ students: 2, newStudents: 1, payments: 1, collected: 800, commission: 80, paidOut: 40, due: 50, pending: 20 });
    expect(report.totals).toMatchObject({ students: 3, newStudents: 2, payments: 2, collected: 1100, commission: 110, paidOut: 40, due: 50 });
  });
});
