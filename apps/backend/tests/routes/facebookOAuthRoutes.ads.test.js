const express = require("express");
const request = require("supertest");

let mockAuthUser = { id: "user-1", companyId: "company-1", role: "OWNER" };
const mockAxiosGet = jest.fn();
const mockPrisma = {
  user: {
    findUnique: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  facebookAdsConnectionSource: {
    upsert: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
  facebookAdAccount: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  activityLog: {
    create: jest.fn(),
  },
};

jest.mock("axios", () => ({
  get: (...args) => mockAxiosGet(...args),
}));

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock("../../utils/verifyToken", () => ({
  authenticateToken: (req, res, next) => {
    if (!mockAuthUser) {
      return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
    }
    req.user = mockAuthUser;
    return next();
  },
  requireRole: (roles) => (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions', code: 'INSUFFICIENT_PERMISSIONS' });
    }
    return next();
  },
  requireSuperAdmin: (req, res, next) => {
    if (!req.user || req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  },
  requireCompanyAccess: (req, res, next) => next(),
  optionalAuth: (req, res, next) => next(),
}));

jest.mock("../../middleware/superAdminMiddleware", () => ({
  authenticateToken: (_req, _res, next) => next(),
  requireSuperAdmin: (_req, _res, next) => next(),
}));

const facebookOAuthRoutes = require("../../routes/facebookOAuthRoutes");

describe("facebookOAuthRoutes ads OAuth", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = { id: "user-1", companyId: "company-1", role: "OWNER" };
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      role: "OWNER",
      companyId: "company-1",
      isActive: true,
      userCompanies: [],
    });
    mockPrisma.company.findUnique.mockResolvedValue({
      id: "company-1",
      facebookAdsAccessToken: null,
    });
    mockPrisma.company.update.mockResolvedValue({});
    mockPrisma.facebookAdsConnectionSource.upsert.mockResolvedValue({
      id: "source-1",
      companyId: "company-1",
      facebookUserId: "fb-user-1",
      facebookUserName: "Owner One",
      facebookUserEmail: "owner@example.com",
      accessToken: "ads-token",
      status: "connected",
    });
    mockPrisma.facebookAdsConnectionSource.update.mockResolvedValue({});
    mockPrisma.facebookAdsConnectionSource.findUnique.mockResolvedValue(null);
    mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue(null);
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([]);
    mockPrisma.facebookAdAccount.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.facebookAdAccount.upsert.mockResolvedValue({
      id: "ad-account-1",
      accountId: "112",
    });
    mockPrisma.activityLog.create.mockResolvedValue({ id: "audit-1" });
    app = express();
    app.use("/facebook-oauth", facebookOAuthRoutes);
  });

  const decodeSignedStatePayload = (state) => {
    const [encodedPayload, signature] = state.split(".");
    const base64 = encodedPayload
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(
        encodedPayload.length + ((4 - (encodedPayload.length % 4)) % 4),
        "=",
      );

    return {
      payload: JSON.parse(Buffer.from(base64, "base64").toString("utf8")),
      signature,
    };
  };

  test("creates an ads OAuth URL that returns to the isolated ads connection page", async () => {
    const response = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({
        companyId: "company-1",
        returnOrigin: "https://maxp.online",
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const authUrl = new URL(response.body.authUrl);
    expect(authUrl.pathname).toMatch(/\/dialog\/oauth$/);
    expect(authUrl.searchParams.get("scope")).toContain("ads_management");
    expect(authUrl.searchParams.get("redirect_uri")).toContain(
      "/api/v1/facebook-oauth/callback",
    );

    const { payload, signature } = decodeSignedStatePayload(
      authUrl.searchParams.get("state"),
    );
    expect(signature).toBeTruthy();
    expect(payload).toEqual(
      expect.objectContaining({
        cid: "company-1",
        uid: "user-1",
        type: "ads",
        returnOrigin: "https://maxp.online",
      }),
    );
  });

  test("blocks non-manager users from starting ads OAuth", async () => {
    mockAuthUser = { id: "agent-1", companyId: "company-1", role: "AGENT" };

    const response = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({
        companyId: "company-1",
        returnOrigin: "https://maxp.online",
      });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("INSUFFICIENT_PERMISSIONS");
  });

  test("rejects forged unsigned ads callback state before token exchange", async () => {
    const forgedState = Buffer.from(
      `company-1|user-1|${Date.now()}|abc123|ads|https://maxp.online`,
    ).toString("base64");

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({
        code: "oauth-code",
        state: forgedState,
      });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("/advertising/facebook-ads/connection");
    expect(response.headers.location).toContain("error=invalid_state");
  });

  test("stores ads OAuth as a Facebook account source and syncs ad accounts", async () => {
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({
        companyId: "company-1",
        returnOrigin: "https://maxp.online",
      });
    const authUrl = new URL(authorizeResponse.body.authUrl);
    const state = authUrl.searchParams.get("state");

    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) {
        return { data: { access_token: "ads-token", expires_in: 3600 } };
      }

      if (url.includes("/me/adaccounts")) {
        return {
          data: {
            data: [
              {
                id: "act_112",
                account_id: "112",
                name: "Swan Ads",
                currency: "EGP",
                timezone_name: "Africa/Cairo",
              },
            ],
          },
        };
      }

      if (url.endsWith("/me")) {
        return {
          data: {
            id: "fb-user-1",
            name: "Owner One",
            email: "owner@example.com",
          },
        };
      }

      throw new Error(`Unexpected axios URL: ${url}`);
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({
        code: "oauth-code",
        state,
      });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("/advertising/facebook-ads/connection");
    expect(response.headers.location).toContain("success=ads_connected");
    expect(response.headers.location).toContain("sourceId=source-1");
    expect(mockPrisma.company.update).toHaveBeenCalledWith({
      where: { id: "company-1" },
      data: {
        facebookAdsAccessToken: "ads-token",
        facebookAppKey: "primary",
        fbAppKey: "primary",
      },
    });
    expect(mockPrisma.facebookAdsConnectionSource.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId_facebookUserId: {
            companyId: "company-1",
            facebookUserId: "fb-user-1",
          },
        },
        update: expect.objectContaining({
          accessToken: "ads-token",
          status: "connected",
          facebookUserName: "Owner One",
          facebookUserEmail: "owner@example.com",
        }),
        create: expect.objectContaining({
          companyId: "company-1",
          facebookUserId: "fb-user-1",
          accessToken: "ads-token",
        }),
      }),
    );
    expect(mockPrisma.facebookAdAccount.updateMany).toHaveBeenCalledWith({
      where: {
        companyId: "company-1",
        connectionSourceId: "source-1",
        accountId: { not: "112" },
      },
      data: { isActive: false },
    });
    expect(mockPrisma.facebookAdAccount.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          accessToken: "ads-token",
          connectionSourceId: "source-1",
          isActive: true,
        }),
        create: expect.objectContaining({
          accessToken: "ads-token",
          connectionSourceId: "source-1",
          isActive: true,
        }),
      }),
    );
  });

  test("reconnecting keeps hidden ad accounts hidden, and a new one waits to be shown", async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      { accountId: "111", settings: '{"accountStatus":"1"}' },
      { accountId: "222", settings: '{"accountStatus":"1","hidden":true}' },
    ]);
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "ads-token", expires_in: 3600 } };
      if (url.includes("/me/adaccounts")) {
        return { data: { data: ["111", "222", "333"].map((id) => ({ id: `act_${id}`, account_id: id, name: id, account_status: 1 })) } };
      }
      return { data: { id: "fb-user-1", name: "Owner One" } };
    });

    await request(app).get("/facebook-oauth/callback").query({ code: "oauth-code", state });

    const saved = mockPrisma.facebookAdAccount.upsert.mock.calls.map(([{ where, update, create }]) => {
      expect(update.isActive).toBe(create.isActive);
      expect(update.settings).toBe(create.settings);
      return [where.companyId_accountId.accountId, update.isActive, JSON.parse(update.settings).hidden === true];
    });
    expect(saved).toEqual([
      ["111", true, false],
      ["222", false, true],
      ["333", false, true],
    ]);
  });

  test("chosen account survives reconnect and existing settings are kept", async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        accountId: "111",
        isActive: true,
        settings: JSON.stringify({
          accountStatus: "1",
          insightsSyncedAt: "2026-01-02T03:04:05.000Z",
          insightsTriedAt: "2026-01-02T03:04:05.000Z",
          syncProblem: { reason: "BUSY" },
          custom: "kept",
        }),
        connectionSourceId: "source-1",
        connectionSource: { status: "connected", accessToken: "old-token" },
      },
      {
        accountId: "222",
        isActive: false,
        settings: '{"accountStatus":"1"}',
        connectionSourceId: "source-1",
        connectionSource: { status: "connected", accessToken: "old-token" },
      },
    ]);
    mockPrisma.company.findUnique.mockResolvedValue({
      id: "company-1",
      facebookAdsAccessToken: "old-token",
    });
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "ads-token", expires_in: 3600 } };
      if (url.includes("/me/adaccounts")) {
        return {
          data: {
            data: [
              { id: "act_222", account_id: "222", name: "Two", account_status: 1 },
              { id: "act_111", account_id: "111", name: "One", account_status: 2, disable_reason: 7 },
            ],
          },
        };
      }
      return { data: { id: "fb-user-1", name: "Owner One" } };
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({ code: "oauth-code", state });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("activeAdAccountId=111");
    const saved = mockPrisma.facebookAdAccount.upsert.mock.calls.map(([{ where, update }]) => ({
      id: where.companyId_accountId.accountId,
      update,
    }));
    expect(saved.map(({ id, update }) => [id, update.isActive])).toEqual([
      ["222", false],
      ["111", true],
    ]);
    const kept = JSON.parse(saved.find(({ id }) => id === "111").update.settings);
    expect(kept).toMatchObject({
      accountStatus: "2",
      disableReason: "7",
      insightsSyncedAt: "2026-01-02T03:04:05.000Z",
      custom: "kept",
    });
    expect(kept.syncProblem).toBeUndefined();
    expect(kept.insightsTriedAt).toBeUndefined();
    expect(mockPrisma.facebookAdsConnectionSource.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ metadata: null }),
      }),
    );
  });

  test("restores the chosen account after a disconnect", async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      { accountId: "111", isActive: false, settings: '{"accountStatus":"1"}', connectionSourceId: null, connectionSource: null },
      { accountId: "222", isActive: false, settings: '{"accountStatus":"1"}', connectionSourceId: null, connectionSource: null },
    ]);
    mockPrisma.facebookAdsConnectionSource.findUnique.mockResolvedValue({
      metadata: JSON.stringify({ activeAdAccountId: "222" }),
    });
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "ads-token", expires_in: 3600 } };
      if (url.includes("/me/adaccounts")) {
        return {
          data: {
            data: [
              { id: "act_111", account_id: "111", name: "One", account_status: 1 },
              { id: "act_222", account_id: "222", name: "Two", account_status: 1 },
            ],
          },
        };
      }
      return { data: { id: "fb-user-1", name: "Owner One" } };
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({ code: "oauth-code", state });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("activeAdAccountId=222");
    expect(mockPrisma.facebookAdsConnectionSource.findUnique).toHaveBeenCalledWith({
      where: { companyId_facebookUserId: { companyId: "company-1", facebookUserId: "fb-user-1" } },
      select: { metadata: true },
    });
    const saved = mockPrisma.facebookAdAccount.upsert.mock.calls.map(
      ([{ where, update }]) => [where.companyId_accountId.accountId, update.isActive],
    );
    expect(saved).toEqual([
      ["111", false],
      ["222", true],
    ]);
  });

  test("follows paging.next to sync every page of ad accounts", async () => {
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    const nextUrl = "https://graph.facebook.com/v22.0/me/adaccounts?after=cursor-2";
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "ads-token", expires_in: 3600 } };
      if (url === nextUrl) {
        return {
          data: { data: [{ id: "act_222", account_id: "222", name: "Two", account_status: 1 }] },
        };
      }
      if (url.includes("/me/adaccounts")) {
        return {
          data: {
            data: [{ id: "act_111", account_id: "111", name: "One", account_status: 1 }],
            paging: { next: nextUrl },
          },
        };
      }
      return { data: { id: "fb-user-1", name: "Owner One" } };
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({ code: "oauth-code", state });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("syncedAdAccounts=2");
    expect(
      mockPrisma.facebookAdAccount.upsert.mock.calls.map(
        ([{ where }]) => where.companyId_accountId.accountId,
      ),
    ).toEqual(["111", "222"]);
    expect(mockPrisma.facebookAdAccount.updateMany).toHaveBeenCalledWith({
      where: {
        companyId: "company-1",
        connectionSourceId: "source-1",
        accountId: { not: { in: ["111", "222"] } },
      },
      data: { isActive: false },
    });
  });

  test("a failing ad-accounts page writes nothing and hides Meta's raw error", async () => {
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    const nextUrl = "https://graph.facebook.com/v22.0/me/adaccounts?after=cursor-2";
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "ads-token", expires_in: 3600 } };
      if (url === nextUrl) {
        const error = new Error("Request failed");
        error.response = {
          data: { error: { code: 200, message: "(#200) raw Meta permission detail" } },
        };
        throw error;
      }
      if (url.includes("/me/adaccounts")) {
        return {
          data: {
            data: [{ id: "act_111", account_id: "111", name: "One", account_status: 1 }],
            paging: { next: nextUrl },
          },
        };
      }
      return { data: { id: "fb-user-1", name: "Owner One" } };
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({ code: "oauth-code", state });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("error=ads_permission_missing");
    expect(response.headers.location).not.toContain("raw");
    expect(mockPrisma.facebookAdsConnectionSource.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.facebookAdAccount.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.facebookAdAccount.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(mockPrisma.activityLog.create).not.toHaveBeenCalled();
  });

  test("second login does not take over the company token", async () => {
    mockPrisma.company.findUnique.mockResolvedValue({
      id: "company-1",
      facebookAdsAccessToken: "token-a",
    });
    mockPrisma.facebookAdsConnectionSource.upsert.mockResolvedValue({
      id: "source-2",
      companyId: "company-1",
      facebookUserId: "fb-user-2",
      facebookUserName: "Owner Two",
      accessToken: "login-two-token",
      status: "connected",
    });
    mockPrisma.facebookAdsConnectionSource.findFirst.mockResolvedValue({
      facebookUserId: "fb-user-a",
      facebookUserName: "Owner A",
      facebookUserEmail: "a@example.com",
    });
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      {
        accountId: "111",
        isActive: true,
        settings: '{"accountStatus":"1"}',
        connectionSourceId: "source-a",
        connectionSource: { status: "connected", accessToken: "token-a" },
      },
    ]);
    const authorizeResponse = await request(app)
      .get("/facebook-oauth/ads-authorize")
      .query({ companyId: "company-1", returnOrigin: "https://maxp.online" });
    const state = new URL(authorizeResponse.body.authUrl).searchParams.get("state");
    mockAxiosGet.mockImplementation(async (url) => {
      if (url.includes("/oauth/access_token")) return { data: { access_token: "login-two-token", expires_in: 3600 } };
      if (url.includes("/me/adaccounts")) {
        return {
          data: { data: [{ id: "act_222", account_id: "222", name: "Two", account_status: 1 }] },
        };
      }
      return { data: { id: "fb-user-2", name: "Owner Two" } };
    });

    const response = await request(app)
      .get("/facebook-oauth/callback")
      .query({ code: "oauth-code", state });

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("success=ads_connected");
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(mockPrisma.facebookAdAccount.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ connectionSourceId: "source-2", isActive: false }),
      }),
    );
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "FACEBOOK_ADS_ACCOUNT_CONNECTED" }),
      }),
    );
  });
});
