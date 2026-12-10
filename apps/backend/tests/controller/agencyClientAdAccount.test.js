/**
 * Agency OS — manual ad-account linking on client create/update.
 * Covers: normalization, invalid input rejection, clearing, and update path.
 */

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

// كل كتابة على agencyData بتمر جوّه قفل الشركة (withAgencyLock) —
// الموك لازم يدعم $transaction عشان يعدّي نفس مسار الإنتاج.
mockPrisma.$transaction = async (fn) => fn(mockPrisma);

jest.mock('../../services/facebookAdsService', () => jest.fn());
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const agencyController = require('../../controller/agencyController');

const COMPANY_ID = 'company_A';

function agencySettings(clients = []) {
  return JSON.stringify({
    agencyData: { clients, approvals: [], settings: {}, services: [] },
  });
}

function baseClient(overrides = {}) {
  return {
    id: 'cli_1',
    name: 'H2M',
    adAccountId: 'act_1111111',
    pricingModel: 'RETAINER',
    monthlyBudget: 0,
    currentSpend: 0,
    extraServices: [],
    services: [],
    monthlyLogs: [],
    dailyLogs: [],
    ...overrides,
  };
}

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

function savedSettings() {
  const call = mockPrisma.company.update.mock.calls[mockPrisma.company.update.mock.calls.length - 1];
  return call ? JSON.parse(call[0].data.settings) : null;
}

function savedClient() {
  return savedSettings()?.agencyData?.clients?.[0] || null;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.company.update.mockResolvedValue({});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('manual ad-account linking', () => {
  it('يحفظ ID يدويًا بصيغة act_ عند إنشاء عميل', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: agencySettings([]) });
    const req = {
      user: { companyId: COMPANY_ID },
      params: {},
      body: { name: 'Brand A', adAccountId: '1234567890' },
    };
    const res = mockRes();

    await agencyController.createClient(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(savedClient().adAccountId).toBe('act_1234567890');
  });

  it('يرفض ID يدويًا غير صالح عند الإنشاء ولا يحفظ', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: agencySettings([]) });
    const req = {
      user: { companyId: COMPANY_ID },
      params: {},
      body: { name: 'Brand A', adAccountId: 'act_abc' },
    };
    const res = mockRes();

    await agencyController.createClient(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].code).toBe('INVALID_AD_ACCOUNT_ID');
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  it('يوحّد ID عند تعديل عميل موجود', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: agencySettings([baseClient()]),
    });
    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1' },
      body: { adAccountId: '2222222' },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true }),
    );
    expect(savedClient().adAccountId).toBe('act_2222222');
  });

  it('يسمح بمسح الربط اليدوي بتمرير قيمة فاضية', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: agencySettings([baseClient()]),
    });
    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1' },
      body: { adAccountId: '' },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true }),
    );
    expect(savedClient().adAccountId).toBe('');
  });

  it('يرفض ID غير صالح عند التعديل ولا يكتب البيانات', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: agencySettings([baseClient()]),
    });
    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1' },
      body: { adAccountId: 'not-an-id' },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });
});
