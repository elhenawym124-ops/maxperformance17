/**
 * Regression tests for Meta Business Manager / Ad Accounts discovery & connect,
 * plus account-level bulk status & bulk budget endpoints with audit logging.
 */

const mockPrisma = {
  facebookCampaign: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
  facebookAdset: {
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  facebookAd: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
  facebookAdAccount: {
    findMany: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
};

const mockUpdateCampaign = jest.fn();
const mockUpdateAdSet = jest.fn();
const mockGetAdAccount = jest.fn();
const mockGetBusinesses = jest.fn();
const mockGetBusinessAccess = jest.fn();
const mockGetAdAccountUsers = jest.fn();
const mockAxiosGet = jest.fn();
const mockRecordAudit = jest.fn(async () => ({}));
const mockVerifyBudgetUpdate = jest.fn(async () => ({ verified: true, blockers: [], evidence: {} }));
const mockGetCompanyAdsAccessToken = jest.fn(async () => 'meta_token_123');

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../../utils/facebookAuditLog', () => ({
  fetchUsersLookupMap: jest.fn(async () => new Map()),
  recordFacebookAuditEvent: (...args) => mockRecordAudit(...args),
}));

jest.mock('../../services/adVerificationService', () => ({
  verifyBudgetUpdate: (...args) => mockVerifyBudgetUpdate(...args),
}));

jest.mock('../../controller/facebookAds/_shared/tokens', () => ({
  getCompanyAdsAccessToken: (...args) => mockGetCompanyAdsAccessToken(...args),
  getCompanyFacebookTokens: jest.fn(async () => ({})),
  getCompanyPageAccessToken: jest.fn(async () => null),
}));

jest.mock('../../services/facebookAdsService', () => {
  return jest.fn().mockImplementation(function MockFbAdsService(token) {
    this.accessToken = token;
    this.baseUrl = 'https://graph.facebook.com/v22.0';
    this.updateCampaign = mockUpdateCampaign;
    this.updateAdSet = mockUpdateAdSet;
    this.getAdAccount = mockGetAdAccount;
    this.getBusinesses = mockGetBusinesses;
    this.getBusinessAccess = mockGetBusinessAccess;
    this.getAdAccountUsers = mockGetAdAccountUsers;
  });
});

jest.mock('axios', () => ({
  get: (...args) => mockAxiosGet(...args),
  post: jest.fn(),
  delete: jest.fn(),
}));

const { bulkUpdateStatus, bulkUpdateBudget } = require('../../controller/facebookAds/campaigns');
const { getBusinessManagers, saveAdAccount } = require('../../controller/facebookAds/accounts');

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('facebookAds bulk & business-manager endpoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetCompanyAdsAccessToken.mockResolvedValue('meta_token_123');
    mockVerifyBudgetUpdate.mockResolvedValue({ verified: true, blockers: [], evidence: {} });
  });

  test('bulkUpdateStatus resolves Meta campaign IDs and records audit event', async () => {
    mockPrisma.facebookCampaign.findMany.mockResolvedValue([
      { id: 'local_1', facebookCampaignId: '120201', name: 'Swan Winter', status: 'ACTIVE' },
      { id: 'local_2', facebookCampaignId: '120202', name: 'Swan Boots', status: 'ACTIVE' },
    ]);
    mockUpdateCampaign.mockResolvedValue({ success: true });
    mockPrisma.facebookCampaign.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      status: data.status,
    }));

    const req = {
      user: { companyId: 'comp_swan', id: 'user_1' },
      body: { entityType: 'campaign', ids: ['120201', 'local_2'], status: 'PAUSED' },
    };
    const res = makeRes();

    await bulkUpdateStatus(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.updatedCount).toBe(2);
    expect(mockUpdateCampaign).toHaveBeenCalledWith('120201', { status: 'PAUSED' });
    expect(mockUpdateCampaign).toHaveBeenCalledWith('120202', { status: 'PAUSED' });
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'comp_swan',
        action: 'FACEBOOK_ADS_BULK_STATUS_UPDATED',
      }),
    );
  });

  test('bulkUpdateBudget updates multiple campaigns, enforces 10k cap, and logs audit', async () => {
    mockPrisma.facebookCampaign.findMany.mockResolvedValue([
      { id: 'local_1', facebookCampaignId: '120201', name: 'Swan Winter', budgetAmount: 400 },
    ]);
    mockAxiosGet.mockResolvedValue({ data: { daily_budget: '40000', adsets: { data: [] } } });
    mockUpdateCampaign.mockResolvedValue({ success: true });
    mockPrisma.facebookCampaign.update.mockResolvedValue({ id: 'local_1', budgetAmount: 480 });

    const req = {
      user: { companyId: 'comp_swan', id: 'user_1' },
      body: {
        entityType: 'campaign',
        items: [
          { id: '120201', dailyBudget: 480 },
          { id: '120299', dailyBudget: 15000 }, // exceeds 10k safety ceiling
        ],
      },
    };
    const res = makeRes();

    await bulkUpdateBudget(req, res);

    expect(res.statusCode).toBe(207);
    expect(res.body.updatedCount).toBe(1);
    expect(res.body.failedCount).toBe(1);
    expect(mockUpdateCampaign).toHaveBeenCalledWith('120201', { daily_budget: 48000 });
    expect(res.body.results[1].error).toContain('10000');
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'comp_swan',
        action: 'FACEBOOK_ADS_BULK_BUDGET_UPDATED',
      }),
    );
  });

  test('getBusinessManagers returns businesses and optional adAccountUsers', async () => {
    mockGetBusinesses.mockResolvedValue({
      success: true,
      data: [{ id: 'bm_1', name: 'Swan BM' }],
    });
    mockGetAdAccountUsers.mockResolvedValue({
      success: true,
      data: { adAccountId: 'act_1655883795917522', users: [{ id: 'u1', name: 'Owner', role: 1001 }], assignedUsers: [], warnings: [] },
    });

    const req = {
      user: { companyId: 'comp_swan' },
      query: { adAccountId: 'act_1655883795917522' },
    };
    const res = makeRes();

    await getBusinessManagers(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.businesses).toHaveLength(1);
    expect(res.body.adAccountUsers.adAccountId).toBe('act_1655883795917522');
  });

  test('saveAdAccount auto-hydrates metadata from Meta when only accountId is given', async () => {
    mockGetAdAccount.mockResolvedValue({
      success: true,
      data: { id: 'act_1655883795917522', name: 'swan-2', currency: 'EGP', timezone_name: 'Africa/Cairo' },
    });
    mockPrisma.facebookAdAccount.upsert.mockResolvedValue({
      id: 'acc_row_1',
      accountId: '1655883795917522',
      name: 'swan-2',
      currency: 'EGP',
      timezone: 'Africa/Cairo',
      isActive: true,
    });

    const req = {
      user: { companyId: 'comp_swan', id: 'user_1' },
      body: { accountId: 'act_1655883795917522' },
    };
    const res = makeRes();

    await saveAdAccount(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(mockGetAdAccount).toHaveBeenCalledWith('act_1655883795917522');
    expect(res.body.data.name).toBe('swan-2');
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FACEBOOK_ADS_ACTIVE_ACCOUNT_CHANGED',
      }),
    );
  });
});
