/**
 * Agency Operations Cron — التنفيذ المجدول للوكالة (متأخرات + اعتمادات معلّقة).
 * كل الاختبارات على mocks — مفيش اتصال بقاعدة بيانات ولا إرسال إشعارات حقيقي.
 */

const mockCreateNotification = jest.fn(async () => ({ id: 'n1' }));
jest.mock('../../services/notificationService', () => ({
  createNotification: (...args) => mockCreateNotification(...args),
}));

const mockPrisma = {
  company: { findMany: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const { runAgencyOperations, dueDateForMonth } = require('../../cron/agencyOperationsCron');

const COMPANY = 'company_agency';

function companySettings({ termsDays = 7, client = {}, approvals = [] } = {}) {
  return JSON.stringify({
    agencyData: {
      clients: [{ id: 'cli_1', name: 'متجر سوفي', baseRetainer: 5000, ...client }],
      approvals,
      settings: { billing: { currency: 'ج.م', paymentTermsDays: termsDays } },
    },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('agency operations cron', () => {
  it('due date = end of month + payment terms', () => {
    const due = dueDateForMonth('2026-11', 7);
    expect(due.toISOString().slice(0, 10)).toBe('2026-12-07');
  });

  it('notifies the agency about an unpaid invoice that passed its terms', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      { id: COMPANY, name: 'Agency', settings: companySettings({ termsDays: 7 }) },
    ]);

    // 2026-12-10 — فاتورة نوفمبر مستحقة 2026-12-07 23:59 => متأخرة يومين كاملين
    const stats = await runAgencyOperations(new Date('2026-12-10T09:30:00Z'));

    expect(stats.companies).toBe(1);
    expect(stats.overdueNotified).toBe(1);
    const payload = mockCreateNotification.mock.calls[0][0];
    expect(payload.companyId).toBe(COMPANY);
    expect(payload.dedupeKey).toBe('agency_overdue_cli_1_2026-11');
    expect(payload.metadata.kind).toBe('AGENCY_OVERDUE_INVOICE');
    expect(payload.metadata.daysLate).toBe(2);
  });

  it('skips invoices still inside their terms window', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      { id: COMPANY, name: 'Agency', settings: companySettings({ termsDays: 30 }) },
    ]);

    const stats = await runAgencyOperations(new Date('2026-12-10T09:30:00Z'));
    expect(stats.overdueNotified).toBe(0);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('skips a month already marked paid', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY,
        name: 'Agency',
        settings: companySettings({
          termsDays: 7,
          client: {
            monthlyLogs: [
              { month: '2026-11', isPaid: true },
              { month: '2026-12', isPaid: true },
            ],
          },
        }),
      },
    ]);

    const stats = await runAgencyOperations(new Date('2026-12-10T09:30:00Z'));
    expect(stats.overdueNotified).toBe(0);
  });

  it('notifies stale client approvals older than 3 days', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY,
        name: 'Agency',
        settings: companySettings({
          termsDays: 7,
          client: { baseRetainer: 0 },
          approvals: [
            {
              id: 'ap_1',
              title: 'Reel',
              status: 'CLIENT_REVIEW',
              sentToClientAt: '2026-12-01T10:00:00Z',
            },
          ],
        }),
      },
    ]);

    const stats = await runAgencyOperations(new Date('2026-12-10T09:30:00Z'));
    expect(stats.staleApprovalsNotified).toBe(1);
    const payload = mockCreateNotification.mock.calls[0][0];
    expect(payload.dedupeKey).toBe('agency_approval_stale_ap_1');
  });

  it('never throws when a company row is corrupt', async () => {
    mockPrisma.company.findMany.mockResolvedValue([{ id: COMPANY, name: 'Agency', settings: '{not json' }]);
    const stats = await runAgencyOperations(new Date('2026-12-10T09:30:00Z'));
    expect(stats.companies).toBe(1);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});
