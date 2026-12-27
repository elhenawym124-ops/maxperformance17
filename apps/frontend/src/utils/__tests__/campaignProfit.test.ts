import { describe, expect, it } from "vitest";
import { formatProfit, getCampaignProfit, getOrdersByCampaign } from "../campaignProfit";

const orders = {
  campaignId: "c1", facebookCampaignId: "120", placed: 10, delivered: 4, inTransit: 3, cancelled: 2, returned: 1,
  deliveredMargin: 1000, expectedMargin: 1600, isCostEstimated: false,
};
const SALES = "OUTCOME_SALES";

describe("getCampaignProfit", () => {
  it("takes the campaign's spend off what its orders brought in", () => {
    expect(getCampaignProfit(orders, { spend: 1200, purchases: 12 }, SALES, true)).toEqual({
      delivered: -200, expected: 400, costPerDelivered: 300,
    });
    expect(
      getCampaignProfit({ ...orders, delivered: 0 }, { spend: 1200, purchases: 12 }, SALES, true)?.costPerDelivered,
    ).toBeNull();
  });

  it("says nothing when it would be a loss that is not there", () => {
    expect(getCampaignProfit(orders, { spend: 1200, purchases: 21 }, SALES, true)).toBeNull();
    expect(getCampaignProfit(orders, { spend: 1200, purchases: 0 }, "OUTCOME_ENGAGEMENT", true)).toBeNull();
    expect(getCampaignProfit(orders, { spend: 1200, purchases: 0 }, SALES, true)).not.toBeNull();
    expect(getCampaignProfit(orders, { spend: 30, purchases: 12 }, SALES, false)).toBeNull();
    expect(getCampaignProfit(undefined, { spend: 1200, purchases: 0 }, SALES, true)).toBeNull();
    expect(getCampaignProfit(orders, undefined, SALES, true)).toBeNull();
  });
});

it("finds a campaign's orders by its own id and by Meta's", () => {
  const map = getOrdersByCampaign({ currency: "EGP", deliveryRate: null, campaigns: [orders] });
  expect([map.get("c1"), map.get("120"), map.get("")]).toEqual([orders, orders, undefined]);
});

it("keeps the minus and the estimate mark beside the number in Arabic text", () => {
  expect(formatProfit(1650, "EGP")).toBe("1,650.00 ج.م");
  expect(formatProfit(-100, "EGP")).toBe("\u200E-100.00 ج.م");
  expect(formatProfit(1020, "EGP", true)).toBe("\u200E≈ 1,020.00 ج.م");
});
