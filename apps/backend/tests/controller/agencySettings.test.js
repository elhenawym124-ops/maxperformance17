/**
 * Agency Settings — ملف الوكالة / الفوترة / التشغيل
 * تغطية: الافتراضيات، التنقية (sanitization)، الحفاظ على مفاتيح agencyData الأخرى،
 * عزل الشركات عبر companyId، بيانات الفاتورة (اسم/عملة/بادئة)، وانتهاء رابط الاعتماد.
 * كل الاختبارات على mocks — صفر اتصال بقاعدة البيانات.
 */

const mockGetPaymentStatusMap = jest.fn();

jest.mock('../../services/agencyFinanceBridgeService', () => {
  const actual = jest.requireActual('../../services/agencyFinanceBridgeService');
  return {
    ...actual,
    getPaymentStatusMap: (...args) => mockGetPaymentStatusMap(...args),
  };
});

jest.mock('../../services/facebookAdsService', () => jest.fn());

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const agencyController = require('../../controller/agencyController');

const COMPANY_A = 'company_A';
const USER_ID = 'user_1';

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

function settingsWith(agencyData) {
  return JSON.stringify({ agencyData });
}

function lastSavedAgencyData() {
  const call = mockPrisma.company.update.mock.calls[0];
  return JSON.parse(call[0].data.settings).agencyData;
}

let errorSpy;
let warnSpy;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetPaymentStatusMap.mockResolvedValue(new Map());
  mockPrisma.company.update.mockResolvedValue({});
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe('Agency settings', () => {
  it('returns safe defaults when agencyData has no settings', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({ clients: [], approvals: [], settings: {} }),
    });

    const res = mockRes();
    await agencyController.getAgencySettings({ user: { companyId: COMPANY_A } }, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.settings.profile.agencyName).toBe('');
    expect(payload.data.settings.billing).toEqual({
      currency: 'ج.م',
      invoicePrefix: 'INV',
      paymentTermsDays: 7,
      invoiceFooter: '',
    });
    expect(payload.data.settings.operations).toEqual({
      approvalLinkExpiryDays: 0,
      budgetWarningPercent: 85,
      budgetCriticalPercent: 100,
    });
  });

  it('sanitizes input, clamps numbers, and preserves finance/clients/visual identity', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({
        clients: [{ id: 'cli_1', name: 'Brand' }],
        approvals: [],
        services: [{ id: 'srv_1', name: 'Logo', price: 1000 }],
        visualIdentity: { colors: [{ id: 'black', hex: '#000000' }] },
        settings: { finance: { mode: 'AUTO_CONFIRM' } },
      }),
    });

    const req = {
      user: { companyId: COMPANY_A, id: USER_ID },
      body: {
        profile: {
          agencyName: '  وكالة H2M  ',
          phone: 12345,
          legalName: 'H2M LLC',
        },
        billing: {
          currency: 'ر.س',
          invoicePrefix: 'inv-2026',
          paymentTermsDays: -5,
          invoiceFooter: ' شكراً لتعاملكم ',
        },
        operations: {
          approvalLinkExpiryDays: 500,
          budgetWarningPercent: 150,
          budgetCriticalPercent: 20,
        },
        finance: { mode: 'OFF' },
        clients: [{ id: 'hacked' }],
      },
    };
    const res = mockRes();

    await agencyController.updateAgencySettings(req, res);

    const saved = lastSavedAgencyData();
    expect(saved.settings.profile.agencyName).toBe('وكالة H2M');
    expect(saved.settings.profile.phone).toBe('12345');
    expect(saved.settings.profile.legalName).toBe('H2M LLC');
    expect(saved.settings.billing.currency).toBe('ر.س');
    expect(saved.settings.billing.invoicePrefix).toBe('INV2026');
    expect(saved.settings.billing.paymentTermsDays).toBe(0);
    expect(saved.settings.billing.invoiceFooter).toBe('شكراً لتعاملكم');
    expect(saved.settings.operations.approvalLinkExpiryDays).toBe(365);
    expect(saved.settings.operations.budgetWarningPercent).toBe(100);
    expect(saved.settings.operations.budgetCriticalPercent).toBe(100);
    expect(saved.settings.updatedBy).toBe(USER_ID);

    // مفاتيح ممنوع تتغير من شاشة الإعدادات
    expect(saved.settings.finance).toEqual({ mode: 'AUTO_CONFIRM' });
    expect(saved.clients).toEqual([{ id: 'cli_1', name: 'Brand' }]);
    expect(saved.services).toEqual([{ id: 'srv_1', name: 'Logo', price: 1000 }]);
    expect(saved.visualIdentity).toEqual({ colors: [{ id: 'black', hex: '#000000' }] });

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.settings.billing.currency).toBe('ر.س');
    expect(mockPrisma.company.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: COMPANY_A } }),
    );
  });

  it('uses agency profile, invoice prefix and currency in invoice statements', async () => {
    const month = '2026-10';
    mockPrisma.company.findUnique.mockResolvedValue({
      name: 'الشركة الأصلية',
      phone: '01000000000',
      logo: null,
      settings: settingsWith({
        clients: [
          {
            id: 'cli_1',
            name: 'Brand One',
            pricingModel: 'PERCENT_SPEND',
            pricingRate: 10,
            monthlyLogs: [
              {
                month,
                adSpend: 10000,
                salesRevenue: 50000,
                ordersCount: 100,
                unitsSold: 200,
              },
            ],
            extraServices: [],
          },
        ],
        approvals: [],
        settings: {
          profile: { agencyName: 'H2M Agency' },
          billing: { currency: 'ر.س', invoicePrefix: 'H2M', paymentTermsDays: 15 },
        },
      }),
    });

    const res = mockRes();
    await agencyController.getInvoices(
      { user: { companyId: COMPANY_A }, query: { month } },
      res,
    );

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.agencyName).toBe('H2M Agency');
    expect(payload.data.agency.name).toBe('H2M Agency');
    expect(payload.data.currency).toBe('ر.س');
    expect(payload.data.billing.invoicePrefix).toBe('H2M');
    expect(payload.data.billing.paymentTermsDays).toBe(15);
    expect(payload.data.statements[0].calculationExplanation).toContain('ر.س');
  });

  it('rejects an expired public approval link using the configured expiry days', async () => {
    const expiredAt = new Date(Date.now() - 40 * 86400000).toISOString();
    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY_A,
        name: 'H2M',
        logo: null,
        settings: settingsWith({
          clients: [],
          approvals: [{ id: 'apr_1', shareToken: 'token_expired', createdAt: expiredAt }],
          settings: { operations: { approvalLinkExpiryDays: 30 } },
        }),
      },
    ]);

    const expiredRes = mockRes();
    await agencyController.getPublicApproval(
      { params: { token: 'token_expired' } },
      expiredRes,
    );
    expect(expiredRes.status).toHaveBeenCalledWith(410);
    expect(expiredRes.json.mock.calls[0][0].code).toBe('APPROVAL_LINK_EXPIRED');

    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY_A,
        name: 'H2M',
        logo: null,
        settings: settingsWith({
          clients: [],
          approvals: [
            { id: 'apr_2', shareToken: 'token_fresh', createdAt: new Date().toISOString() },
          ],
          settings: { operations: { approvalLinkExpiryDays: 30 } },
        }),
      },
    ]);

    const freshRes = mockRes();
    await agencyController.getPublicApproval(
      { params: { token: 'token_fresh' } },
      freshRes,
    );
    expect(freshRes.status).not.toHaveBeenCalledWith(410);
    expect(freshRes.json.mock.calls[0][0].success).toBe(true);
  });

  it('counts active clients case-insensitively in the overview', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      installedApps: [],
      _count: { users: 1, facebookPages: 0 },
      settings: settingsWith({
        clients: [
          { id: 'c1', name: 'Lower', status: 'active' },
          { id: 'c2', name: 'Upper', status: 'ACTIVE' },
          { id: 'c3', name: 'Paused', status: 'paused' },
        ],
        approvals: [],
        settings: {},
      }),
    });

    const res = mockRes();
    await agencyController.getAgencyOverview({ user: { companyId: COMPANY_A } }, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.metrics.totalClients).toBe(3);
    expect(payload.data.metrics.activeClients).toBe(2);
  });
});
