/**
 * What a campaign's orders brought in, once they reach the customer. Spend is not taken off here:
 * the pages already have it from Meta for the same days.
 */
const {
  IGNORED_ORDER_STATUSES,
  getOrderAttribution,
  getStoreDeliveryRate,
  summarizeOrders,
} = require("./facebookAdsDecisionService");

const NAME_LENGTH = 160; // As stored on the order (utils/orderAttribution.js).
const OTHER_PLATFORMS = new Set(["google", "tiktok", "youtube", "snapchat"]);
const META_ID = /^\d{13,20}$/;
/** The daily sync saves a new campaign within a day. Before that it is late, not missing. */
const MISSING_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

const toKey = (value) => String(value ?? "").trim().toLowerCase();
const toNameKey = (value) => toKey(String(value ?? "").trim().slice(0, NAME_LENGTH));

function indexCampaigns(campaigns) {
  const byId = new Map();
  const byName = new Map();
  campaigns.forEach(({ id, facebookCampaignId, name }) => {
    byId.set(toKey(id), id);
    if (facebookCampaignId) byId.set(toKey(facebookCampaignId), id);
    // Two campaigns with one name: the order cannot tell which.
    const nameKey = toNameKey(name);
    if (nameKey) byName.set(nameKey, byName.has(nameKey) ? null : id);
  });
  return { byId, byName };
}

/** Links carry the campaign as an id or as a name, both in utm_campaign. */
const getCampaignIds = (attribution) => [
  attribution.campaignId,
  attribution.campaign_id,
  attribution.utm_id,
  attribution.campaignName,
];

/** Chat orders carry only the ad. */
function findCampaignId(attribution, { byId, byName, byAdId }) {
  for (const id of getCampaignIds(attribution)) {
    const match = byId.get(toKey(id));
    if (match) return match;
  }
  const adMatch = byAdId.get(toKey(attribution.adId || attribution.ad_id));
  if (adMatch) return adMatch;
  if (OTHER_PLATFORMS.has(toKey(attribution.platform))) return null;
  return byName.get(toNameKey(attribution.campaignName)) || null;
}

/** Orders whose Meta campaign is not saved: its ad account is not linked, or the campaign was archived. */
function countMissingCampaigns(orders) {
  const byId = new Map();
  orders.forEach(({ order, attribution }) => {
    if (OTHER_PLATFORMS.has(toKey(attribution.platform))) return;
    const id = getCampaignIds(attribution).map(toKey).find((value) => META_ID.test(value));
    if (!id) return;
    const campaign = byId.get(id) || { orders: 0, firstAt: Infinity };
    campaign.orders += 1;
    campaign.firstAt = Math.min(campaign.firstAt, new Date(order.createdAt).getTime());
    byId.set(id, campaign);
  });
  const missing = [...byId.values()].filter(({ firstAt }) => firstAt < Date.now() - MISSING_AFTER_MS);
  return {
    campaigns: missing.length,
    orders: missing.reduce((sum, campaign) => sum + campaign.orders, 0),
  };
}

async function getCampaignsByAdId(prisma, companyId, orders) {
  const adIds = [
    ...new Set(
      orders
        .map(({ attribution }) => String(attribution.adId || attribution.ad_id || "").trim())
        .filter(Boolean),
    ),
  ];
  if (!adIds.length) return new Map();
  const ads = await prisma.facebookAd.findMany({
    where: { companyId, facebookAdId: { in: adIds } },
    select: { facebookAdId: true, facebookAdset: { select: { campaignId: true } } },
  });
  return new Map(ads.map((ad) => [toKey(ad.facebookAdId), ad.facebookAdset?.campaignId]));
}

const getMargin = ({ revenue, cogs, shipping }) => revenue - cogs - shipping;
const round = (value) => Math.round(value * 100) / 100;

/** One entry per campaign that has orders, for the days given. */
async function getCampaignOrders({ prisma, companyId, dateRange }) {
  const [campaigns, rows, deliveryRate] = await Promise.all([
    prisma.facebookCampaign.findMany({
      where: { companyId },
      select: { id: true, facebookCampaignId: true, name: true, adAccountId: true },
    }),
    prisma.order.findMany({
      where: {
        companyId,
        createdAt: { gte: dateRange.rangeStart, lte: dateRange.rangeEnd },
        status: { notIn: IGNORED_ORDER_STATUSES },
        metadata: { contains: '"attribution"' },
      },
      select: {
        status: true,
        createdAt: true,
        total: true,
        shipping: true,
        metadata: true,
        orderItems: {
          select: {
            quantity: true,
            price: true,
            basePrice: true,
            merchantPrice: true,
            product: { select: { cost: true } },
            productVariant: { select: { cost: true } },
          },
        },
      },
    }),
    getStoreDeliveryRate(prisma, companyId),
  ]);

  const orders = rows.map((order) => ({ order, attribution: getOrderAttribution(order) }));
  const index = {
    ...indexCampaigns(campaigns),
    byAdId: await getCampaignsByAdId(prisma, companyId, orders),
  };
  const ordersByCampaign = new Map();
  const unmatched = [];
  orders.forEach((entry) => {
    const campaignId = findCampaignId(entry.attribution, index);
    if (!campaignId) {
      unmatched.push(entry);
      return;
    }
    if (!ordersByCampaign.has(campaignId)) ordersByCampaign.set(campaignId, []);
    ordersByCampaign.get(campaignId).push(entry.order);
  });

  return {
    deliveryRate,
    missing: countMissingCampaigns(unmatched),
    campaigns: campaigns
      .filter(({ id }) => ordersByCampaign.has(id))
      .map(({ id, facebookCampaignId, adAccountId }) => {
        const summary = summarizeOrders(ordersByCampaign.get(id));
        const deliveredMargin = getMargin(summary.delivered);
        return {
          campaignId: id,
          facebookCampaignId,
          adAccountId,
          placed: summary.placed.orders,
          delivered: summary.delivered.orders,
          inTransit: summary.inTransit.orders,
          cancelled: summary.cancelled.orders,
          returned: summary.returned.orders,
          deliveredMargin: round(deliveredMargin),
          // Without a rate, orders still on their way are taken as if all of them arrive.
          expectedMargin: round(deliveredMargin + getMargin(summary.inTransit) * (deliveryRate ?? 1)),
          isCostEstimated: summary.delivered.estimatedUnits + summary.inTransit.estimatedUnits > 0,
        };
      }),
  };
}

module.exports = { getCampaignOrders };
