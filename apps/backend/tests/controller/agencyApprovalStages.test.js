/**
 * Agency Approvals — مراحل الاعتماد (مراجعة داخلية → العميل) + حماية الحقول.
 * كل الاختبارات على mocks — صفر اتصال بقاعدة البيانات.
 */

jest.mock('../../services/agencyFinanceBridgeService', () => {
  const actual = jest.requireActual('../../services/agencyFinanceBridgeService');
  return {
    ...actual,
    getPaymentStatusMap: jest.fn(async () => new Map()),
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
  mockPrisma.company.update.mockResolvedValue({});
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe('agency approvals · stages', () => {
  it('creates approvals in INTERNAL_REVIEW by default and ignores legacy free-form status', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({ clients: [], approvals: [], services: [] }),
    });

    const res = mockRes();
    await agencyController.createApproval(
      {
        user: { companyId: COMPANY_A },
        body: { title: 'Reel جديد', clientId: 'cli_1', status: 'something-else' },
      },
      res,
    );

    expect(res.status).toHaveBeenCalledWith(201);
    const saved = lastSavedAgencyData();
    expect(saved.approvals[0].status).toBe('INTERNAL_REVIEW');
    expect(saved.approvals[0].shareToken).toMatch(/^apr_/);
  });

  it('defaults to INTERNAL_REVIEW when the body has no status at all', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({ clients: [], approvals: [], services: [] }),
    });

    const res = mockRes();
    await agencyController.createApproval(
      { user: { companyId: COMPANY_A }, body: { title: 'Poster', clientId: 'cli_1' } },
      res,
    );

    expect(lastSavedAgencyData().approvals[0].status).toBe('INTERNAL_REVIEW');
  });

  it('moves an approval to CLIENT_REVIEW and stamps sentToClientAt', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({
        clients: [],
        approvals: [{ id: 'ap_1', title: 'Poster', status: 'INTERNAL_REVIEW', shareToken: 'apr_x' }],
      }),
    });

    const res = mockRes();
    await agencyController.updateApproval(
      { user: { companyId: COMPANY_A }, params: { approvalId: 'ap_1' }, body: { status: 'client_review' } },
      res,
    );

    const saved = lastSavedAgencyData();
    expect(saved.approvals[0].status).toBe('CLIENT_REVIEW');
    expect(typeof saved.approvals[0].sentToClientAt).toBe('string');
  });

  it('never lets the body overwrite server-owned fields (shareToken / clientId / id)', async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      settings: settingsWith({
        clients: [],
        approvals: [
          { id: 'ap_1', clientId: 'cli_1', title: 'Poster', status: 'CLIENT_REVIEW', shareToken: 'apr_x' },
        ],
      }),
    });

    const res = mockRes();
    await agencyController.updateApproval(
      {
        user: { companyId: COMPANY_A },
        params: { approvalId: 'ap_1' },
        body: { shareToken: 'hacked', clientId: 'cli_2', id: 'ap_9', title: 'Updated title' },
      },
      res,
    );

    const saved = lastSavedAgencyData();
    expect(saved.approvals[0].shareToken).toBe('apr_x');
    expect(saved.approvals[0].clientId).toBe('cli_1');
    expect(saved.approvals[0].id).toBe('ap_1');
    expect(saved.approvals[0].title).toBe('Updated title');
  });

  it('blocks the public link while the item is still in internal review', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY_A,
        name: 'Agency',
        logo: null,
        settings: settingsWith({
          clients: [],
          approvals: [{ id: 'ap_1', title: 'Poster', status: 'INTERNAL_REVIEW', shareToken: 'apr_x' }],
        }),
      },
    ]);

    const res = mockRes();
    await agencyController.getPublicApproval({ params: { token: 'apr_x' } }, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].code).toBe('APPROVAL_NOT_SENT');
  });

  it('keeps legacy approvals (no status field) reachable through the public link', async () => {
    mockPrisma.company.findMany.mockResolvedValue([
      {
        id: COMPANY_A,
        name: 'Agency',
        logo: null,
        settings: settingsWith({
          clients: [],
          approvals: [{ id: 'ap_old', title: 'Old', shareToken: 'apr_old' }],
        }),
      },
    ]);

    const res = mockRes();
    await agencyController.getPublicApproval({ params: { token: 'apr_old' } }, res);

    expect(res.status).not.toHaveBeenCalledWith(409);
    expect(res.json.mock.calls[0][0].success).toBe(true);
  });

  it('refuses a public decision on an internal-review item', async () => {
    const company = {
      id: COMPANY_A,
      settings: settingsWith({
        clients: [],
        approvals: [{ id: 'ap_1', title: 'Poster', status: 'INTERNAL_REVIEW', shareToken: 'apr_x' }],
      }),
    };
    mockPrisma.company.findMany.mockResolvedValue([company]);
    // القرار بيتقرأ ويتكتب جوّه القفل — القراءة الطازة بترجع نفس صف الشركة.
    mockPrisma.company.findUnique.mockResolvedValue(company);

    const res = mockRes();
    await agencyController.respondPublicApproval(
      { params: { token: 'apr_x' }, body: { action: 'APPROVED' } },
      res,
    );

    expect(res.status).toHaveBeenCalledWith(409);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });
});
