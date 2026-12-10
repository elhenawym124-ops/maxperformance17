/**
 * Agency client report — بيانات التقرير من نفس حاسبة الفواتير.
 */

jest.mock('../../services/agencyFinanceBridgeService', () => {
  const actual = jest.requireActual('../../services/agencyFinanceBridgeService');
  return {
    ...actual,
    getPaymentStatusMap: jest.fn(async () => new Map()),
    getPolicy: jest.fn(() => ({ adCustodyAlertThreshold: 0 })),
  };
});

jest.mock('../../services/facebookAdsService', () => jest.fn());

const mockPrisma = {
  company: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const agencyController = require('../../controller/agencyController');

const COMPANY = 'company_report';

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.setHeader = jest.fn();
  res.end = jest.fn();
  return res;
}

const client = {
  id: 'cli_1',
  name: 'متجر سوفي',
  contactPerson: 'سارة',
  status: 'active',
  pricingModel: 'RETAINER',
  baseRetainer: 8000,
  monthlyBudget: 20000,
  extraServices: [],
  services: [],
  payments: [],
  monthlyLogs: [
    { month: '2026-11', adSpend: 12000, salesRevenue: 48000, ordersCount: 320, unitsSold: 400 },
    { month: '2026-10', adSpend: 10000, salesRevenue: 40000, ordersCount: 300, unitsSold: 380 },
  ],
  dailyLogs: [],
};

function companySettings(extra = {}) {
  return JSON.stringify({
    agencyData: {
      clients: [client],
      approvals: [],
      settings: { billing: { currency: 'ر.س', invoicePrefix: 'INV', paymentTermsDays: 7, invoiceFooter: '' } },
      ...extra,
    },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-share-secret';
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockPrisma.company.findUnique.mockResolvedValue({
    name: 'وكالة H2M',
    phone: '01000000000',
    logo: null,
    slug: 'h2m',
    customDomain: null,
    settings: companySettings(),
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('agency client report', () => {
  it('returns 6 months of history ending at the requested month, in settings currency', async () => {
    const res = mockRes();
    await agencyController.getClientReport(
      { user: { companyId: COMPANY }, params: { clientId: 'cli_1' }, query: { month: '2026-11' } },
      res,
    );

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.months).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ]);
    expect(payload.data.currency).toBe('ر.س');
    expect(payload.data.current.month).toBe('2026-11');
    expect(payload.data.current.spend).toBe(12000);
    expect(payload.data.current.sales).toBe(48000);
    expect(payload.data.current.orders).toBe(320);
    expect(payload.data.current.roas).toBe(4);
    expect(payload.data.growth.sales).toBe(20);
    expect(payload.data.brand.name).toBe('وكالة H2M');
  });

  it('does not repeat current-month numbers for months with no logs', async () => {
    const res = mockRes();
    await agencyController.getClientReport(
      { user: { companyId: COMPANY }, params: { clientId: 'cli_1' }, query: { month: '2026-11' } },
      res,
    );
    const history = res.json.mock.calls[0][0].data.history;
    const august = history.find((row) => row.month === '2026-08');
    expect(august.spend).toBe(0);
    expect(august.sales).toBe(0);
    expect(august.orders).toBe(0);
  });

  it('404s for an unknown client', async () => {
    const res = mockRes();
    await agencyController.getClientReport(
      { user: { companyId: COMPANY }, params: { clientId: 'nope' }, query: {} },
      res,
    );
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('issues a public report link pointing at the report route', async () => {
    const res = mockRes();
    await agencyController.createReportShareLink(
      { user: { companyId: COMPANY }, params: { clientId: 'cli_1' }, body: { month: '2026-11' } },
      res,
    );

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.path).toMatch(/^\/agency\/report\//);
    expect(payload.data.url).toContain(payload.data.path);
    expect(typeof payload.data.expiresAt).toBe('string');
  });

  it('builds the report PDF as a real PDF buffer', async () => {
    const buffer = await require('../../services/agencyReportService').buildClientPerformancePdf({
      brand: { name: 'وكالة H2M' },
      client: { name: 'متجر سوفي' },
      month: '2026-11',
      currency: 'ج.م',
      current: { spend: 1000, sales: 4000, orders: 40, roas: 4, cpa: 25, aov: 100 },
      history: [{ month: '2026-11', spend: 1000, sales: 4000, orders: 40, roas: 4 }],
    });
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
