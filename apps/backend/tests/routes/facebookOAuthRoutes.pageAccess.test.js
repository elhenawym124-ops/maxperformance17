jest.mock("axios");
const axios = require("axios");
const express = require("express");
const request = require("supertest");

const mockPrisma = {
  facebookPage: { findMany: jest.fn(async () => []) },
  company: { findUnique: jest.fn(async () => ({ facebookUserAccessToken: "user-token" })) },
  facebookAccountConnection: { findMany: jest.fn(async () => []), updateMany: jest.fn() },
};
const mockAffected = [{ companyName: "Company B", pages: ["Page B"] }];
const mockList = jest.fn(async () => mockAffected);

jest.mock("../../services/sharedDatabase", () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));
jest.mock("../../services/facebookPageAccessService", () => ({
  listCompaniesSharingLogin: (...args) => mockList(...args),
  checkPagesOfFacebookUser: jest.fn(),
}));
jest.mock("../../utils/verifyToken", () => {
  const pass = (_req, _res, next) => next();
  return {
    authenticateToken: (req, _res, next) => {
      req.user = { id: "user-1", companyId: "company-1", role: "OWNER" };
      next();
    },
    requireRole: () => pass, requireSuperAdmin: pass, requireCompanyAccess: pass, optionalAuth: pass,
  };
});
jest.mock("../../middleware/superAdminMiddleware", () => {
  const pass = (_req, _res, next) => next();
  return { authenticateToken: pass, requireSuperAdmin: pass };
});

const app = express();
app.use(express.json());
app.use("/fb", require("../../routes/facebookOAuthRoutes"));

beforeEach(() => {
  jest.clearAllMocks();
  mockList.mockResolvedValue(mockAffected);
  axios.get.mockImplementation(async (url) =>
    url.endsWith("/me/accounts") ? { data: { data: [{ id: "p1" }] } } : { data: { id: "person-1", name: "Person" } });
  axios.delete.mockResolvedValue({ data: { success: true } });
});

test("login-impact names the other companies, for the caller's own company only", async () => {
  const res = await request(app).get("/fb/login-impact?companyId=company-1").expect(200);
  expect(res.body.affectedCompanies).toEqual(mockAffected);
  expect(mockList).toHaveBeenCalledWith({ companyId: "company-1", userId: "user-1" });
  await request(app).get("/fb/login-impact?companyId=company-2").expect(403);
});

test("the re-consent check names them even when pages are visible", async () => {
  const res = await request(app).get("/fb/reauthorize-consent/check?companyId=company-1").expect(200);
  expect(res.body).toMatchObject({ reason: "pages_visible", affectedCompanies: mockAffected });
});

test("a forced re-consent revokes nothing until the names were acknowledged", async () => {
  const refused = await request(app)
    .post("/fb/reauthorize-consent?companyId=company-1&force=true").send({ force: true }).expect(409);
  expect(refused.body).toMatchObject({ reason: "affects_other_companies", affectedCompanies: mockAffected });
  expect(axios.delete).not.toHaveBeenCalled();

  await request(app).post("/fb/reauthorize-consent?companyId=company-1&force=true")
    .send({ force: true, acknowledgeAffected: true });
  expect(axios.delete).toHaveBeenCalledTimes(1);
});

test("a forced re-consent that affects nobody else needs no second step", async () => {
  mockList.mockResolvedValue([]);
  await request(app).post("/fb/reauthorize-consent?companyId=company-1&force=true").send({ force: true });
  expect(axios.delete).toHaveBeenCalledTimes(1);
});

test("status reports a refused page as access lost", async () => {
  const lostAt = new Date("2026-12-28T14:51:00Z");
  const row = { id: "r1", pageId: "p1", pageName: "P1", pageAccessToken: "secret", status: "connected", facebookAccount: null };
  mockPrisma.facebookPage.findMany.mockResolvedValue([
    { ...row, disconnectedAt: lostAt },
    { ...row, id: "r2", pageId: "p2", disconnectedAt: null },
  ]);
  const res = await request(app).get("/fb/status?companyId=company-1").expect(200);
  expect(res.body.pages[0]).toMatchObject({ tokenHealth: "access_lost", needsReconnect: true, accessLostAt: lostAt.toISOString() });
  expect(res.body.pages[1]).toMatchObject({ tokenHealth: "stored", needsReconnect: false, accessLostAt: null });
  expect(res.body.unhealthyPagesCount).toBe(1);
  expect(JSON.stringify(res.body)).not.toContain("secret");
});

test.each([["growth", "growth-app-id"], ["primary", "primary-app-id"]])(
  "a re-consent of a %s company logs in through its own Meta app",
  async (facebookAppKey, expectedAppId) => {
    const saved = { ...process.env };
    Object.assign(process.env, {
      FACEBOOK_APP_ID: "primary-app-id", FACEBOOK_APP_SECRET: "primary-secret",
      FACEBOOK_GROWTH_APP_ID: "growth-app-id", FACEBOOK_GROWTH_APP_SECRET: "growth-secret",
    });
    try {
      mockList.mockResolvedValue([]);
      mockPrisma.company.findUnique.mockResolvedValue({ facebookUserAccessToken: "user-token", facebookAppKey });
      const res = await request(app).post("/fb/reauthorize-consent?companyId=company-1&force=true").send({ force: true }).expect(200);
      const url = new URL(res.body.authUrl);
      expect(url.searchParams.get("client_id")).toBe(expectedAppId);
      const { decodeFacebookOAuthState } = require("../../routes/facebookOAuthRoutes");
      expect(JSON.stringify(decodeFacebookOAuthState(url.searchParams.get("state")))).toContain(`"appKey":"${facebookAppKey}"`);
    } finally {
      process.env = saved;
    }
  },
);
