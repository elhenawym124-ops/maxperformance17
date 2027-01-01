/**
 * Regression tests for Meta Business Manager / Ad Accounts discovery & connect,
 * plus account-level bulk status & bulk budget endpoints with audit logging.
 */

const mockPrisma = {
  facebookCampaign: {
    findMany: jest.fn(),
    update: jest.fn(),
    count: jest.fn(async () => 0),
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
    findFirst: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
};

const mockUpdateCampaign = jest.fn();
const mockUpdateAdSet = jest.fn();
const mockGetAdAccount = jest.fn();
const mockGetAdAccounts = jest.fn();
const mockGetBusinesses = jest.fn();
const mockGetBusinessAccess = jest.fn();
const mockGetAdAccountUsers = jest.fn();
const mockGetTokenPermissions = jest.fn();
const mockSyncFromFacebook = jest.fn();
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

jest.mock('../../controller/facebookAds/sync', () => ({
  syncFromFacebook: (...args) => mockSyncFromFacebook(...args),
}));

jest.mock('../../services/facebookAdsService', () => {
  return jest.fn().mockImplementation(function MockFbAdsService(token) {
    this.accessToken = token;
    this.baseUrl = 'https://graph.facebook.com/v22.0';
    this.updateCampaign = mockUpdateCampaign;
    this.updateAdSet = mockUpdateAdSet;
    this.getAdAccount = mockGetAdAccount;
    this.getAdAccounts = mockGetAdAccounts;
    this.getBusinesses = mockGetBusinesses;
    this.getBusinessAccess = mockGetBusinessAccess;
    this.getAdAccountUsers = mockGetAdAccountUsers;
    this.getTokenPermissions = mockGetTokenPermissions;
  });
});

jest.mock('axios', () => ({
  get: (...args) => mockAxiosGet(...args),
  post: jest.fn(),
  delete: jest.fn(),
}));

const { bulkUpdateStatus, bulkUpdateBudget } = require('../../controller/facebookAds/campaigns');
const { getBusinessManagers, saveAdAccount, getAdsConnectionHealth } = require('../../controller/facebookAds/accounts');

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
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);
    mockPrisma.facebookAdAccount.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.company.findUnique.mockResolvedValue({ facebookAdsAccessToken: 'meta_token_123' });
    mockPrisma.company.update.mockResolvedValue({});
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

  test('saveAdAccount auto-hydrates metadata from Meta and triggers immediate backfill sync', async () => {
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
    mockSyncFromFacebook.mockImplementation(async (_req, sink) => {
      sink.json({
        success: true,
        data: [{ id: 'c1' }, { id: 'c2' }],
        meta: { syncedAdSets: 4, syncedAds: 8, insights: { success: true, saved: 24 } },
        message: 'Synced 2 campaigns',
      });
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
    expect(mockSyncFromFacebook).toHaveBeenCalledTimes(1);
    expect(res.body.sync).toMatchObject({
      synced: true,
      campaignsCount: 2,
      adSetsCount: 4,
      adsCount: 8,
      insightsSaved: 24,
    });
    expect(mockRecordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FACEBOOK_ADS_ACTIVE_ACCOUNT_CHANGED',
      }),
    );
  });

  test('saveAdAccount uses the saved account login token and moves the company token', async () => {
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue({
      connectionSource: { status: 'connected', accessToken: 'other_login_token' },
    });
    mockPrisma.company.findUnique.mockResolvedValue({ facebookAdsAccessToken: 'meta_token_123' });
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
      body: {
        accountId: 'act_1655883795917522',
        name: 'swan-2',
        currency: 'EGP',
        timezone: 'Africa/Cairo',
        skipSync: true,
      },
    };
    const res = makeRes();

    await saveAdAccount(req, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.facebookAdAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId: 'comp_swan',
          accountId: { in: ['1655883795917522', 'act_1655883795917522'] },
        },
        select: expect.objectContaining({ connectionSource: { select: { accessToken: true, status: true } } }),
      }),
    );
    expect(mockPrisma.facebookAdAccount.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ accessToken: 'other_login_token' }),
        create: expect.objectContaining({ accessToken: 'other_login_token' }),
      }),
    );
    expect(mockPrisma.company.update).toHaveBeenCalledWith({
      where: { id: 'comp_swan' },
      data: { facebookAdsAccessToken: 'other_login_token' },
    });
  });

  test('saveAdAccount backgroundSync answers before the backfill ends', async () => {
    let resolveSync;
    mockSyncFromFacebook.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSync = resolve; }),
    );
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
      body: { accountId: 'act_1655883795917522', name: 'swan-2', backgroundSync: true },
    };
    const res = makeRes();

    await saveAdAccount(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.sync).toEqual({ started: true });
    expect(mockSyncFromFacebook).toHaveBeenCalledTimes(1);
    expect(mockSyncFromFacebook).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ adAccountId: '1655883795917522', includeStructure: true }),
      }),
      expect.any(Object),
    );

    resolveSync();
    await new Promise((resolve) => setImmediate(resolve));
  });

  test('getAdsConnectionHealth surfaces permissions, unsaved accounts, and 0-campaign alerts', async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        id: 'acc_row_1',
        accountId: '1655883795917522',
        name: 'swan-2',
        currency: 'EGP',
        timezone: 'Africa/Cairo',
        isActive: true,
        settings: '{}',
      },
    ]);
    mockPrisma.facebookCampaign.count.mockResolvedValue(0);
    mockGetTokenPermissions.mockResolvedValue({
      success: true,
      granted: ['ads_management', 'ads_read', 'business_management', 'pages_manage_ads', 'read_insights'],
      declined: [],
      missingRequired: [],
    });
    mockGetAdAccounts.mockResolvedValue({
      success: true,
      data: [
        { id: 'act_1655883795917522', account_id: '1655883795917522', name: 'swan-2', account_status: 1, currency: 'EGP' },
        { id: 'act_1491439349474225', account_id: '1491439349474225', name: 'SWAN-1', account_status: 3, currency: 'EGP' },
      ],
    });
    mockGetBusinesses.mockResolvedValue({
      success: true,
      data: [{ id: 'bm_1', name: 'Swan BM' }],
      degradedFields: true,
    });

    const req = { user: { companyId: 'comp_swan' } };
    const res = makeRes();

    await getAdsConnectionHealth(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.businessManagers.count).toBe(1);
    expect(res.body.data.accounts.unsavedCount).toBe(1);
    expect(res.body.data.accounts.unsavedAccounts[0].accountId).toBe('act_1491439349474225');
    const codes = res.body.data.alerts.map((a) => a.code);
    expect(codes).toContain('ACTIVE_ACCOUNT_NO_CAMPAIGNS');
    expect(codes).toContain('UNSAVED_AD_ACCOUNTS');
  });

  test('FacebookAdsService.getBusinesses falls back to id,name on Meta #200 permission error', async () => {
    const RealFacebookAdsService = jest.requireActual('../../services/facebookAdsService');
    const svc = new RealFacebookAdsService('token_abc');

    mockAxiosGet
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: { error: { code: 200, message: '(#200) Requires business_management permission to manage the object' } },
        },
      })
      .mockResolvedValueOnce({
        data: { data: [{ id: 'bm_1', name: 'Swan BM' }], paging: {} },
      });

    const result = await svc.getBusinesses();
    expect(result.success).toBe(true);
    expect(result.degradedFields).toBe(true);
    expect(result.data).toEqual([{ id: 'bm_1', name: 'Swan BM' }]);
    expect(mockAxiosGet).toHaveBeenCalledTimes(2);
    expect(mockAxiosGet.mock.calls[1][1].params.fields).toBe('id,name');
  });
});
