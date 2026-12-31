const mockGetAdAccounts = jest.fn();
const mockGetAdAccount = jest.fn();
const mockRecordAudit = jest.fn();
const constructedServices = [];

jest.mock("../../services/facebookAdsService", () =>
  jest.fn().mockImplementation((token, adAccountId) => {
    constructedServices.push({ token, adAccountId });
    return {
      getAdAccounts: mockGetAdAccounts,
      getAdAccount: mockGetAdAccount,
    };
  }),
);

jest.mock("../../utils/facebookAuditLog", () => ({
  fetchUsersLookupMap: jest.fn(async () => new Map()),
  recordFacebookAuditEvent: (...args) => mockRecordAudit(...args),
}));

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  facebookAdsConnectionSource: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  facebookAdAccount: {
    findMany: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  },
  facebookPage: {
    count: jest.fn(),
  },
  $transaction: jest.fn(async (fn) => fn(mockPrisma)),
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

describe("facebookAdsController Isolated Ads Connection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    constructedServices.length = 0;
    mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([]);
    mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue(null);
    mockPrisma.facebookAdsConnectionSource.update.mockResolvedValue({});
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([]);
    mockPrisma.facebookAdAccount.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.facebookAdAccount.update.mockResolvedValue({});
    mockPrisma.facebookPage.count.mockResolvedValue(3);
    mockPrisma.company.update.mockResolvedValue({});
    mockPrisma.company.findUnique.mockResolvedValue({
      facebookAdsAccessToken: null,
      facebookUserAccessToken: null,
    });
  });

  describe("getAdsConnectionStatus", () => {
    test("returns empty connection state when nothing is connected", async () => {
      const req = { user: { companyId: "company-1" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(res.payload.connected).toBe(false);
      expect(res.payload.connectedFacebookAccountsCount).toBe(0);
      expect(res.payload.savedAdAccounts).toEqual([]);
      expect(res.payload.connectionSources).toEqual([]);
      expect(res.payload.pageConnection.connectedPagesCount).toBe(3);
      expect(res.payload.pageConnection.messengerTokensProtected).toBe(true);
    });

    test("never leaks access tokens to the client", async () => {
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        {
          id: "source-1",
          companyId: "company-1",
          facebookUserId: "fb-1",
          facebookUserName: "Owner",
          facebookUserEmail: "owner@example.com",
          accessToken: "super-secret-token",
          status: "connected",
          connectedAt: new Date(),
          lastSyncedAt: new Date(),
          lastError: null,
          adAccounts: [{ id: "acc-1" }],
        },
      ]);
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        {
          id: "acc-1",
          accountId: "112",
          name: "Swan Ads",
          currency: "EGP",
          timezone: "Africa/Cairo",
          accessToken: "super-secret-token",
          connectionSourceId: "source-1",
          isActive: true,
          connectionSource: {
            id: "source-1",
            facebookUserName: "Owner",
            facebookUserEmail: "owner@example.com",
          },
        },
      ]);
      mockGetAdAccounts.mockResolvedValue({
        success: true,
        data: [{ id: "act_112", account_id: "112" }],
      });

      const req = { user: { companyId: "company-1" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(res.payload.connected).toBe(true);
      expect(res.payload.connectionSources).toHaveLength(1);
      expect(res.payload.connectionSources[0]).toHaveProperty("hasToken", true);
      expect(JSON.stringify(res.payload)).not.toContain("super-secret-token");
      expect(JSON.stringify(res.payload)).not.toContain("accessToken");
    });

    test("reports source test failure from Meta", async () => {
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        {
          id: "source-1",
          companyId: "company-1",
          facebookUserId: "fb-1",
          facebookUserName: "Owner",
          facebookUserEmail: null,
          accessToken: "token",
          status: "connected",
          connectedAt: new Date(),
          lastSyncedAt: null,
          lastError: null,
          adAccounts: [],
        },
      ]);
      mockGetAdAccounts.mockResolvedValue({
        success: false,
        error: "Invalid OAuth access token.",
      });

      const req = { user: { companyId: "company-1" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.payload.remoteSources[0]).toEqual(
        expect.objectContaining({
          sourceId: "source-1",
          checked: true,
          ok: false,
          accountsCount: 0,
          reason: "OTHER",
        }),
      );
    });

    test("hides disconnected sources and their unlinked accounts", async () => {
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        {
          id: "source-1",
          companyId: "company-1",
          facebookUserId: "fb-1",
          facebookUserName: "Active",
          accessToken: "active-token",
          status: "connected",
          adAccounts: [{ id: "acc-1" }],
        },
        {
          id: "source-2",
          companyId: "company-1",
          facebookUserId: "fb-2",
          facebookUserName: "Gone",
          accessToken: "dead-token",
          status: "disconnected",
          adAccounts: [],
        },
      ]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "company-token",
        facebookUserAccessToken: null,
      });
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        {
          id: "acc-1",
          accountId: "111",
          name: "Linked by source",
          accessToken: "active-token",
          connectionSourceId: "source-1",
          connectionSource: { id: "source-1", facebookUserName: "Active" },
          isActive: true,
        },
        {
          id: "acc-2",
          accountId: "222",
          name: "Linked by company token",
          accessToken: "company-token",
          connectionSourceId: "source-2",
          connectionSource: { id: "source-2", facebookUserName: "Gone" },
          isActive: false,
        },
        {
          id: "acc-3",
          accountId: "333",
          name: "Orphan of disconnected login",
          accessToken: "dead-token",
          connectionSourceId: "source-2",
          connectionSource: { id: "source-2", facebookUserName: "Gone" },
          isActive: false,
        },
      ]);
      mockGetAdAccounts.mockResolvedValue({ success: true, data: [] });

      const req = { user: { companyId: "company-1", role: "OWNER" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.connectionSources.map((s) => s.id)).toEqual(["source-1"]);
      expect(res.payload.connectedFacebookAccountsCount).toBe(1);
      expect(res.payload.remoteSources.map((s) => s.sourceId)).toEqual(["source-1"]);
      expect(res.payload.savedAdAccounts.map((a) => a.accountId)).toEqual(["111", "222"]);
      expect(res.payload.canManage).toBe(true);
    });

    test("activeAdAccount is null when several visible accounts are active", async () => {
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        {
          id: "acc-1",
          accountId: "111",
          name: "First",
          accessToken: "token",
          connectionSourceId: null,
          connectionSource: null,
          isActive: true,
          settings: "{}",
        },
        {
          id: "acc-2",
          accountId: "222",
          name: "Second",
          accessToken: "token",
          connectionSourceId: null,
          connectionSource: null,
          isActive: true,
          settings: "{}",
        },
      ]);

      const req = { user: { companyId: "company-1", role: "OWNER" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.activeAdAccount).toBeNull();
      expect(res.payload.canManage).toBe(true);
    });

    test("requires a company id", async () => {
      const req = { user: {} };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.payload.success).toBe(false);
    });

    test("keeps System User synced ad accounts visible and checks System User health when old OAuth source is disconnected or failing", async () => {
      process.env.DATA_ENCRYPTION_KEY = "test-data-encryption-key";
      const { encryptField } = require("../../utils/fieldEncryption");
      const suService = require("../../services/facebookSystemUserTokenService");
      suService.invalidateSystemUserTokenCache();

      mockPrisma.$executeRawUnsafe = jest.fn().mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe = jest.fn(async (sql) => {
        if (sql.includes("IS NULL")) return [];
        return [
          {
            id: "su-tok-1",
            companyId: "company-1",
            scope: "TENANT",
            label: "Standalone SU",
            tokenEncrypted: encryptField("EAAsystemUserAdsSecret9999"),
            tokenLast4: "9999",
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
      mockPrisma.facebookApp = {
        findMany: jest.fn(async () => [
          { key: "primary", appId: "111", appSecretRef: "MISSING_SECRET_1", isActive: false },
          { key: "growth", appId: "222", appSecretRef: "MISSING_SECRET_2", isActive: false },
        ]),
      };

      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        {
          id: "source-old",
          companyId: "company-1",
          facebookUserId: "fb-old",
          facebookUserName: "Old OAuth",
          accessToken: null,
          status: "disconnected",
          adAccounts: [],
        },
      ]);
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        {
          id: "acc-su-1",
          accountId: "555001",
          name: "System User Account",
          currency: "EGP",
          timezone: "Africa/Cairo",
          accessToken: null,
          connectionSourceId: null,
          connectionSource: null,
          isActive: true,
          settings: JSON.stringify({
            accountStatus: "1",
            syncSource: "system_user",
            systemUserAppKey: "standalone",
          }),
        },
      ]);
      mockGetAdAccounts.mockResolvedValue({
        success: true,
        data: [{ id: "act_555001", account_id: "555001" }],
      });

      const req = { user: { companyId: "company-1", role: "OWNER" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      delete mockPrisma.$queryRawUnsafe;
      delete mockPrisma.$executeRawUnsafe;
      delete mockPrisma.facebookApp;
      suService.invalidateSystemUserTokenCache();

      expect(res.statusCode).toBe(200);
      expect(res.payload.connected).toBe(true);
      expect(res.payload.systemUserConnected).toBe(true);
      expect(res.payload.systemUser).toEqual(
        expect.objectContaining({
          connected: true,
          source: "TENANT",
          mode: "PRIMARY",
          appKey: "standalone",
          tokenLast4: "9999",
          ok: true,
          accountsCount: 1,
        }),
      );
      expect(res.payload.appsContext.hasConfiguredApps).toBe(false);
      expect(res.payload.remote.ok).toBe(true);
      expect(res.payload.savedAdAccounts).toHaveLength(1);
      expect(res.payload.savedAdAccounts[0].tokenSource).toBe("system_user");
      expect(JSON.stringify(res.payload)).not.toContain("EAAsystemUserAdsSecret9999");
    });

    test("checks health across multiple active BM System User Tokens and exposes token ownership on saved accounts", async () => {
      process.env.DATA_ENCRYPTION_KEY = "test-data-encryption-key";
      const { encryptField } = require("../../utils/fieldEncryption");
      const suService = require("../../services/facebookSystemUserTokenService");
      suService.invalidateSystemUserTokenCache();

      mockPrisma.$executeRawUnsafe = jest.fn().mockResolvedValue(1);
      mockPrisma.$queryRawUnsafe = jest.fn(async (sql) => {
        if (sql.includes("IS NULL")) return [];
        return [
          {
            id: "su-bm-1",
            companyId: "company-1",
            scope: "TENANT",
            label: "BM مصر",
            tokenEncrypted: encryptField("EAAbm1SecretToken1111"),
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
            id: "su-bm-2",
            companyId: "company-1",
            scope: "TENANT",
            label: "BM الخليج",
            tokenEncrypted: encryptField("EAAbm2SecretToken2222"),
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
      mockPrisma.facebookApp = { findMany: jest.fn(async () => []) };
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([]);
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        {
          id: "acc-1",
          accountId: "111001",
          name: "حساب مصر",
          currency: "EGP",
          timezone: "Africa/Cairo",
          accessToken: null,
          connectionSourceId: null,
          connectionSource: null,
          isActive: true,
          settings: JSON.stringify({
            accountStatus: "1",
            syncSource: "system_user",
            systemUserTokenId: "su-bm-1",
            systemUserLabel: "BM مصر",
            systemUserTokenLast4: "1111",
            systemUserAppKey: "standalone",
          }),
        },
        {
          id: "acc-2",
          accountId: "222002",
          name: "حساب الخليج",
          currency: "SAR",
          timezone: "Asia/Riyadh",
          accessToken: null,
          connectionSourceId: null,
          connectionSource: null,
          isActive: false,
          settings: JSON.stringify({
            accountStatus: "1",
            syncSource: "system_user",
            systemUserTokenId: "su-bm-2",
            systemUserLabel: "BM الخليج",
            systemUserTokenLast4: "2222",
            systemUserAppKey: "standalone",
          }),
        },
      ]);
      let idx = 0;
      mockGetAdAccounts.mockImplementation(async () => {
        idx += 1;
        return {
          success: true,
          data: idx === 1 ? [{ id: "act_111001" }] : [{ id: "act_222002" }, { id: "act_222003" }],
        };
      });

      const req = { user: { companyId: "company-1", role: "OWNER" } };
      const res = createResponseMock();

      await facebookAdsController.getAdsConnectionStatus(req, res);

      delete mockPrisma.$queryRawUnsafe;
      delete mockPrisma.$executeRawUnsafe;
      delete mockPrisma.facebookApp;
      suService.invalidateSystemUserTokenCache();

      expect(res.statusCode).toBe(200);
      expect(res.payload.systemUser.tokensCount).toBe(2);
      expect(res.payload.systemUser.accountsCount).toBe(3);
      expect(res.payload.systemUserTokensHealth).toHaveLength(2);
      expect(res.payload.systemUserTokensHealth[0]).toEqual(
        expect.objectContaining({ tokenId: "su-bm-1", label: "BM مصر", ok: true, accountsCount: 1 }),
      );
      expect(res.payload.systemUserTokensHealth[1]).toEqual(
        expect.objectContaining({ tokenId: "su-bm-2", label: "BM الخليج", ok: true, accountsCount: 2 }),
      );
      expect(res.payload.savedAdAccounts[0]).toEqual(
        expect.objectContaining({
          systemUserTokenId: "su-bm-1",
          systemUserLabel: "BM مصر",
          systemUserTokenLast4: "1111",
        }),
      );
      expect(res.payload.savedAdAccounts[1]).toEqual(
        expect.objectContaining({
          systemUserTokenId: "su-bm-2",
          systemUserLabel: "BM الخليج",
          systemUserTokenLast4: "2222",
        }),
      );
      expect(JSON.stringify(res.payload)).not.toContain("EAAbm1SecretToken1111");
      expect(JSON.stringify(res.payload)).not.toContain("EAAbm2SecretToken2222");
    });
  });

  describe("disconnectAdsConnectionSource", () => {
    const axios = require("axios");

    test("disconnects without revoking at Meta and clears account tokens", async () => {
      const deleteSpy = jest.spyOn(axios, "delete");
      mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue({
        id: "source-1",
        companyId: "company-1",
        status: "connected",
        accessToken: "source-token",
        facebookUserName: "Owner",
      });
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        { accountId: "act_112" },
      ]);
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "source-token",
      });

      const req = {
        user: { companyId: "company-1" },
        params: { sourceId: "source-1" },
      };
      const res = createResponseMock();

      await facebookAdsController.disconnectAdsConnectionSource(req, res);

      expect(deleteSpy).not.toHaveBeenCalled();
      deleteSpy.mockRestore();
      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(mockPrisma.facebookAdAccount.updateMany).toHaveBeenCalledWith({
        where: {
          companyId: "company-1",
          OR: [
            { connectionSourceId: "source-1" },
            { connectionSourceId: null, accessToken: "source-token" },
          ],
        },
        data: { connectionSourceId: null, isActive: false, accessToken: null },
      });
      expect(mockPrisma.facebookAdsConnectionSource.update).toHaveBeenCalledWith({
        where: { id: "source-1" },
        data: expect.objectContaining({
          status: "disconnected",
          accessToken: null,
          lastError: "disconnected by owner",
          metadata: JSON.stringify({ activeAdAccountId: "112" }),
        }),
      });
      expect(mockPrisma.facebookAdAccount.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: "company-1", connectionSourceId: "source-1", isActive: true },
        }),
      );
    });

    test("keeps the company token when it belongs to a remaining source", async () => {
      mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue({
        id: "source-1",
        companyId: "company-1",
        status: "connected",
        accessToken: "source-token",
      });
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([]);
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        { accessToken: "next-token" },
        { accessToken: "other-token" },
      ]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "other-token",
      });

      const req = {
        user: { companyId: "company-1" },
        params: { sourceId: "source-1" },
      };
      const res = createResponseMock();

      await facebookAdsController.disconnectAdsConnectionSource(req, res);

      expect(res.statusCode).toBe(200);
      expect(mockPrisma.company.update).not.toHaveBeenCalled();
      expect(mockPrisma.facebookAdsConnectionSource.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ metadata: null }),
        }),
      );
    });

    test("moves the company token to the next remaining source or null", async () => {
      mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue({
        id: "source-1",
        companyId: "company-1",
        status: "connected",
        accessToken: "source-token",
      });
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([]);
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([
        { accessToken: "next-token" },
      ]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "source-token",
      });

      await facebookAdsController.disconnectAdsConnectionSource(
        { user: { companyId: "company-1" }, params: { sourceId: "source-1" } },
        createResponseMock(),
      );

      expect(mockPrisma.company.update).toHaveBeenCalledWith({
        where: { id: "company-1" },
        data: { facebookAdsAccessToken: "next-token" },
      });

      mockPrisma.company.update.mockClear();
      mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "source-token",
      });

      await facebookAdsController.disconnectAdsConnectionSource(
        { user: { companyId: "company-1" }, params: { sourceId: "source-1" } },
        createResponseMock(),
      );

      expect(mockPrisma.company.update).toHaveBeenCalledWith({
        where: { id: "company-1" },
        data: { facebookAdsAccessToken: null },
      });
    });

    test("a second click on a disconnected source writes nothing", async () => {
      mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue({
        id: "source-1",
        companyId: "company-1",
        status: "disconnected",
        accessToken: null,
        metadata: '{"activeAdAccountId":"112"}',
      });
      const res = createResponseMock();

      await facebookAdsController.disconnectAdsConnectionSource(
        { user: { companyId: "company-1" }, params: { sourceId: "source-1" } },
        res,
      );

      expect(res.payload.success).toBe(true);
      expect(mockPrisma.facebookAdsConnectionSource.update).not.toHaveBeenCalled();
      expect(mockPrisma.facebookAdAccount.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.company.update).not.toHaveBeenCalled();
    });

    test("404 when the source does not belong to the company", async () => {
      mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue(null);

      const req = {
        user: { companyId: "company-1" },
        params: { sourceId: "missing" },
      };
      const res = createResponseMock();

      await facebookAdsController.disconnectAdsConnectionSource(req, res);

      expect(res.statusCode).toBe(404);
      expect(res.payload.success).toBe(false);
    });
  });

  describe("setPrimaryAdsConnectionSource", () => {
    const source = {
      id: "source-1",
      companyId: "company-1",
      facebookUserId: "fb-1",
      facebookUserName: "Owner",
      facebookUserEmail: "owner@example.com",
      status: "connected",
      accessToken: "source-token",
    };
    const activeAccount = {
      id: "acc-row-1",
      accountId: "112",
      connectionSourceId: "other-source",
    };

    beforeEach(() => {
      mockPrisma.facebookAdsConnectionSource.findFirst.mockImplementation(
        async ({ where }) => (where.id === "source-1" ? source : null),
      );
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([activeAccount]);
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "old-token",
      });
    });

    test("relinks the active account when this login can read it", async () => {
      mockGetAdAccount.mockResolvedValue({ success: true, data: { id: "act_112" } });

      const res = createResponseMock();
      await facebookAdsController.setPrimaryAdsConnectionSource(
        { user: { companyId: "company-1", id: "user-1" }, params: { sourceId: "source-1" } },
        res,
      );

      expect(res.statusCode).toBe(200);
      expect(mockGetAdAccount).toHaveBeenCalledWith("112");
      expect(mockPrisma.facebookAdAccount.update).toHaveBeenCalledWith({
        where: { id: "acc-row-1" },
        data: { connectionSourceId: "source-1", accessToken: "source-token" },
      });
      expect(mockPrisma.company.update).toHaveBeenCalledWith({
        where: { id: "company-1" },
        data: { facebookAdsAccessToken: "source-token" },
      });
    });

    test("deactivates the active account on NO_PERMISSION", async () => {
      mockGetAdAccount.mockResolvedValue({
        success: false,
        error: "(#200) Permissions error",
        errorBody: { error: { code: 200, message: "(#200) Permissions error" } },
      });

      const res = createResponseMock();
      await facebookAdsController.setPrimaryAdsConnectionSource(
        { user: { companyId: "company-1", id: "user-1" }, params: { sourceId: "source-1" } },
        res,
      );

      expect(res.statusCode).toBe(200);
      expect(mockPrisma.facebookAdAccount.update).toHaveBeenCalledWith({
        where: { id: "acc-row-1" },
        data: { isActive: false },
      });
    });

    test("answers 502 and changes nothing on any other Meta failure", async () => {
      mockGetAdAccount.mockResolvedValue({
        success: false,
        error: "Meta unavailable",
        errorBody: { error: { code: 1, message: "Meta unavailable" } },
      });

      const res = createResponseMock();
      await facebookAdsController.setPrimaryAdsConnectionSource(
        { user: { companyId: "company-1", id: "user-1" }, params: { sourceId: "source-1" } },
        res,
      );

      expect(res.statusCode).toBe(502);
      expect(res.payload).toEqual({
        success: false,
        error: "META_UNAVAILABLE",
        message: "Meta لا ترد الآن. حاول بعد قليل.",
      });
      expect(mockPrisma.facebookAdAccount.update).not.toHaveBeenCalled();
      expect(mockPrisma.company.update).not.toHaveBeenCalled();
      expect(mockRecordAudit).not.toHaveBeenCalled();
    });
  });

  describe("collectAdsConnectionHealth", () => {
    test("surfaces OPTIONAL_PERMISSIONS_DECLINED when catalog_management is declined", async () => {
      mockPrisma.company.findUnique.mockResolvedValue({
        facebookAdsAccessToken: "ads-token",
        facebookUserAccessToken: null,
      });
      mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
        { id: "acc-1", accountId: "112", name: "Swan Ads", isActive: true, settings: "{}" },
      ]);
      mockGetAdAccounts.mockResolvedValue({
        success: true,
        data: [{ id: "act_112", account_id: "112", account_status: 1 }],
      });

      const originalImpl = require("../../services/facebookAdsService").getMockImplementation();
      require("../../services/facebookAdsService").mockImplementationOnce((token, adAccountId) => ({
        getAdAccounts: mockGetAdAccounts,
        getAdAccount: mockGetAdAccount,
        getTokenPermissions: jest.fn(async () => ({
          success: true,
          granted: ["ads_management", "ads_read", "business_management", "pages_manage_ads", "read_insights"],
          declined: ["catalog_management", "leads_retrieval"],
          missingRequired: [],
        })),
        getBusinesses: jest.fn(async () => ({ success: true, data: [] })),
      }));

      const health = await facebookAdsController.collectAdsConnectionHealth("company-1");
      expect(health.connected).toBe(true);
      expect(health.permissions.ok).toBe(true);
      expect(health.permissions.declined).toContain("catalog_management");
      const optAlert = health.alerts.find((a) => a.code === "OPTIONAL_PERMISSIONS_DECLINED");
      expect(optAlert).toBeDefined();
      expect(optAlert.reauthPath).toBe("/advertising/facebook-ads/connection");
      expect(optAlert.declinedPermissions).toEqual(["catalog_management", "leads_retrieval"]);
      if (originalImpl) {
        require("../../services/facebookAdsService").mockImplementation(originalImpl);
      }
    });
  });
});
