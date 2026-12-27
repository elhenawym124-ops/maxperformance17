const mockPrisma = {
  company: { findUnique: jest.fn() },
  facebookAdAccount: { findFirst: jest.fn(), findMany: jest.fn() },
  facebookCampaign: { findMany: jest.fn() },
  facebookAd: { findMany: jest.fn() },
  order: { findMany: jest.fn(), groupBy: jest.fn() },
};
jest.mock("../../services/sharedDatabase", () => ({ getSharedPrismaClient: () => mockPrisma }));

const { getCampaignProfit } = require("../../controller/facebookAds/campaignProfit");

const order = (status, attribution, extra = {}) => ({
  status,
  total: 500,
  shipping: 50,
  metadata: JSON.stringify({ attribution }),
  orderItems: [{ quantity: 1, price: 450, product: { cost: 200 }, productVariant: null }],
  ...extra,
});
const ask = async (query = { adAccountId: "acc" }, user = { companyId: "c1" }) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await getCampaignProfit({ user, query }, res);
  return res;
};
const profits = async (orders, query) => {
  mockPrisma.order.findMany.mockResolvedValue(orders);
  return (await ask(query)).body.data.campaigns;
};

beforeEach(() => {
  jest.resetAllMocks();
  mockPrisma.company.findUnique.mockResolvedValue({ currency: "EGP" });
  mockPrisma.facebookAdAccount.findFirst.mockResolvedValue({ id: "acc" });
  mockPrisma.facebookCampaign.findMany.mockResolvedValue([
    { id: "local-1", facebookCampaignId: "1200001", name: "Winter Shoes", adAccountId: "acc" },
    { id: "local-2", facebookCampaignId: "1200002", name: "Bags", adAccountId: "acc" },
    { id: "twin-1", facebookCampaignId: "1200003", name: "Offer", adAccountId: "acc" },
    { id: "twin-2", facebookCampaignId: "1200004", name: "Offer", adAccountId: "acc" },
    { id: "other", facebookCampaignId: "1200005", name: "Another account", adAccountId: "acc-2" },
  ]);
  mockPrisma.facebookAd.findMany.mockResolvedValue([]);
  mockPrisma.order.groupBy.mockResolvedValue([]);
});

test("only delivered orders bring money in, and the rest are counted by how they ended", async () => {
  mockPrisma.order.groupBy.mockResolvedValue([
    { status: "DELIVERED", _count: { _all: 60 } },
    { status: "RETURNED", _count: { _all: 40 } },
  ]);
  const by = { campaignId: "1200001" };
  const [campaign, ...rest] = await profits(
    ["DELIVERED", "DELIVERED", "CONFIRMED", "SHIPPED", "CANCELLED", "RETURNED"].map((status) => order(status, by)),
  );
  expect(rest).toEqual([]);
  // One order leaves 500 - 200 - 50 = 250.
  expect(campaign).toEqual({
    campaignId: "local-1", facebookCampaignId: "1200001", adAccountId: "acc", placed: 6, delivered: 2, inTransit: 2, cancelled: 1, returned: 1,
    deliveredMargin: 500, expectedMargin: 800, isCostEstimated: false,
  });
});

test("reads the campaign from its id, from an id or a name in utm_campaign, and from the ad of a chat", async () => {
  mockPrisma.facebookAd.findMany.mockResolvedValue([{ facebookAdId: "77", facebookAdset: { campaignId: "local-2" } }]);
  const found = await profits([
    order("DELIVERED", { campaignId: "1200001" }),
    order("DELIVERED", { campaignName: "1200001" }),
    order("DELIVERED", { platform: "facebook", campaignName: " winter shoes" }),
    order("DELIVERED", { platform: "messenger", campaignName: "إعلان فيسبوك (77)", adId: "77" }),
  ]);
  expect(found.map(({ campaignId, placed }) => [campaignId, placed])).toEqual([["local-1", 3], ["local-2", 1]]);
  expect(mockPrisma.facebookAd.findMany.mock.calls[0][0].where).toEqual({ companyId: "c1", facebookAdId: { in: ["77"] } });
});

test("leaves out orders it cannot place: a name two campaigns share, another platform, no campaign", async () => {
  expect(
    await profits([
      order("DELIVERED", { platform: "facebook", campaignName: "Offer" }),
      order("DELIVERED", { platform: "tiktok", campaignName: "Bags" }),
      order("DELIVERED", { source: "direct" }),
      order("DELIVERED", {}, { metadata: "not json" }),
    ]),
  ).toEqual([]);
  expect(mockPrisma.facebookAd.findMany).not.toHaveBeenCalled();
});

test("says when a product's cost had to be estimated", async () => {
  const items = [{ quantity: 2, price: 100, product: { cost: 0 }, productVariant: null }];
  const [campaign] = await profits([order("DELIVERED", { campaignId: "1200001" }, { total: 200, shipping: 0, orderItems: items })]);
  expect(campaign).toMatchObject({ deliveredMargin: 80, isCostEstimated: true });
});

test("answers for the account or the campaign asked about, within the company", async () => {
  const orders = [order("DELIVERED", { campaignId: "1200001" }), order("DELIVERED", { campaignId: "1200005" })];
  expect((await profits(orders)).map((row) => row.campaignId)).toEqual(["local-1"]);
  expect((await profits(orders, { campaignId: "other" })).map((row) => row.campaignId)).toEqual(["other"]);
  mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);
  expect(await profits(orders)).toEqual([]);
  mockPrisma.order.findMany.mock.calls.forEach(([query]) => expect(query.where.companyId).toBe("c1"));
  mockPrisma.facebookCampaign.findMany.mock.calls.forEach(([query]) => expect(query.where).toEqual({ companyId: "c1" }));
});

test("counts the orders of campaigns that are not saved here, once the sync had time to bring them", async () => {
  const at = (daysAgo) => ({ createdAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) });
  mockPrisma.order.findMany.mockResolvedValue([
    order("DELIVERED", { campaignId: "1209999" + "0".repeat(11), platform: "facebook" }, at(9)),
    order("SHIPPED", { campaignId: "1209999" + "0".repeat(11), platform: "facebook" }, at(0)),
    order("SHIPPED", { campaignName: "52512345678901" }, at(5)),
    order("SHIPPED", { campaignId: "120888800000000000" }, at(1)), // Started yesterday
    order("SHIPPED", { campaignId: "1766666666666666666", platform: "tiktok" }, at(5)),
    order("SHIPPED", { campaignName: "ramadan" }, at(5)),
    order("SHIPPED", { campaignId: "1200001" }, at(5)), // Saved
  ]);
  expect((await ask()).body.data.missing).toEqual({ campaigns: 2, orders: 3 });
  // A company with no ad account linked is told too.
  mockPrisma.facebookAdAccount.findFirst.mockResolvedValue(null);
  expect((await ask({})).body.data).toMatchObject({ missing: { campaigns: 2, orders: 3 }, campaigns: [] });
});

test("a request without a company reads nothing", async () => {
  expect((await ask({}, {})).statusCode).toBe(403);
  expect(mockPrisma.order.findMany).not.toHaveBeenCalled();
});
