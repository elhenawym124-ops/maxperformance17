jest.mock("axios");
const axios = require("axios");
const express = require("express");
const request = require("supertest");

const mockTenant = require("../../services/tenantContext");
const mockOther = { id: "row-1", pageId: "p1", pageName: "Page", companyId: "company-a", status: "connected", pageAccessToken: "t" };
// Same as the real client: without a bypass only the caller's own rows are visible.
const mockVisible = () => mockTenant.isBypassed();
const mockPrisma = {
  facebookPage: {
    findUnique: jest.fn(async () => (mockVisible() ? mockOther : null)),
    findMany: jest.fn(async () => (mockVisible() ? [mockOther] : [])),
    update: jest.fn(async () => mockOther),
  },
  skippedFacebookPage: {
    findFirst: jest.fn(async () => ({ id: "s1" })),
    findMany: jest.fn(async () => [{ id: "s1", pageId: "p1", pageName: "Page" }]),
    updateMany: jest.fn(async () => ({ count: 1 })),
  },
  company: { findUnique: jest.fn(async () => ({ facebookUserAccessToken: "user-token" })) },
};
let mockRole = "OWNER";

jest.mock("../../services/sharedDatabase", () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));
jest.mock("../../utils/verifyToken", () => {
  const pass = (_req, _res, next) => next();
  return {
    authenticateToken: (req, _res, next) => {
      req.user = { id: "user-1", companyId: "company-b", role: mockRole };
      mockTenant.run("company-b", next);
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
  mockRole = "OWNER";
  axios.get.mockResolvedValue({ data: { id: "p1" } });
  axios.delete.mockResolvedValue({ data: { success: true } });
});

test.each(["OWNER", "COMPANY_ADMIN", "MANAGER"])("%s cannot unlink the page of another company", async (role) => {
  mockRole = role;
  await request(app).post("/fb/force-disconnect-page").send({ pageId: "p1" }).expect(403);
  expect(mockPrisma.facebookPage.update).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

test("a super admin unlinks it while working inside another company", async () => {
  mockRole = "SUPER_ADMIN";
  const res = await request(app).post("/fb/force-disconnect-page").send({ pageId: "p1" }).expect(200);
  expect(res.body.disconnectedPages).toHaveLength(1);
  expect(mockPrisma.facebookPage.update.mock.calls[0][0].data.status).toBe("disconnected");
});

test("the notice stays while the other company still has the page", async () => {
  const res = await request(app).get("/fb/skipped-pages?companyId=company-b").expect(200);
  expect(res.body.count).toBe(1);
  expect(mockPrisma.skippedFacebookPage.updateMany).not.toHaveBeenCalled();

  mockPrisma.facebookPage.findMany.mockResolvedValueOnce([{ ...mockOther, status: "disconnected" }]);
  const after = await request(app).get("/fb/skipped-pages?companyId=company-b").expect(200);
  expect(after.body.count).toBe(0);
});
