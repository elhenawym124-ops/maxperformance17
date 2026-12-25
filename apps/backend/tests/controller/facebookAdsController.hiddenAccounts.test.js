const mockGetAdAccounts = jest.fn();
const mockGetAdAccount = jest.fn();

jest.mock("../../services/facebookAdsService", () =>
  jest.fn().mockImplementation(() => ({
    getAdAccounts: mockGetAdAccounts,
    getAdAccount: mockGetAdAccount,
  })),
);

const mockPrisma = {
  company: { findUnique: jest.fn() },
  facebookAdsConnectionSource: { findMany: jest.fn(), findFirst: jest.fn() },
  facebookAdAccount: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  facebookPage: { count: jest.fn() },
  facebookCampaign: { findMany: jest.fn() },
  facebookAdset: { findMany: jest.fn() },
  facebookAd: { findMany: jest.fn() },
  $transaction: jest.fn((run) => run(mockPrisma)),
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));
const mockAudit = jest.fn();
jest.mock("../../utils/facebookAuditLog", () => ({
  recordFacebookAuditEvent: (...args) => mockAudit(...args),
  fetchUsersLookupMap: jest.fn(async () => new Map()),
}));

const controller = require("../../controller/facebookAdsController");
const { refuseHiddenAdAccount } = require("../../middleware/hiddenAdAccounts");
const {
  getOrCreateAdAccount,
  getAdAccountReadScope,
} = require("../../controller/facebookAds/_shared/accountHelpers");

const own = { id: "row-own", accountId: "111", name: "Own", isActive: true, settings: '{"accountStatus":"1"}' };
const other = {
  id: "row-other",
  accountId: "222",
  name: "Other client",
  isActive: false,
  settings: '{"accountStatus":"1","hidden":true}',
};
const remote = (id) => ({ id: `act_${id}`, account_id: id, name: `Remote ${id}`, currency: "EGP", account_status: 1, balance: "500" });

const response = () => {
  const res = { statusCode: 200, payload: null };
  res.status = jest.fn((code) => ((res.statusCode = code), res));
  res.json = jest.fn((payload) => ((res.payload = payload), res));
  return res;
};
const call = async (handler, req) => {
  const res = response();
  await handler({ query: {}, body: {}, params: {}, ...req }, res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.company.findUnique.mockResolvedValue({ facebookAdsAccessToken: "token" });
  mockPrisma.facebookAdsConnectionSource.findMany.mockResolvedValue([]);
  mockPrisma.facebookPage.count.mockResolvedValue(0);
  mockPrisma.facebookAdAccount.findMany.mockResolvedValue([own, other]);
  mockPrisma.facebookAdAccount.upsert.mockImplementation(async ({ create }) => create);
  mockGetAdAccounts.mockResolvedValue({ success: true, data: [remote("111"), remote("222"), remote("333")] });
});

const staff = { id: "staff", companyId: "c1", role: "AGENT" };

describe("ad accounts a company hid", () => {
  test("neither they nor the login's other accounts reach the company's staff", async () => {
    const list = await call(controller.getAdAccounts, { user: staff });
    expect(list.payload.data.map((a) => a.account_id)).toEqual(["111"]);

    const saved = await call(controller.getSavedAdAccounts, { user: staff });
    expect(saved.payload.data.map((a) => a.accountId)).toEqual(["111"]);

    const status = await call(controller.getAdsConnectionStatus, { user: staff });
    expect(status.payload.savedAdAccounts.map((a) => a.accountId)).toEqual(["111"]);
    expect(JSON.stringify([list.payload, saved.payload, status.payload])).not.toContain("Other client");
  });

  test("a company that hides nothing still sees every account of its login", async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([own]);
    const list = await call(controller.getAdAccounts, { user: staff });
    expect(list.payload.data.map((a) => a.account_id)).toEqual(["111", "222", "333"]);
  });

  test("an admin still finds them on the connection page, to show them again", async () => {
    const status = await call(controller.getAdsConnectionStatus, { user: { ...staff, role: "OWNER" } });
    expect(status.payload.savedAdAccounts.map((a) => [a.accountId, a.isHidden, a.canHide])).toEqual([
      ["111", false, true],
      ["222", true, true],
    ]);
  });

  test.each([
    ["report", { query: { adAccountId: "act_222" } }],
    ["report by saved id", { query: { adAccountId: "row-other" } }],
    ["publish", { body: { adAccountId: "222" } }],
    ["activate", { body: { accountId: "222" } }],
    ["an account nobody saved here", { query: { adAccountId: "333" } }],
  ])("refuses a request that names one: %s", async (_name, req) => {
    const next = jest.fn();
    const res = response();
    await refuseHiddenAdAccount({ user: staff, query: {}, body: {}, ...req }, res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  test("lets the company's own account and requests without one through", async () => {
    for (const req of [{ query: { adAccountId: "act_111" } }, {}]) {
      const next = jest.fn();
      await refuseHiddenAdAccount({ user: staff, ...req }, response(), next);
      expect(next).toHaveBeenCalledWith();
    }
  });

  describe("refuses what runs on one, though the request does not name it", () => {
    const on = (account) => ({ facebookAdAccount: account && { settings: account.settings } });
    const items = { "own-1": on(own), "other-1": on(other), "local-1": on(null) };
    const find = (wrap) => async ({ where }) =>
      Object.keys(items).filter((id) => where.OR.some((o) => Object.values(o)[0].in.includes(id))).map((id) => wrap(items[id]));
    beforeEach(() => {
      mockPrisma.facebookCampaign.findMany.mockImplementation(find((campaign) => campaign));
      mockPrisma.facebookAdset.findMany.mockImplementation(find((facebookCampaign) => ({ facebookCampaign })));
      mockPrisma.facebookAd.findMany.mockImplementation(find((facebookCampaign) => ({ facebookAdset: { facebookCampaign } })));
    });
    const ask = async (request) => {
      const next = jest.fn();
      const res = response();
      await refuseHiddenAdAccount({ user: staff, ...request }, res, next);
      expect(next).toHaveBeenCalledTimes(res.statusCode === 403 ? 0 : 1);
      return res.statusCode;
    };

    test.each([
      ["/campaigns/ID/pause"],
      ["/ai/campaigns/ID/status"],
      ["/ai/campaigns/ID/budget"],
      ["/adsets/ID"],
      ["/ads/ID/details"],
    ])("%s", async (path) => {
      expect(await ask({ path: path.replace("ID", "other-1") })).toBe(403);
      expect(await ask({ path: path.replace("ID", "own-1") })).toBe(200);
      expect(await ask({ path: path.replace("ID", "local-1") })).toBe(200);
    });

    test("in the other spellings the router accepts", async () => {
      expect(await ask({ path: "/Campaigns/other-1" })).toBe(403);
      expect(await ask({ path: "/campaigns/%6Fther-1" })).toBe(403);
    });

    test.each([["campaign"], ["campaigns"], ["ad_set"], ["ads"]])("in a bulk change of %s", async (entityType) => {
      expect(await ask({ path: "/bulk/status", body: { entityType, ids: ["own-1", "other-1"] } })).toBe(403);
      expect(await ask({ path: "/bulk/status", body: { entityType, ids: ["own-1"] } })).toBe(200);
    });

    test("as the campaign or ad set of something new", async () => {
      expect(await ask({ path: "/budget-alert-rules", body: { campaignId: "other-1" } })).toBe(403);
      expect(await ask({ path: "/ads/whatsapp", body: { adSetId: "other-1" } })).toBe(403);
    });
  });

  test("never looks through every company when the caller has none", async () => {
    const next = jest.fn();
    await refuseHiddenAdAccount({ user: { role: "AI_SERVICE" }, query: { adAccountId: "222" } }, response(), next);
    expect(next).toHaveBeenCalledWith();
    expect(mockPrisma.facebookAdAccount.findMany).not.toHaveBeenCalled();
  });

  test("never publishes on another account in place of the one asked for", async () => {
    mockPrisma.facebookAdAccount.findFirst.mockImplementation(async ({ where }) =>
      where.isActive ? own : where.OR.some((o) => o.accountId === "222") ? other : null,
    );
    expect(await getOrCreateAdAccount("c1", "token", "222")).toBeNull();
    expect(await getOrCreateAdAccount("c1", "token", "333")).toBeNull();
    mockGetAdAccount.mockResolvedValue({ success: false });
    expect(await getOrCreateAdAccount("c1", "token", "999")).toBeNull();
    expect(mockPrisma.facebookAdAccount.upsert).not.toHaveBeenCalled();
    expect(await getOrCreateAdAccount("c1", "token")).toBe(own);
  });

  test("reports without a chosen account do not fall back to a hidden one", async () => {
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([other]);
    expect(await getAdAccountReadScope("c1")).toBeNull();
  });
});

describe("setAdAccountVisibility", () => {
  const change = (account, hidden) => {
    mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(account);
    return call(controller.setAdAccountVisibility, { user: { ...staff, role: "OWNER" }, params: { id: account?.id }, body: { hidden } });
  };

  test("is a route for the company's admins only", () => {
    const layer = require("../../routes/facebookAdsRoutes").stack.find(
      ({ route }) => route?.path === "/ad-accounts/:id/visibility",
    );
    const [guard, handler] = layer.route.stack.map(({ handle }) => handle);
    expect(handler).toBe(controller.setAdAccountVisibility);
    const next = jest.fn();
    const res = response();
    guard({ user: staff }, res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
    guard({ user: { ...staff, role: "OWNER" } }, response(), next);
    expect(next).toHaveBeenCalledWith();
  });

  test("looks only in the open company", async () => {
    expect((await change(null, true)).statusCode).toBe(404);
    expect(mockPrisma.facebookAdAccount.findFirst.mock.calls[0][0].where.companyId).toBe("c1");
  });

  test("hides and shows, keeping the other settings", async () => {
    const visible = { ...other, isActive: true, settings: '{"accountStatus":"1"}' };
    expect((await change(visible, true)).payload.success).toBe(true);
    expect(mockPrisma.facebookAdAccount.update.mock.calls[0][0].data).toEqual({
      isActive: false,
      settings: '{"accountStatus":"1","hidden":true}',
    });
    await change(other, false);
    expect(mockPrisma.facebookAdAccount.update.mock.calls[1][0].data).toEqual({ settings: '{"accountStatus":"1"}' });
    expect(mockAudit.mock.calls.map(([event]) => event.action)).toEqual([
      "FACEBOOK_ADS_ACCOUNT_HIDDEN",
      "FACEBOOK_ADS_ACCOUNT_SHOWN",
    ]);
  });
});
