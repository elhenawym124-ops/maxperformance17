const express = require("express");
const request = require("supertest");

jest.mock("../../utils/verifyToken", () => ({
  authenticateToken: (req, _res, next) => {
    req.user = {
      id: "user-1",
      companyId: req.headers["x-company-id"] || "company-1",
      role: req.headers["x-role"] || "SUPER_ADMIN",
    };
    next();
  },
}));

jest.mock("../../middleware/superAdminMiddleware", () => ({
  requireSuperAdmin: (req, res, next) => {
    if (req.user?.role !== "SUPER_ADMIN") {
      return res.status(403).json({ success: false, error: "FORBIDDEN" });
    }
    return next();
  },
}));

jest.mock("../../services/facebookSystemUserTokenService", () => ({
  saveSystemUserToken: jest.fn(),
  clearSystemUserToken: jest.fn(),
  getSystemUserTokenStatus: jest.fn(),
  resolveEffectiveSystemUserToken: jest.fn(),
  listPagesForSystemUserToken: jest.fn(),
  listAdAccountsForSystemUserToken: jest.fn(),
  syncAdAccountsForSystemUserToken: jest.fn(),
  validateSystemUserTokenWithGraph: jest.fn(),
}));

const service = require("../../services/facebookSystemUserTokenService");
const routes = require("../../routes/facebookSystemUserRoutes");

const app = express();
app.use(express.json());
app.use("/api/v1/facebook-system-user", routes);

describe("facebookSystemUserRoutes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("rejects non-manager tenant roles with 403 on save, delete, and sync-ad-accounts", async () => {
    const saveRes = await request(app)
      .post("/api/v1/facebook-system-user/token")
      .set("x-role", "AGENT")
      .send({ token: "EAAfakeToken1234567890123456", scope: "TENANT" });
    expect(saveRes.status).toBe(403);
    expect(saveRes.body.error).toBe("INSUFFICIENT_ROLE");

    const delRes = await request(app)
      .delete("/api/v1/facebook-system-user/token?scope=TENANT")
      .set("x-role", "AGENT");
    expect(delRes.status).toBe(403);

    const syncRes = await request(app)
      .post("/api/v1/facebook-system-user/sync-ad-accounts")
      .set("x-role", "AGENT");
    expect(syncRes.status).toBe(403);
  });

  test("POST /token with CENTRAL scope preserves caller companyId when returning status", async () => {
    service.saveSystemUserToken.mockResolvedValue({
      id: "central-1",
      scope: "CENTRAL",
      mode: "FALLBACK",
      appKey: "primary",
    });
    service.getSystemUserTokenStatus.mockResolvedValue({
      tenant: { id: "tenant-1", scope: "TENANT", mode: "PRIMARY", tokenLast4: "1111" },
      central: { id: "central-1", scope: "CENTRAL", mode: "FALLBACK", tokenLast4: "9999" },
      effective: { source: "TENANT", mode: "PRIMARY" },
    });

    const res = await request(app)
      .post("/api/v1/facebook-system-user/token")
      .set("x-company-id", "company-1")
      .set("x-role", "SUPER_ADMIN")
      .send({
        token: "EAAcentralToken12345678909999",
        scope: "CENTRAL",
        mode: "FALLBACK",
        appKey: "primary",
      });

    expect(res.status).toBe(200);
    expect(service.saveSystemUserToken).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: null, scope: "CENTRAL", appKey: "primary" }),
    );
    expect(service.getSystemUserTokenStatus).toHaveBeenCalledWith("company-1");
    expect(res.body.tenant.tokenLast4).toBe("1111");
    expect(res.body.central.tokenLast4).toBe("9999");
  });

  test("POST /token with syncAdAccounts=true triggers immediate ad-account sync for tenant admin", async () => {
    service.saveSystemUserToken.mockResolvedValue({
      id: "tenant-2",
      scope: "TENANT",
      mode: "PRIMARY",
      appKey: "standalone",
    });
    service.syncAdAccountsForSystemUserToken.mockResolvedValue({
      syncedCount: 2,
      adAccounts: [{ accountId: "101" }, { accountId: "202" }],
      reason: null,
    });
    service.getSystemUserTokenStatus.mockResolvedValue({
      tenant: { id: "tenant-2", scope: "TENANT", mode: "PRIMARY", appKey: "standalone", tokenLast4: "7777" },
      central: null,
      effective: { source: "TENANT", mode: "PRIMARY" },
    });

    const res = await request(app)
      .post("/api/v1/facebook-system-user/token")
      .set("x-company-id", "company-1")
      .set("x-role", "OWNER")
      .send({
        token: "EAAstandaloneToken12345678907777",
        scope: "TENANT",
        mode: "PRIMARY",
        appKey: "standalone",
        syncAdAccounts: true,
      });

    expect(res.status).toBe(200);
    expect(service.syncAdAccountsForSystemUserToken).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ appKey: "standalone" }),
    );
    expect(res.body.adAccountsSync.syncedCount).toBe(2);
  });

  test("GET /pages and GET /ad-accounts strip raw decrypted token from HTTP response", async () => {
    service.listPagesForSystemUserToken.mockResolvedValue({
      token: { token: "EAARAW_SECRET_DO_NOT_LEAK", scope: "TENANT", mode: "FALLBACK", appKey: "primary" },
      pages: [{ id: "123", name: "Test Page", category: "Shopping" }],
      reason: null,
    });
    service.listAdAccountsForSystemUserToken.mockResolvedValue({
      token: { token: "EAARAW_SECRET_DO_NOT_LEAK", scope: "TENANT", mode: "PRIMARY", appKey: "standalone" },
      adAccounts: [{ accountId: "999", name: "Main Ads", currency: "EGP" }],
      reason: null,
    });

    const pagesRes = await request(app)
      .get("/api/v1/facebook-system-user/pages")
      .set("x-company-id", "company-1");
    expect(pagesRes.status).toBe(200);
    expect(pagesRes.body.success).toBe(true);
    expect(pagesRes.body.pages).toHaveLength(1);
    expect(pagesRes.body.token).toEqual(expect.objectContaining({ scope: "TENANT", mode: "FALLBACK" }));
    expect(JSON.stringify(pagesRes.body)).not.toContain("EAARAW_SECRET_DO_NOT_LEAK");

    const adsRes = await request(app).get("/api/v1/facebook-system-user/ad-accounts");
    expect(adsRes.status).toBe(200);
    expect(adsRes.body.adAccounts).toHaveLength(1);
    expect(JSON.stringify(adsRes.body)).not.toContain("EAARAW_SECRET_DO_NOT_LEAK");
  });

  test("POST /token forwards keepExisting & tokenId to sync, and POST /sync-ad-accounts forwards tokenId", async () => {
    service.saveSystemUserToken.mockResolvedValue({
      id: "tok-bm-2",
      scope: "TENANT",
      mode: "PRIMARY",
      appKey: "standalone",
    });
    service.syncAdAccountsForSystemUserToken.mockResolvedValue({
      syncedCount: 2,
      accounts: [{ accountId: "2001" }, { accountId: "2002" }],
      reason: null,
    });
    service.getSystemUserTokenStatus.mockResolvedValue({
      tenant: { id: "tok-bm-2" },
      central: null,
      effective: { source: "TENANT", mode: "PRIMARY" },
    });

    const saveRes = await request(app)
      .post("/api/v1/facebook-system-user/token")
      .set("x-role", "OWNER")
      .set("x-company-id", "company-1")
      .send({
        token: "EAAsecondBmToken1234567890",
        scope: "TENANT",
        mode: "PRIMARY",
        appKey: "standalone",
        keepExisting: true,
        label: "BM 2",
        syncAdAccounts: true,
      });

    expect(saveRes.status).toBe(200);
    expect(service.saveSystemUserToken).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: "company-1",
        keepExisting: true,
        appKey: "standalone",
        label: "BM 2",
      }),
    );
    expect(service.syncAdAccountsForSystemUserToken).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ tokenId: "tok-bm-2" }),
    );

    service.syncAdAccountsForSystemUserToken.mockClear();
    const syncRes = await request(app)
      .post("/api/v1/facebook-system-user/sync-ad-accounts")
      .set("x-role", "OWNER")
      .set("x-company-id", "company-1")
      .send({ tokenId: "tok-bm-2" });

    expect(syncRes.status).toBe(200);
    expect(service.syncAdAccountsForSystemUserToken).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ tokenId: "tok-bm-2" }),
    );
  });
});
