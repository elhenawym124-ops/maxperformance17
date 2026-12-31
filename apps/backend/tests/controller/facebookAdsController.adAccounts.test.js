const mockGetAdAccounts = jest.fn();
const mockGetAdAccount = jest.fn().mockResolvedValue({ success: true, data: {} });
const mockCreateAsyncReport = jest.fn();
const constructedServices = [];

jest.mock("../../services/facebookAdsService", () =>
  jest.fn().mockImplementation((token, adAccountId) => {
    constructedServices.push({ token, adAccountId });
    return {
      getAdAccounts: mockGetAdAccounts,
      getAdAccount: mockGetAdAccount,
      createAsyncReport: mockCreateAsyncReport,
    };
  }),
);

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
  },
  facebookAdAccount: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  facebookAdset: {
    findFirst: jest.fn(),
  },
  facebookAd: {
    findMany: jest.fn(),
  },
  facebookCampaign: {
    findFirst: jest.fn(),
  },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

const facebookAdsController = require("../../controller/facebookAdsController");

function createResponseMock() {
  return {
    statusCode: 200,
    payload: null,
    status: jest.fn(function setStatus(code) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function setJson(payload) {
      this.payload = payload;
      return this;
    }),
  };
}

describe("facebookAdsController Ad Account context", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    constructedServices.length = 0;
    mockPrisma.company.findUnique.mockResolvedValue({
      facebookAdsAccessToken: "ads-token",
      facebookUserAccessToken: null,
    });
  });

  test("returns billing health without exposing funding source details", async () => {
    mockGetAdAccounts.mockResolvedValue({
      success: true,
      data: [
        {
          id: "act_1120545302307751",
          account_id: "1120545302307751",
          name: "swan",
          currency: "EGP",
          account_status: 1,
          amount_spent: "27640466",
          balance: "0",
          spend_cap: "50000000",
          funding_source: "123456789",
          funding_source_details: {
            id: "123456789",
            type: "CREDIT_CARD",
            display_string: "Visa ending in 4242",
          },
          business: {
            id: "1812162589296555",
            name: "Swan Business",
          },
        },
      ],
    });
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        accountId: "1120545302307751",
        isActive: true,
      },
    ]);

    const req = { user: { companyId: "company-1" } };
    const res = createResponseMock();

    await facebookAdsController.getAdAccounts(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(res.payload.data[0]).toEqual(
      expect.objectContaining({
        account_id: "1120545302307751",
        isActive: true,
        business: {
          id: "1812162589296555",
          name: "Swan Business",
        },
        billingHealth: expect.objectContaining({
          accountStatusLabel: "نشط",
          hasFundingSource: true,
          amountSpent: 276404.66,
          spendCap: 500000,
          capLeft: 223595.34,
        }),
      }),
    );
    expect(res.payload.data[0]).not.toHaveProperty("funding_source");
    expect(res.payload.data[0]).not.toHaveProperty("funding_source_details");
  });

  test("falls back to saved ad accounts when Meta returns no accounts", async () => {
    mockGetAdAccounts.mockResolvedValue({
      success: true,
      data: [],
    });
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        id: "local-swan",
        accountId: "1120545302307751",
        name: "swan",
        currency: "EGP",
        timezone: "Africa/Cairo",
        isActive: true,
      },
    ]);

    const req = { user: { companyId: "company-1" } };
    const res = createResponseMock();

    await facebookAdsController.getAdAccounts(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(res.payload.data).toHaveLength(1);
    expect(res.payload.data[0]).toEqual(
      expect.objectContaining({
        id: "act_1120545302307751",
        account_id: "1120545302307751",
        name: "swan",
        isSaved: true,
        isActive: true,
        source: "local",
        billingHealth: expect.objectContaining({
          currency: "EGP",
          warnings: expect.arrayContaining([
            expect.objectContaining({
              code: "REMOTE_ACCOUNT_NOT_RETURNED",
            }),
          ]),
        }),
      }),
    );
  });

  test("creates async reports on the requested ad account instead of the silent active fallback", async () => {
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue({
      id: "local-swan",
      accountId: "1120545302307751",
      isActive: true,
    });
    mockCreateAsyncReport.mockResolvedValue({
      success: true,
      reportRunId: "report-run-1",
    });

    const req = {
      user: { companyId: "company-1" },
      query: {},
      body: {
        adAccountId: "1120545302307751",
        level: "campaign",
        fields: ["spend"],
      },
    };
    const res = createResponseMock();

    await facebookAdsController.createAsyncReport(req, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.facebookAdAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: "company-1",
          OR: expect.arrayContaining([
            { accountId: "1120545302307751" },
            { accountId: "act_1120545302307751" },
          ]),
        }),
      }),
    );
    expect(constructedServices[0]).toEqual({
      token: "ads-token",
      adAccountId: "1120545302307751",
    });
    expect(mockCreateAsyncReport).toHaveBeenCalledWith(
      expect.objectContaining({
        adAccountId: "1120545302307751",
        level: "campaign",
      }),
    );
    expect(res.payload.data.reportRunId).toBe("report-run-1");
  });

  test("returns ads with the correct Prisma insight relation", async () => {
    mockPrisma.facebookAdset.findFirst.mockResolvedValue({
      id: "adset-1",
      facebookCampaign: {
        companyId: "company-1",
      },
    });
    mockPrisma.facebookAd.findMany.mockResolvedValue([
      {
        id: "ad-1",
        name: "Chunky Sneaker Creative",
        facebookAdInsights: [],
      },
    ]);

    const req = {
      user: { companyId: "company-1" },
      params: { adSetId: "adset-1" },
    };
    const res = createResponseMock();

    await facebookAdsController.getAds(req, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.facebookAd.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { adSetId: "adset-1" },
        include: {
          facebookAdInsights: {
            take: 7,
            orderBy: { date: "desc" },
          },
        },
      }),
    );
    expect(res.payload.data).toHaveLength(1);
  });

  test("returns campaign details without requiring report date range variables", async () => {
    const campaign = {
      id: "campaign-1",
      companyId: "company-1",
      name: "Swan synced campaign",
      objective: "OUTCOME_SALES",
      status: "ACTIVE",
      budgetType: "DAILY",
      budgetAmount: 100,
      settings: JSON.stringify({
        meta: {
          accountId: "1120545302307751",
          effectiveStatus: "ACTIVE",
        },
      }),
      facebookAdsets: [
        {
          id: "adset-1",
          facebookAds: [
            {
              id: "ad-1",
              facebookAdInsights: [],
            },
          ],
        },
      ],
      facebookAdAccount: {
        accountId: "1120545302307751",
        name: "swan",
      },
    };
    mockPrisma.facebookCampaign.findFirst.mockResolvedValue(campaign);

    const req = {
      user: { companyId: "company-1" },
      params: { id: "campaign-1" },
    };
    const res = createResponseMock();

    await facebookAdsController.getCampaign(req, res);

    expect(res.statusCode).toBe(200);
    expect(mockPrisma.facebookCampaign.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          facebookAdsets: expect.objectContaining({
            include: expect.objectContaining({
              facebookAds: {
                include: {
                  facebookAdInsights: {
                    take: 30,
                    orderBy: { date: "desc" },
                  },
                },
              },
            }),
          }),
        }),
      }),
    );
    expect(res.payload.data.metaAccountId).toBe("1120545302307751");
  });

  test("multi-BM: aggregates live ad accounts from 2 System User Tokens, routes per-account token, and never writes raw SU token on saveAdAccount", async () => {
    process.env.DATA_ENCRYPTION_KEY = "test-data-encryption-key";
    const { encryptField } = require("../../utils/fieldEncryption");
    const suService = require("../../services/facebookSystemUserTokenService");
    const { getCompanyAdsAccessToken } = require("../../controller/facebookAds/_shared/tokens");
    const { getOrCreateAdAccount } = require("../../controller/facebookAds/_shared/accountHelpers");
    suService.invalidateSystemUserTokenCache();

    mockPrisma.$executeRawUnsafe = jest.fn().mockResolvedValue(1);
    mockPrisma.$queryRawUnsafe = jest.fn(async (sql) => {
      if (sql.includes("IS NULL")) return [];
      return [
        {
          id: "tok-bm-1",
          companyId: "company-1",
          scope: "TENANT",
          label: "BM مصر",
          tokenEncrypted: encryptField("EAAbmEgyptSecret1111"),
          tokenLast4: "1111",
          businessId: null,
          appId: null,
          appKey: "standalone",
          scopes: JSON.stringify(["ads_management", "ads_read"]),
          mode: "PRIMARY",
          isActive: true,
          priority: 100,
          updatedAt: new Date().toISOString(),
        },
        {
          id: "tok-bm-2",
          companyId: "company-1",
          scope: "TENANT",
          label: "BM الخليج",
          tokenEncrypted: encryptField("EAAbmGulfSecret2222"),
          tokenLast4: "2222",
          businessId: null,
          appId: null,
          appKey: "standalone",
          scopes: JSON.stringify(["ads_management", "ads_read"]),
          mode: "PRIMARY",
          isActive: true,
          priority: 100,
          updatedAt: new Date().toISOString(),
        },
      ];
    });
    mockPrisma.company.findUnique.mockResolvedValue({
      facebookAdsAccessToken: null,
      facebookUserAccessToken: null,
    });
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        id: "db-acc-1",
        accountId: "100111",
        name: "Egypt Ads",
        currency: "EGP",
        isActive: true,
        accessToken: null,
        settings: JSON.stringify({
          syncSource: "system_user",
          systemUserTokenId: "tok-bm-1",
          systemUserLabel: "BM مصر",
          systemUserTokenLast4: "1111",
        }),
      },
      {
        id: "db-acc-2",
        accountId: "200222",
        name: "Gulf Ads",
        currency: "SAR",
        isActive: false,
        accessToken: null,
        settings: JSON.stringify({
          syncSource: "system_user",
          systemUserTokenId: "tok-bm-2",
          systemUserLabel: "BM الخليج",
          systemUserTokenLast4: "2222",
        }),
      },
    ]);

    // 1) getAdAccounts aggregates across BOTH BM tokens
    let callIdx = 0;
    mockGetAdAccounts.mockImplementation(async () => {
      callIdx += 1;
      if (callIdx === 1) {
        return {
          success: true,
          data: [{ id: "act_100111", account_id: "100111", name: "Egypt Ads", currency: "EGP", account_status: 1 }],
        };
      }
      return {
        success: true,
        data: [{ id: "act_200222", account_id: "200222", name: "Gulf Ads", currency: "SAR", account_status: 1 }],
      };
    });

    const req = { user: { companyId: "company-1" }, query: { refresh: "true" } };
    const res = createResponseMock();
    await facebookAdsController.getAdAccounts(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.data).toHaveLength(2);
    expect(res.payload.data.map((a) => a.account_id)).toEqual(["100111", "200222"]);
    expect(res.payload.data[0].systemUserTokenId).toBe("tok-bm-1");
    expect(res.payload.data[0].systemUserLabel).toBe("BM مصر");
    expect(res.payload.data[1].systemUserTokenId).toBe("tok-bm-2");
    expect(res.payload.data[1].systemUserLabel).toBe("BM الخليج");
    expect(JSON.stringify(res.payload)).not.toContain("EAAbmEgyptSecret1111");
    expect(JSON.stringify(res.payload)).not.toContain("EAAbmGulfSecret2222");

    // 2) getCompanyAdsAccessToken routes Account A -> BM1 token and Account B -> BM2 token
    mockPrisma.facebookAdAccount.findFirst.mockImplementation(async ({ where }) => {
      const orClauses = where?.OR || [];
      const matchesAcc2 = orClauses.some(
        (c) => c.id === "db-acc-2" || c.accountId?.in?.includes("200222"),
      );
      if (matchesAcc2) {
        return {
          id: "db-acc-2",
          accountId: "200222",
          accessToken: null,
          settings: JSON.stringify({ syncSource: "system_user", systemUserTokenId: "tok-bm-2" }),
          connectionSource: null,
        };
      }
      return {
        id: "db-acc-1",
        accountId: "100111",
        accessToken: null,
        settings: JSON.stringify({ syncSource: "system_user", systemUserTokenId: "tok-bm-1" }),
        connectionSource: null,
      };
    });

    expect(await getCompanyAdsAccessToken("company-1", "100111")).toBe("EAAbmEgyptSecret1111");
    expect(await getCompanyAdsAccessToken("company-1", "act_200222")).toBe("EAAbmGulfSecret2222");
    expect(await getCompanyAdsAccessToken("company-1", "db-acc-2")).toBe("EAAbmGulfSecret2222");

    // 3) getOrCreateAdAccount for non-default Account B does NOT flip isActive globally
    mockPrisma.facebookAdAccount.updateMany = jest.fn();
    mockPrisma.facebookAdAccount.update = jest.fn();
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValueOnce({
      id: "db-acc-2",
      accountId: "200222",
      isActive: false,
      settings: "{}",
    });
    const resolvedAccountB = await getOrCreateAdAccount("company-1", "EAAbmGulfSecret2222", "200222");
    expect(resolvedAccountB.accountId).toBe("200222");
    expect(mockPrisma.facebookAdAccount.updateMany).not.toHaveBeenCalled();

    // 4) saveAdAccount for a brand-new System-User account keeps accessToken: null
    let capturedUpsert = null;
    mockPrisma.$transaction = jest.fn(async (cb) =>
      cb({
        facebookAdAccount: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          upsert: jest.fn(async (args) => {
            capturedUpsert = args;
            return { id: "db-acc-3", accountId: "300333", name: "New Gulf Ads", currency: "SAR", isActive: true };
          }),
        },
      }),
    );
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);

    const saveReq = {
      user: { companyId: "company-1" },
      body: {
        accountId: "act_300333",
        name: "New Gulf Ads",
        currency: "SAR",
        systemUserTokenId: "tok-bm-2",
      },
    };
    const saveRes = createResponseMock();
    await facebookAdsController.saveAdAccount(saveReq, saveRes);

    expect(saveRes.statusCode).toBe(200);
    expect(capturedUpsert.create.accessToken).toBeNull();
    expect(capturedUpsert.update.accessToken).toBeNull();
    expect(JSON.parse(capturedUpsert.create.settings)).toEqual(
      expect.objectContaining({
        syncSource: "system_user",
        systemUserTokenId: "tok-bm-2",
        systemUserLabel: "BM الخليج",
        systemUserTokenLast4: "2222",
      }),
    );

    delete mockPrisma.$queryRawUnsafe;
    delete mockPrisma.$executeRawUnsafe;
    delete mockPrisma.$transaction;
    delete mockPrisma.facebookAdAccount.updateMany;
    delete mockPrisma.facebookAdAccount.update;
    suService.invalidateSystemUserTokenCache();
  });
});
