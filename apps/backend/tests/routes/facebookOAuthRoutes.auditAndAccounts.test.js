jest.mock("axios");

const axios = require("axios");
const express = require("express");
const request = require("supertest");

let mockAuthUser = { id: "user-1", companyId: "company-1", role: "OWNER" };
const mockPrisma = {
  $transaction: jest.fn((operations) => Promise.all(operations)),
  facebookPage: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  facebookAccountConnection: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  activityLog: {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock("../../utils/verifyToken", () => ({
  authenticateToken: (req, res, next) => {
    if (!mockAuthUser) {
      return res.status(401).json({ error: "Authentication required" });
    }
    req.user = mockAuthUser;
    return next();
  },
  requireRole: () => (_req, _res, next) => next(),
  requireSuperAdmin: (_req, _res, next) => next(),
  requireCompanyAccess: (_req, _res, next) => next(),
  optionalAuth: (_req, _res, next) => next(),
}));

jest.mock("../../middleware/superAdminMiddleware", () => ({
  authenticateToken: (_req, _res, next) => next(),
  requireSuperAdmin: (_req, _res, next) => next(),
}));

const facebookOAuthRoutes = require("../../routes/facebookOAuthRoutes");

describe("facebookOAuthRoutes audit logs & multi-account switching", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = { id: "user-1", companyId: "company-1", role: "OWNER" };
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      companyId: "company-1",
      role: "OWNER",
    });
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: "user-1",
        firstName: "أحمد",
        lastName: "علي",
        email: "ahmed@maxp.online",
        role: "OWNER",
      },
    ]);
    mockPrisma.activityLog.create.mockResolvedValue({ id: "log-1" });
    app = express();
    app.use(express.json());
    app.use("/facebook-oauth", facebookOAuthRoutes);
  });

  test("GET /audit-logs returns scoped Facebook events with resolved user name", async () => {
    mockPrisma.activityLog.findMany.mockResolvedValue([
      {
        id: "log-1",
        userId: "user-1",
        companyId: "company-1",
        category: "FACEBOOK",
        action: "FACEBOOK_ACCOUNT_SWITCHED",
        description: "تم تبديل الحساب",
        targetType: "FACEBOOK_ACCOUNT",
        targetId: "acc-2",
        targetName: "Account B",
        severity: "HIGH",
        isSuccess: true,
        errorMessage: null,
        metadata: JSON.stringify({
          scope: "page",
          previousAccount: { facebookUserName: "Account A" },
          newAccount: { facebookUserName: "Account B" },
        }),
        createdAt: new Date("2026-11-29T00:00:00Z"),
      },
    ]);
    mockPrisma.activityLog.count.mockResolvedValue(1);

    const res = await request(app)
      .get("/facebook-oauth/audit-logs?companyId=company-1&scope=page")
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.logs).toHaveLength(1);
    expect(res.body.logs[0].user.name).toBe("أحمد علي");
    expect(res.body.logs[0].user.email).toBe("ahmed@maxp.online");
    expect(res.body.logs[0].metadata.previousAccount.facebookUserName).toBe("Account A");
  });

  test("POST /accounts/:accountId/set-primary switches company token and logs user event", async () => {
    mockPrisma.facebookAccountConnection.findFirst
      .mockResolvedValueOnce({
        id: "acc-2",
        companyId: "company-1",
        facebookUserId: "fb-2",
        facebookUserName: "Second FB Account",
        facebookUserEmail: "second@fb.com",
        accessToken: "token-2",
        status: "connected",
        fbAppKey: "primary",
      })
      .mockResolvedValueOnce({
        id: "acc-1",
        facebookUserId: "fb-1",
        facebookUserName: "First FB Account",
        facebookUserEmail: "first@fb.com",
      });
    mockPrisma.company.findUnique.mockResolvedValue({
      facebookUserAccessToken: "token-1",
    });
    mockPrisma.company.update.mockResolvedValue({});

    const res = await request(app)
      .post("/facebook-oauth/accounts/acc-2/set-primary?companyId=company-1")
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(mockPrisma.company.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "company-1" },
        data: expect.objectContaining({ facebookUserAccessToken: "token-2" }),
      }),
    );
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          companyId: "company-1",
          userId: "user-1",
          category: "FACEBOOK",
          action: "FACEBOOK_PRIMARY_ACCOUNT_SWITCHED",
        }),
      }),
    );
  });

  test("DELETE /accounts/:accountId disconnects account, rotates company token, and logs event", async () => {
    mockPrisma.facebookAccountConnection.findFirst
      .mockResolvedValueOnce({
        id: "acc-2",
        companyId: "company-1",
        facebookUserId: "fb-2",
        facebookUserName: "Second FB Account",
        accessToken: "token-2",
        status: "connected",
      })
      .mockResolvedValueOnce({
        id: "acc-1",
        accessToken: "token-1",
      });
    mockPrisma.company.findUnique.mockResolvedValue({
      facebookUserAccessToken: "token-2",
    });
    mockPrisma.facebookAccountConnection.update.mockResolvedValue({});
    mockPrisma.company.update.mockResolvedValue({});

    const res = await request(app)
      .delete("/facebook-oauth/accounts/acc-2?companyId=company-1")
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(mockPrisma.company.update).toHaveBeenCalledWith({
      where: { id: "company-1" },
      data: { facebookUserAccessToken: "token-1" },
    });
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "FACEBOOK_ACCOUNT_DISCONNECTED",
          userId: "user-1",
        }),
      }),
    );
  });

  test("DELETE /accounts/:accountId?permanent=true removes the account and keeps its pages", async () => {
    mockPrisma.facebookAccountConnection.findFirst.mockResolvedValueOnce({
      id: "acc-2",
      companyId: "company-1",
      facebookUserId: "fb-2",
      facebookUserName: "Second FB Account",
      accessToken: null,
      status: "disconnected",
    });
    mockPrisma.company.findUnique.mockResolvedValue({ facebookUserAccessToken: "token-1" });
    mockPrisma.facebookPage.updateMany.mockResolvedValue({ count: 233 });
    mockPrisma.facebookAccountConnection.delete.mockResolvedValue({});

    const res = await request(app)
      .delete("/facebook-oauth/accounts/acc-2?companyId=company-1&permanent=true")
      .expect(200);

    expect(res.body.message).toContain("تم حذف حساب");
    expect(mockPrisma.facebookPage.updateMany).toHaveBeenCalledWith({
      where: { facebookAccountId: "acc-2" },
      data: { facebookAccountId: null },
    });
    expect(mockPrisma.facebookAccountConnection.delete).toHaveBeenCalledWith({ where: { id: "acc-2" } });
    expect(mockPrisma.facebookAccountConnection.update).not.toHaveBeenCalled();
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(mockPrisma.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "FACEBOOK_ACCOUNT_DELETED" }),
      }),
    );
  });

  test("DELETE /accounts/:accountId?permanent=true refuses another company's account", async () => {
    mockPrisma.facebookAccountConnection.findFirst.mockResolvedValueOnce(null);
    await request(app)
      .delete("/facebook-oauth/accounts/acc-9?companyId=company-1&permanent=true")
      .expect(404);
    await request(app)
      .delete("/facebook-oauth/accounts/acc-9?companyId=company-2&permanent=true")
      .expect(403);
    expect(mockPrisma.facebookAccountConnection.delete).not.toHaveBeenCalled();
  });

  describe("POST /reconnect with a login that manages 233 pages", () => {
    const graphPages = Array.from({ length: 233 }, (_, i) => ({
      id: `page-${i}`,
      name: `Page ${i}`,
      access_token: `fresh-${i}`,
    }));
    const rows = (account) =>
      graphPages.map((page, i) => ({
        id: `row-${i}`,
        pageId: page.id,
        pageName: page.name,
        pageAccessToken: `stale-${i}`,
        status: "connected",
        facebookAccountId: "acc-1",
        facebookAccount: account,
      }));
    const expired = { response: { data: { error: { code: 190, message: "Session expired" } } } };
    let listingCalls;

    const mockGraph = (visiblePages) => {
      listingCalls = 0;
      axios.post.mockResolvedValue({ data: { success: true } });
      axios.get.mockImplementation(async (url, config = {}) => {
        if (url.includes("/me/accounts")) {
          listingCalls += 1;
          const after = Number(new URL(url).searchParams.get("after") || 0);
          const next = after + 100;
          return {
            data: {
              data: visiblePages.slice(after, next),
              paging: next < visiblePages.length
                ? { next: `https://graph.facebook.com/me/accounts?after=${next}` }
                : {},
            },
          };
        }
        const match = /^fresh-(\d+)$/.exec(config.params?.access_token || "");
        if (match) return { data: { id: `page-${match[1]}`, name: `Page ${match[1]}` } };
        throw expired;
      });
    };

    beforeEach(() => {
      mockPrisma.facebookPage.findUnique.mockResolvedValue({
        companyId: "company-1",
        facebookAccountId: "acc-1",
      });
      mockPrisma.facebookPage.update.mockImplementation(async ({ where, data }) => ({
        id: where.id,
        pageId: where.pageId,
        ...data,
      }));
      mockPrisma.company.findUnique.mockResolvedValue({ facebookUserAccessToken: "other-login" });
    });

    test("reconnects every page, past the 200th, with one page listing", async () => {
      mockGraph(graphPages);
      mockPrisma.facebookPage.findMany.mockResolvedValue(
        rows({ status: "connected", facebookUserName: "Asmaa" }),
      );
      mockPrisma.facebookAccountConnection.findFirst.mockResolvedValue({
        accessToken: "login-token",
        status: "connected",
      });

      const res = await request(app)
        .post("/facebook-oauth/reconnect?companyId=company-1")
        .send({ pageIds: graphPages.map((_, i) => `row-${i}`) })
        .expect(200);

      expect(res.body.failedPages).toEqual([]);
      expect(res.body.reconnectedCount).toBe(233);
      expect(listingCalls).toBe(3);
    });

    test("names the disconnected account when its pages cannot be renewed", async () => {
      mockGraph([]);
      mockPrisma.facebookPage.findMany.mockResolvedValue(
        rows({ status: "disconnected", facebookUserName: "Asmaa" }).slice(0, 1),
      );
      mockPrisma.facebookAccountConnection.findFirst.mockResolvedValue({
        accessToken: null,
        status: "disconnected",
      });

      const res = await request(app)
        .post("/facebook-oauth/reconnect?companyId=company-1")
        .send({ pageIds: ["row-0"] })
        .expect(200);

      expect(res.body.reconnectedCount).toBe(0);
      expect(res.body.failedPages[0].message).toContain('"Asmaa" وهو مفصول');
    });
  });

  test("long-lived exchange uses the credentials of the app that issued the token", async () => {
    axios.get.mockResolvedValue({ data: { access_token: "long" } });
    const token = await facebookOAuthRoutes.exchangeForLongLivedFacebookToken("short", {
      appId: "growth-id",
      appSecret: "growth-secret",
    });
    expect(token).toBe("long");
    expect(axios.get.mock.calls.at(-1)[1].params).toMatchObject({
      client_id: "growth-id",
      client_secret: "growth-secret",
    });
  });
});
