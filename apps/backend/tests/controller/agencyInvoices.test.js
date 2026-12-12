/**
 * Agency OS — invoices + partial payments
 * Covers: statement totals, legacy isPaid-only rows, partial capture,
 * full settlement, and the balance that the merchant actually chases.
 * Mocks only — no database and no production data is touched.
 */

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const agencyController = require('../../controller/agencyController');

const COMPANY_ID = 'company_A';
const MONTH = '2026-11';

function settingsWithClient(client) {
  return JSON.stringify({
    agencyData: {
      clients: [
        {
          id: 'cli_1',
          name: 'براند قمة الأناقة',
          pricingModel: 'RETAINER',
          baseRetainer: 8000,
          extraServices: [{ id: 'srv_1', month: MONTH, title: 'تصميم هوية', amount: 5000 }],
          monthlyLogs: [],
          ...client,
        },
      ],
      approvals: [],
      settings: {},
    },
  });
}

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

async function readSavedAgencyData() {
  const call = mockPrisma.company.update.mock.calls.at(-1);
  const payload = JSON.parse(call[0].data.settings);
  return payload.agencyData;
}

describe('Agency invoices — partial payments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.company.update.mockResolvedValue({});
  });

  it('reports the collected amount and the remaining balance per statement', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      name: 'H2M',
      phone: '01000000000',
      settings: settingsWithClient({
        monthlyLogs: [{ month: MONTH, isPaid: false, paidAmount: 3000 }],
      }),
    });

    const req = { user: { companyId: COMPANY_ID }, query: { month: MONTH } };
    const res = mockRes();
    await agencyController.getInvoices(req, res);
    await flush();

    const payload = res.json.mock.calls[0][0];
    const statement = payload.data.statements[0];

    expect(statement.totalAmount).toBe(13000);
    expect(statement.paidAmount).toBe(3000);
    expect(statement.balance).toBe(10000);
    expect(statement.isPaid).toBe(false);
    expect(payload.data.summary).toEqual({
      totalClientsCount: 1,
      totalInvoiced: 13000,
      totalPaid: 3000,
      totalUnpaid: 10000,
    });
  });

  it('treats legacy isPaid rows without an amount as fully collected', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      name: 'H2M',
      phone: null,
      settings: settingsWithClient({ monthlyLogs: [{ month: MONTH, isPaid: true }] }),
    });

    const req = { user: { companyId: COMPANY_ID }, query: { month: MONTH } };
    const res = mockRes();
    await agencyController.getInvoices(req, res);
    await flush();

    const statement = res.json.mock.calls[0][0].data.statements[0];
    expect(statement.paidAmount).toBe(13000);
    expect(statement.balance).toBe(0);
    expect(statement.isPaid).toBe(true);
  });

  it('records a partial payment without marking the invoice as settled', async () => {
    const settings = settingsWithClient({ monthlyLogs: [] });
    mockPrisma.company.findUnique.mockResolvedValue({ settings });

    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1', month: MONTH },
      body: { paidAmount: 5000 },
    };
    const res = mockRes();
    await agencyController.toggleInvoiceStatus(req, res);
    await flush();

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.isPaid).toBe(false);
    expect(payload.paidAmount).toBe(5000);
    expect(payload.balance).toBe(8000);

    const saved = await readSavedAgencyData();
    const log = saved.clients[0].monthlyLogs.find((entry) => entry.month === MONTH);
    expect(log.paidAmount).toBe(5000);
    expect(log.isPaid).toBe(false);
    expect(log.paidAt).toBeTruthy();
  });

  it('clamps an over-payment to the invoice total and settles it', async () => {
    const settings = settingsWithClient({ monthlyLogs: [] });
    mockPrisma.company.findUnique.mockResolvedValue({ settings });

    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1', month: MONTH },
      body: { paidAmount: 99999 },
    };
    const res = mockRes();
    await agencyController.toggleInvoiceStatus(req, res);
    await flush();

    const payload = res.json.mock.calls[0][0];
    expect(payload.paidAmount).toBe(13000);
    expect(payload.balance).toBe(0);
    expect(payload.isPaid).toBe(true);
  });

  it('keeps the legacy isPaid flag working by settling the full amount', async () => {
    const settings = settingsWithClient({ monthlyLogs: [] });
    mockPrisma.company.findUnique.mockResolvedValue({ settings });

    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'cli_1', month: MONTH },
      body: { isPaid: true },
    };
    const res = mockRes();
    await agencyController.toggleInvoiceStatus(req, res);
    await flush();

    const payload = res.json.mock.calls[0][0];
    expect(payload.isPaid).toBe(true);
    expect(payload.paidAmount).toBe(13000);

    const saved = await readSavedAgencyData();
    const log = saved.clients[0].monthlyLogs.find((entry) => entry.month === MONTH);
    expect(log.isPaid).toBe(true);
    expect(log.paidAmount).toBe(13000);
  });

  it('rejects an unknown client instead of silently writing a phantom invoice', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({ settings: settingsWithClient({}) });

    const req = {
      user: { companyId: COMPANY_ID },
      params: { clientId: 'missing', month: MONTH },
      body: { paidAmount: 1000 },
    };
    const res = mockRes();
    await agencyController.toggleInvoiceStatus(req, res);
    await flush();

    expect(res.status).toHaveBeenCalledWith(404);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });
});
