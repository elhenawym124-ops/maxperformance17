const express = require("express");
const request = require("supertest");

let mockAuthUser = { id: "user-1", companyId: "company-1", role: "OWNER" };
const mockPrisma = {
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
});
