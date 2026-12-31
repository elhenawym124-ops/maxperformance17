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

  test("POST /token with CENTRAL scope preserves caller companyId when returning status", async () => {
    service.saveSystemUserToken.mockResolvedValue({ id: "central-1", scope: "CENTRAL", mode: "FALLBACK" });
    service.getSystemUserTokenStatus.mockResolvedValue({
      tenant: { id: "tenant-1", scope: "TENANT", mode: "PRIMARY", tokenLast4: "1111" },
      central: { id: "central-1", scope: "CENTRAL", mode: "FALLBACK", tokenLast4: "9999" },
      effective: { source: "TENANT", mode: "PRIMARY" },
    });

    const res = await request(app)
      .post("/api/v1/facebook-system-user/token")
      .set("x-company-id", "company-1")
      .set("x-role", "SUPER_ADMIN")
      .send({ token: "EAAcentralToken12345678909999", scope: "CENTRAL", mode: "FALLBACK" });

    expect(res.status).toBe(200);
    expect(service.saveSystemUserToken).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: null, scope: "CENTRAL" }),
    );
    expect(service.getSystemUserTokenStatus).toHaveBeenCalledWith("company-1");
    expect(res.body.tenant.tokenLast4).toBe("1111");
    expect(res.body.central.tokenLast4).toBe("9999");
  });

  test("GET /pages strips raw decrypted token from HTTP response", async () => {
    service.listPagesForSystemUserToken.mockResolvedValue({
      token: { token: "EAARAW_SECRET_DO_NOT_LEAK", scope: "TENANT", mode: "FALLBACK" },
      pages: [{ id: "123", name: "Test Page", category: "Shopping" }],
      reason: null,
    });

    const res = await request(app)
      .get("/api/v1/facebook-system-user/pages")
      .set("x-company-id", "company-1");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.pages).toHaveLength(1);
    expect(res.body.token).toEqual({ scope: "TENANT", mode: "FALLBACK" });
    expect(JSON.stringify(res.body)).not.toContain("EAARAW_SECRET_DO_NOT_LEAK");
  });
});
