const {
  buildAdDecisionForAd,
  getStoreDeliveryRate,
} = require("../../services/facebookAdsDecisionService");

const dateRange = {
  rangeStart: new Date("2026-05-01T00:00:00.000Z"),
  rangeEnd: new Date("2026-05-08T23:59:59.999Z"),
};

const baseProduct = {
  id: "product_1",
  name: "Sparkle Sneakers",
  price: 500,
  cost: 200,
  productVariants: [],
};

function buildPrisma({ product = baseProduct, orders = [], ended = {} } = {}) {
  return {
    product: {
      findFirst: jest.fn().mockResolvedValue(product),
    },
    order: {
      findMany: jest.fn().mockResolvedValue(orders),
      groupBy: jest.fn().mockResolvedValue(
        Object.entries(ended).map(([status, count]) => ({ status, _count: { _all: count } })),
      ),
    },
  };
}

function buildAd(overrides = {}) {
  return {
    id: "local_ad_1",
    productId: "product_1",
    facebookAdId: "meta_ad_1",
    linkUrl: "https://swan.maxp.online/product/sparkle-sneakers-3",
    facebookAdset: {
      id: "local_adset_1",
      facebookAdSetId: "meta_adset_1",
      facebookCampaign: {
        id: "local_campaign_1",
        facebookCampaignId: "meta_campaign_1",
        objective: "OUTCOME_SALES",
        pixelId: "pixel_1",
      },
    },
    ...overrides,
  };
}

function buildOrder({
  status = "DELIVERED",
  total = 500,
  shipping = 0,
  adId = "meta_ad_1",
} = {}) {
  return {
    id: `order_${Math.random()}`,
    orderNumber: "S-1001",
    status,
    total,
    shipping,
    metadata: JSON.stringify({
      attribution: {
        source: "facebook",
        adId,
        adSetId: "meta_adset_1",
        campaignId: "meta_campaign_1",
      },
    }),
    orderItems: [
      {
        quantity: 1,
        price: 500,
        basePrice: null,
        merchantPrice: null,
        product: {
          id: "product_1",
          name: "Sparkle Sneakers",
          price: 500,
          cost: 200,
        },
        productVariant: null,
      },
    ],
  };
}

describe("facebookAdsDecisionService", () => {
  test("marks profitable ads as scale candidates", async () => {
    const prisma = buildPrisma({
      orders: [
        buildOrder(),
        buildOrder(),
        buildOrder(),
        buildOrder(),
      ],
    });

    const decision = await buildAdDecisionForAd({
      prisma,
      companyId: "company_1",
      ad: buildAd(),
      dateRange,
      summary: {
        impressions: 5000,
        clicks: 250,
        linkClicks: 220,
        landingPageViews: 200,
        spend: 300,
        purchases: 4,
        purchaseValue: 2000,
        ctr: 5,
        frequency: 1.7,
      },
    });

    expect(decision.status).toBe("SCALE");
    expect(decision.economics.targetCpa).toBe(240);
    expect(decision.metrics.estimatedProfit).toBe(900);
    expect(decision.attribution.exactDeliveredOrders).toBe(4);
  });

  test("marks ads that pass product-margin spend without purchases as kill candidates", async () => {
    const prisma = buildPrisma();

    const decision = await buildAdDecisionForAd({
      prisma,
      companyId: "company_1",
      ad: buildAd(),
      dateRange,
      summary: {
        impressions: 4000,
        clicks: 120,
        linkClicks: 100,
        landingPageViews: 90,
        spend: 320,
        purchases: 0,
        purchaseValue: 0,
        ctr: 3,
        frequency: 1.2,
      },
    });

    expect(decision.status).toBe("KILL");
    expect(decision.economics.breakEvenCpa).toBe(300);
    expect(decision.metrics.estimatedProfit).toBe(-320);
  });

  test("gates sales decisions when tracking is missing", async () => {
    const prisma = buildPrisma();

    const decision = await buildAdDecisionForAd({
      prisma,
      companyId: "company_1",
      ad: buildAd({
        facebookAdset: {
          id: "local_adset_1",
          facebookAdSetId: "meta_adset_1",
          facebookCampaign: {
            id: "local_campaign_1",
            facebookCampaignId: "meta_campaign_1",
            objective: "OUTCOME_SALES",
            pixelId: null,
          },
        },
      }),
      dateRange,
      summary: {
        impressions: 1000,
        clicks: 40,
        linkClicks: 35,
        landingPageViews: 30,
        spend: 60,
        purchases: 0,
        purchaseValue: 0,
        ctr: 4,
        frequency: 1.1,
      },
    });

    expect(decision.status).toBe("FIX_TRACKING");
    expect(decision.tracking.hasPixel).toBe(false);
  });

  const summary = {
    impressions: 5000,
    clicks: 250,
    linkClicks: 220,
    landingPageViews: 200,
    ctr: 5,
    frequency: 1.7,
    spend: 600,
    purchases: 10,
    purchaseValue: 5000,
  };
  const orders = (counts) =>
    Object.entries(counts).flatMap(([status, count]) =>
      Array.from({ length: count }, () => buildOrder({ status, shipping: 50 })),
    );
  const decide = (setup, figures = {}) =>
    buildAdDecisionForAd({
      prisma: buildPrisma(setup),
      companyId: "company_1",
      ad: buildAd(),
      dateRange,
      summary: { ...summary, ...figures },
    });

  describe("profit after delivery", () => {
    test("cancelled and returned orders bring nothing, whatever Meta counted", async () => {
      const decision = await decide({ orders: orders({ DELIVERED: 3, CANCELLED: 5, RETURNED: 2 }) });
      // 3 x (500 - 200 - 50) - 600
      expect(decision.metrics.deliveredProfit).toBe(150);
      expect(decision.metrics.estimatedProfit).toBe(150);
      expect(decision.metrics.purchases).toBe(10);
      expect(decision.metrics.cpa).toBe(200);
      expect(decision.metrics.roas).toBe(2.5);
    });

    test("a confirmed or shipped order is on its way, not delivered", async () => {
      const decision = await decide({
        orders: orders({ DELIVERED: 2, CONFIRMED: 4, SHIPPED: 4 }),
        ended: { DELIVERED: 60, RETURNED: 40 },
      });
      expect(decision.attribution).toMatchObject({
        exactOrders: 10,
        exactDeliveredOrders: 2,
        exactInTransitOrders: 8,
      });
      expect(decision.metrics.deliveredProfit).toBe(-100);
      // 2 + 8 x 60% = 6.8 orders reach the customer
      expect(decision.metrics.estimatedProfit).toBe(1100);
      expect(decision.metrics.deliveryRate).toBe(0.6);
    });

    test("orders the store cannot tie to the ad are judged by the store's delivery rate", async () => {
      const decision = await decide({
        orders: orders({ DELIVERED: 2 }),
        ended: { DELIVERED: 50, CANCELLED: 50 },
      });
      expect(decision.metrics.deliveredProfit).toBeNull();
      // 5 of the 10 sales Meta counted: 5 x (500 - 200 - 50) - 600
      expect(decision.metrics.estimatedProfit).toBe(650);
    });

    test("a store that does not record deliveries keeps Meta's figures, and no rate is claimed", async () => {
      const decision = await decide({ ended: { CONFIRMED: 900, DELIVERED: 5, CANCELLED: 40 } });
      expect(decision.metrics.deliveryRate).toBeNull();
      expect(decision.metrics.deliveredProfit).toBeNull();
      expect(decision.metrics.estimatedProfit).toBe(2400);
      expect(decision.status).toBe("SCALE");
      expect(decision.reason).not.toContain("التسليم");
    });

    test("does not advise more budget for an ad whose orders come back", async () => {
      const returned = await decide({ orders: orders({ DELIVERED: 2, RETURNED: 8 }) }, { spend: 900 });
      expect(returned.status).toBe("KILL");
      const lost = await decide({ orders: orders({ CANCELLED: 10 }) });
      expect(lost.status).toBe("KILL");
      expect(lost.metrics.cpa).toBe(0);
      const delivered = await decide({ orders: orders({ DELIVERED: 9, RETURNED: 1 }) });
      expect(delivered.status).toBe("SCALE");
    });

    test.each([[null], [0]])("a product cost of %s is estimated, not taken as free", async (cost) => {
      const list = orders({ DELIVERED: 10 });
      list.forEach((order) => { order.orderItems[0].product.cost = cost; });
      const decision = await decide({ product: { ...baseProduct, cost }, orders: list });
      expect(decision.metrics.estimatedCogs).toBe(3000);
      expect(decision.metrics.deliveredProfit).toBe(900);
      expect(decision.economics.unitCost).toBe(300);
    });

    test("says the cost is an estimate when neither the product nor its orders have one", async () => {
      const decision = await decide({ product: { ...baseProduct, cost: null } });
      expect(decision.economics.costSource).toBe("ESTIMATED_60_PERCENT");
    });
  });

  describe("getStoreDeliveryRate", () => {
    const rate = (ended) => getStoreDeliveryRate(buildPrisma({ ended }), "company_1");

    test("is the share delivered of the orders that ended", async () => {
      expect(await rate({ DELIVERED: 30, COMPLETED: 10, CANCELLED: 6, RETURNED: 3, LOST: 1, SHIPPED: 9 })).toBe(0.8);
    });

    test.each([
      ["too few orders", { DELIVERED: 5, CANCELLED: 4 }],
      ["deliveries never recorded", { CANCELLED: 80, CONFIRMED: 20 }],
      ["deliveries rarely recorded", { DELIVERED: 20, CANCELLED: 20, CONFIRMED: 300 }],
      ["no orders", {}],
    ])("is not told with %s", async (_name, ended) => {
      expect(await rate(ended)).toBeNull();
    });

    test("leaves out the last two weeks, and only looks in the company", async () => {
      const prisma = buildPrisma();
      await getStoreDeliveryRate(prisma, "company_1");
      const { where } = prisma.order.groupBy.mock.calls[0][0];
      const daysAgo = (date) => Math.round((Date.now() - date) / 86400000);
      expect(where.companyId).toBe("company_1");
      expect([daysAgo(where.createdAt.gte), daysAgo(where.createdAt.lte)]).toEqual([74, 14]);
      expect(where.status.notIn).toEqual(["DRAFT", "TRASH", "DUPLICATE_ORDER"]);
    });
  });
});
