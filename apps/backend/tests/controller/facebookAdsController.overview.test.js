const mockMeta = { getAdAccounts: jest.fn(), getAdAccount: jest.fn(), insights: jest.fn(), campaigns: jest.fn() };
const mockTokens = [];
jest.mock("../../services/facebookAdsService", () =>
  jest.fn().mockImplementation((token) => {
    mockTokens.push(token);
    return {
      getAdAccounts: mockMeta.getAdAccounts,
      getAdAccount: mockMeta.getAdAccount,
      getCampaignInsightsSummary: mockMeta.insights,
      getCampaigns: mockMeta.campaigns,
    };
  }),
);
const mockFindMany = jest.fn();
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => ({ facebookAdAccount: { findMany: mockFindMany } }),
}));
const mockToken = jest.fn();
jest.mock("../../controller/facebookAds/_shared/tokens", () => ({
  getCompanyAdsAccessToken: (...args) => mockToken(...args),
}));

const { getAdsOverview } = require("../../controller/facebookAds/overview");

let company = 0;
const saved = (accountId, extra = {}) => ({
  companyId: `c${company}`, accountId, name: `Saved ${accountId}`, currency: "EGP", timezone: "Africa/Cairo", isActive: true, settings: null, ...extra,
});
const remote = (id, extra = {}) => ({ id: `act_${id}`, account_id: id, name: `Meta ${id}`, currency: "EGP", timezone_name: "Africa/Cairo", account_status: 1, ...extra });
const ask = async (query = {}) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await getAdsOverview({ user: { companyId: `c${company}` }, query }, res);
  return res.body.data;
};

beforeEach(() => {
  company += 1; // the answers are kept per company
  jest.clearAllMocks();
  mockTokens.length = 0;
  mockToken.mockResolvedValue("company-token");
  mockFindMany.mockResolvedValue([saved("1")]);
  mockMeta.getAdAccounts.mockResolvedValue({ success: true, data: [remote("1")] });
  mockMeta.getAdAccount.mockResolvedValue({ success: false });
  mockMeta.insights.mockResolvedValue({ success: true, data: [] });
  mockMeta.campaigns.mockResolvedValue({ success: true, data: [] });
});
afterEach(() => jest.useRealTimers());

test("adds up everything Meta reports, campaigns never synced here included", async () => {
  const purchase = (count, value) => ({ actions: [{ action_type: "purchase", value: String(count) }], action_values: [{ action_type: "purchase", value: String(value) }] });
  mockMeta.insights.mockResolvedValue({ success: true, data: [{ campaign_id: "a", spend: "100", ...purchase(4, 600) }, { campaign_id: "never-synced", spend: "50", ...purchase(1, 150) }] });
  mockMeta.campaigns.mockResolvedValue({ success: true, data: [{ name: "Run", effective_status: "ACTIVE" }, { name: "Stuck", effective_status: "WITH_ISSUES" }] });
  const { connected, accounts } = await ask();
  expect(connected).toBe(true);
  expect(accounts).toHaveLength(1);
  expect(accounts[0]).toMatchObject({ accountId: "1", name: "Meta 1", failed: false, isUsable: true, activeCampaigns: 1, campaignsWithIssues: ["Stuck"] });
  expect(accounts[0].performance).toMatchObject({ spend: 150, purchases: 5, purchaseValue: 750, cpa: 30, roas: 5 });
  expect(mockMeta.campaigns).toHaveBeenCalledWith("1", ["name", "effective_status"], { effectiveStatus: ["ACTIVE", "WITH_ISSUES"] });
});

test.each([["insights"], ["campaigns"]])("says it could not read an account instead of showing zeros: %s", async (part) => {
  mockMeta[part].mockResolvedValue({ success: false, error: "expired" });
  const [account] = (await ask()).accounts;
  expect(account).toMatchObject({ failed: true, name: "Saved 1" });
  expect(account).not.toHaveProperty("performance");
});

test("one account failing does not hide the others, and the answer is asked again", async () => {
  mockFindMany.mockResolvedValue([saved("1"), saved("2")]);
  mockMeta.getAdAccounts.mockResolvedValue({ success: true, data: [remote("1"), remote("2")] });
  mockMeta.insights.mockImplementation(async (id) => { if (id === "2") throw new Error("down"); return { success: true, data: [] }; });
  expect((await ask()).accounts.map((a) => a.failed)).toEqual([false, true]);
  mockMeta.insights.mockResolvedValue({ success: true, data: [] });
  expect((await ask()).accounts.map((a) => a.failed)).toEqual([false, false]);
});

test("does not wait for an account that never answers", async () => {
  jest.useFakeTimers();
  mockMeta.insights.mockReturnValue(new Promise(() => {}));
  const answer = ask();
  await jest.advanceTimersByTimeAsync(20001);
  expect((await answer).accounts[0].failed).toBe(true);
});

test("what is left comes from the spending cap or the prepaid balance, never from the bill due", async () => {
  mockFindMany.mockResolvedValue([saved("1"), saved("2"), saved("3")]);
  mockMeta.getAdAccounts.mockResolvedValue({
    success: true,
    data: [
      remote("1", { spend_cap: "500000", amount_spent: "420000", balance: "9900" }),
      remote("2", { spend_cap: "0", balance: "9900", funding_source_details: { type: 20, display_string: "Available balance (350.00 EGP)" } }),
      remote("3", { spend_cap: "0", balance: "9900", funding_source_details: { type: 1, display_string: "VISA *4242" } }),
    ],
  });
  expect((await ask()).accounts.map((a) => [a.capLeft, a.prepaid])).toEqual([
    [800, null],
    [null, "Available balance (350.00 EGP)"],
    [null, null],
  ]);
});

test("a period follows the account's own calendar", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-26T23:30:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  mockFindMany.mockResolvedValue([saved("1"), saved("2")]);
  mockMeta.getAdAccounts.mockResolvedValue({ success: true, data: [remote("1"), remote("2", { timezone_name: "America/New_York" })] });
  const dates = () => mockMeta.insights.mock.calls.map(([, range]) => `${range.since}/${range.until}`);
  await ask({ period: "today" });
  expect(dates()).toEqual(["2026-12-27/2026-12-27", "2026-12-26/2026-12-26"]);
  mockMeta.insights.mockClear();
  await ask({ period: "last_7d" });
  expect(dates()).toEqual(["2026-12-21/2026-12-27", "2026-12-20/2026-12-26"]);
  mockMeta.insights.mockClear();
  await ask({ period: "yesterday" });
  expect(dates()[0]).toBe("2026-12-26/2026-12-26");
});

test("leaves out hidden accounts and those of the login the company never saved", async () => {
  mockFindMany.mockResolvedValue([saved("1"), saved("2", { settings: '{"hidden":true}' })]);
  mockMeta.getAdAccounts.mockResolvedValue({ success: true, data: [remote("1"), remote("2"), remote("3")] });
  expect((await ask()).accounts.map((a) => a.accountId)).toEqual(["1"]);
});

test("reads an account of another connected login with that login", async () => {
  mockFindMany.mockResolvedValue([saved("9")]);
  mockToken.mockImplementation(async (_company, accountId) => (accountId ? "other-login" : "company-token"));
  mockMeta.getAdAccount.mockResolvedValue({ success: true, data: remote("9") });
  expect((await ask()).accounts[0]).toMatchObject({ accountId: "9", failed: false });
  expect(mockTokens).toEqual(["company-token", "other-login", "other-login"]);
});

test("a company without a Meta connection is not asked about", async () => {
  mockToken.mockResolvedValue(null);
  expect(await ask()).toEqual({ connected: false, accounts: [] });
  expect(mockMeta.getAdAccounts).not.toHaveBeenCalled();
});

test("keeps a good answer for a minute, until a refresh is asked for or an account is hidden", async () => {
  await ask();
  await ask();
  expect(mockMeta.getAdAccounts).toHaveBeenCalledTimes(1);
  await ask({ refresh: "true" });
  expect(mockMeta.getAdAccounts).toHaveBeenCalledTimes(2);
  mockFindMany.mockResolvedValue([saved("1", { settings: '{"hidden":true}' }), saved("2")]);
  expect((await ask()).accounts.map((a) => a.accountId)).toEqual(["2"]);
});
