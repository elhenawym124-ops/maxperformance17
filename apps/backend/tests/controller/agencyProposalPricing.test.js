/**
 * Agency Proposals — التسعير عند قبول العرض من الصفحة العامة.
 * الهدف: العميل اللي بيتحوّل تلقائياً ياخد أرقام العرض نفسه، مفيش fallback مخترع.
 */

jest.mock('../../services/agencyFinanceBridgeService', () => {
  const actual = jest.requireActual('../../services/agencyFinanceBridgeService');
  return { ...actual, getPaymentStatusMap: jest.fn(async () => new Map()) };
});

const mockPrisma = {
  company: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  initializeSharedDatabase: jest.fn(),
  executeWithRetry: async (fn) => fn(),
}));

const agencyProposalController = require('../../controller/agencyProposalController');

const COMPANY = 'company_prop';
const TOKEN = 'prp_abc123';

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}

function companyWith(proposal) {
  return {
    id: COMPANY,
    name: 'Agency',
    settings: JSON.stringify({
      agencyData: {
        clients: [],
        approvals: [],
        proposals: [proposal],
      },
    }),
  };
}

/** نفس صف الشركة بيرجع من القراءة الطازة جوّه القفل ومن البحث بالتوكن. */
function mockCompany(company) {
  mockPrisma.company.findMany.mockResolvedValue([company]);
  mockPrisma.company.findUnique.mockResolvedValue(company);
}

function savedClients() {
  const call = mockPrisma.company.update.mock.calls[0];
  return JSON.parse(call[0].data.settings).agencyData.clients;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.company.update.mockResolvedValue({});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('agency proposals · onboarding price', () => {
  const proposal = {
    id: 'prop_1',
    title: 'خطة النمو',
    shareToken: TOKEN,
    clientName: 'متجر سوفي',
    contactPerson: 'سارة',
    phone: '01000000000',
    email: 'sofy@example.com',
    funnelConfig: { defaultBudget: 25000 },
    packages: [
      { id: 'pkg_basic', name: 'أساسي', price: 5000 },
      { id: 'pkg_pro', name: 'احترافي', price: 12000 },
    ],
  };

  it('uses the accepted package price and the proposal budget — no hardcoded numbers', async () => {
    mockCompany(companyWith(proposal));

    const res = mockRes();
    await agencyProposalController.acceptPublicProposal(
      { params: { slugOrToken: TOKEN }, body: { packageId: 'pkg_pro' } },
      res,
    );

    const clients = savedClients();
    expect(clients).toHaveLength(1);
    expect(clients[0]).toMatchObject({
      name: 'متجر سوفي',
      baseRetainer: 12000,
      monthlyBudget: 25000,
      pricingModel: 'RETAINER',
      acceptedProposalId: 'prop_1',
      acceptedPackageId: 'pkg_pro',
      pricingPending: false,
    });
  });

  it('falls back to 0 + pricingPending when the package has no price', async () => {
    mockCompany(
      companyWith({ ...proposal, packages: [{ id: 'pkg_free', name: 'مخصصة' }], funnelConfig: {} }),
    );

    const res = mockRes();
    await agencyProposalController.acceptPublicProposal(
      { params: { slugOrToken: TOKEN }, body: { packageId: 'pkg_free' } },
      res,
    );

    const clients = savedClients();
    expect(clients[0].baseRetainer).toBe(0);
    expect(clients[0].monthlyBudget).toBe(0);
    expect(clients[0].pricingPending).toBe(true);
  });

  it('does not duplicate a client that already exists (case/space insensitive)', async () => {
    const company = companyWith(proposal);
    company.settings = JSON.stringify({
      agencyData: {
        clients: [{ id: 'cli_old', name: '  متجر سوفي ', status: 'active' }],
        approvals: [],
        proposals: [proposal],
      },
    });
    mockCompany(company);

    const res = mockRes();
    await agencyProposalController.acceptPublicProposal(
      { params: { slugOrToken: TOKEN }, body: { packageId: 'pkg_basic' } },
      res,
    );

    const clients = savedClients();
    expect(clients).toHaveLength(1);
    expect(clients[0].id).toBe('cli_old');
  });
});
