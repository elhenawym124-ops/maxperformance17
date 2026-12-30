/**
 * Regression tests for esc_a5a230a88235:
 * - updateClient supports switching pricingModel (e.g. RETAINER -> PERCENT_SPEND), pricingRate, monthlyBudget, and partial targets
 * - calculateClientFee reflects updated pricing model & rate on existing spend
 * - AGENCY_APPROVAL_ACTION_DEFS & agencyActivityRecorder cover agency_client_update / CLIENT_UPDATED
 */

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn(),
}));

jest.mock('../../services/agencyFinanceBridgeService', () => ({
  withAgencyLock: async (prisma, _companyId, fn) => fn(prisma),
  summarizeCustody: () => ({ balance: 0, lowBalance: false }),
}));

const agencyController = require('../../controller/agencyController');
const { calculateClientFee } = require('../../services/agencyStatementService');
const { AGENCY_APPROVAL_ACTION_DEFS, normalizeApprovalModes } = require('../../services/agencyApprovalPolicy');
const { describe: describeActivity } = require('../../middleware/agencyActivityRecorder');

function mockRes() {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res;
}

describe('esc_a5a230a88235: updateClient pricingModel, monthlyBudget & approval policy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('updates pricingModel RETAINER -> PERCENT_SPEND, pricingRate, monthlyBudget, preserves partial targets, and recalculates fee', async () => {
    const existingClient = {
      id: 'cli_tiger',
      name: 'سنتر النمر',
      pricingModel: 'RETAINER',
      pricingRate: 0,
      baseRetainer: 0,
      monthlyRetainer: 0,
      monthlyBudget: 0,
      currentSpend: 4000,
      targets: { roas: 2.5, cpa: 75 },
    };

    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ agencyData: { clients: [existingClient], approvals: [], settings: {} } }),
    });
    mockPrisma.company.update.mockResolvedValue({});

    const req = {
      user: { companyId: 'comp_h2m' },
      params: { clientId: 'cli_tiger' },
      body: {
        pricingModel: 'percent_spend',
        pricingRate: 20,
        monthlyBudget: 20000,
        targets: { roas: 4 },
      },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    const savedSettings = JSON.parse(mockPrisma.company.update.mock.calls[0][0].data.settings);
    const saved = savedSettings.agencyData.clients[0];

    expect(saved.pricingModel).toBe('PERCENT_SPEND');
    expect(saved.pricingRate).toBe(20);
    expect(saved.monthlyBudget).toBe(20000);
    expect(saved.targets).toEqual({ roas: 4, cpa: 75 });

    const feeInfo = calculateClientFee(saved, { adSpend: 4000 }, 'ج.م');
    expect(feeInfo.fee).toBe(800);
  });

  test('rejects invalid pricingModel with 400 without writing', async () => {
    const req = {
      user: { companyId: 'comp_h2m' },
      params: { clientId: 'cli_tiger' },
      body: { pricingModel: 'INVALID_MODEL' },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].code).toBe('INVALID_PRICING_MODEL');
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  test('registers agency_client_update in approval policy and describes CLIENT_UPDATED in Arabic', () => {
    const def = AGENCY_APPROVAL_ACTION_DEFS.find((d) => d.actionType === 'agency_client_update');
    expect(def).toBeDefined();
    expect(def.defaultMode).toBe('HUMAN');
    expect(def.supportsAmountLimit).toBe(true);

    const modes = normalizeApprovalModes({});
    expect(modes.agency_client_update).toEqual({ mode: 'HUMAN', maxAmount: null, maxDailyCount: null });

    const activity = describeActivity(
      { action: 'CLIENT_UPDATED' },
      { params: { clientId: 'cli_tiger' }, body: {} },
      { data: { id: 'cli_tiger', name: 'سنتر النمر' } },
    );
    expect(activity.description).toBe('تحديث بيانات العميل: سنتر النمر');
  });

  test('esc_eae2334ed05f: links and clears whatsappGroupId / whatsappGroupName on agency client', async () => {
    const existingClient = {
      id: 'cli_amz',
      name: 'Amazon Project',
      pricingModel: 'RETAINER',
    };
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: JSON.stringify({ agencyData: { clients: [existingClient], approvals: [], settings: {} } }),
    });
    mockPrisma.company.update.mockResolvedValue({});

    const req = {
      user: { companyId: 'comp_h2m' },
      params: { clientId: 'cli_amz' },
      body: {
        whatsappGroupId: ' wa_cmyab5mvh03f2ju4vk7oqsmfv ',
        whatsappGroupName: ' Amazon Project ',
      },
    };
    const res = mockRes();

    await agencyController.updateClient(req, res);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    const savedSettings = JSON.parse(mockPrisma.company.update.mock.calls[0][0].data.settings);
    expect(savedSettings.agencyData.clients[0].whatsappGroupId).toBe('wa_cmyab5mvh03f2ju4vk7oqsmfv');
    expect(savedSettings.agencyData.clients[0].whatsappGroupName).toBe('Amazon Project');
  });
});
