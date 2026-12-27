const { getAdGoal, isSalesGoal, getResultNames } = require("./facebookAdGoal");

const DECISION_STATUS = {
  NO_DATA: "NO_DATA",
  LEARNING: "LEARNING",
  SCALE: "SCALE",
  KILL: "KILL",
  WATCH: "WATCH",
  FIX_CREATIVE: "FIX_CREATIVE",
  FIX_LANDING: "FIX_LANDING",
  FIX_TRACKING: "FIX_TRACKING",
  FIX_OFFER: "FIX_OFFER",
};

// How an order ended, as the media buyer agent counts it too (facebook_ads.py). An order in any
// other state, a confirmed one included, is still on its way: neither sold nor lost.
const DELIVERED_STATUSES = new Set(["DELIVERED", "COMPLETED"]);
const CANCELLED_STATUSES = new Set(["CANCELLED", "CANCELED", "REJECTED"]);
const RETURNED_STATUSES = new Set(["RETURNED", "REFUNDED", "LOST"]);
const IGNORED_ORDER_STATUSES = ["DRAFT", "TRASH", "DUPLICATE_ORDER"];

const DAY_MS = 24 * 60 * 60 * 1000;
/** Orders of the last two weeks are left out of the delivery rate: many have not ended yet. */
const RATE_FROM_DAYS = 74;
const RATE_TO_DAYS = 14;
const RATE_MIN_ORDERS = 10;

function toNumber(value, fallback = 0) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(toNumber(value) * factor) / factor;
}

function parseJson(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string") return fallback;

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : fallback;
  } catch {
    return fallback;
  }
}

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeToken(value) {
  return normalizeText(value).toLowerCase();
}

function parseProductSlug(linkUrl) {
  try {
    const url = new URL(linkUrl);
    const parts = url.pathname.split("/").filter(Boolean);
    const productIndex = parts.findIndex((part) => part.toLowerCase() === "product");
    return productIndex >= 0 ? parts[productIndex + 1] || "" : "";
  } catch {
    return "";
  }
}

/** A cost of nothing is a cost nobody recorded: as zero it would turn the whole price into profit. */
function getRecordedCost(value) {
  const cost = Number(value);
  return Number.isFinite(cost) && cost > 0 ? cost : null;
}

function getAverageCost(values) {
  const costs = values.map(getRecordedCost).filter((cost) => cost !== null);
  if (!costs.length) return null;
  return costs.reduce((sum, cost) => sum + cost, 0) / costs.length;
}

function getOrderAttribution(order) {
  const metadata = parseJson(order?.metadata, {});
  const attribution = metadata.attribution || {};
  return attribution && typeof attribution === "object" && !Array.isArray(attribution)
    ? attribution
    : {};
}

function hasMatchingToken(value, candidates) {
  const normalizedValue = normalizeToken(value);
  return Boolean(
    normalizedValue &&
      candidates.some((candidate) => normalizeToken(candidate) === normalizedValue),
  );
}

function getOrderMatchStrength(order, ad) {
  const attribution = getOrderAttribution(order);
  const adSet = ad.facebookAdset || {};
  const campaign = adSet.facebookCampaign || {};

  if (
    hasMatchingToken(attribution.adId || attribution.ad_id, [
      ad.facebookAdId,
      ad.id,
    ])
  ) {
    return "AD";
  }

  if (
    hasMatchingToken(attribution.adSetId || attribution.adset_id || attribution.ad_set_id, [
      adSet.facebookAdSetId,
      adSet.id,
    ])
  ) {
    return "ADSET";
  }

  if (
    hasMatchingToken(attribution.campaignId || attribution.campaign_id || attribution.utm_id, [
      campaign.facebookCampaignId,
      campaign.id,
    ])
  ) {
    return "CAMPAIGN";
  }

  return null;
}

function getRecordedItemCost(item) {
  return (
    getRecordedCost(item.productVariant?.cost) ??
    getRecordedCost(item.product?.cost) ??
    getRecordedCost(item.basePrice) ??
    getRecordedCost(item.merchantPrice)
  );
}

function getOrderOutcome(status) {
  const value = normalizeText(status).toUpperCase();
  if (DELIVERED_STATUSES.has(value)) return "delivered";
  if (CANCELLED_STATUSES.has(value)) return "cancelled";
  return RETURNED_STATUSES.has(value) ? "returned" : "inTransit";
}

function summarizeOrders(orders) {
  const empty = () => ({ orders: 0, revenue: 0, cogs: 0, shipping: 0, units: 0, estimatedUnits: 0 });
  const summary = {
    placed: empty(),
    delivered: empty(),
    inTransit: empty(),
    cancelled: empty(),
    returned: empty(),
  };

  orders.forEach((order) => {
    const items = order.orderItems || [];
    for (const group of [summary.placed, summary[getOrderOutcome(order.status)]]) {
      group.orders += 1;
      group.revenue += toNumber(order.total);
      group.shipping += toNumber(order.shipping);
      items.forEach((item) => {
        const quantity = toNumber(item.quantity);
        const recordedCost = getRecordedItemCost(item);
        group.units += quantity;
        group.cogs += (recordedCost ?? toNumber(item.price) * 0.6) * quantity;
        if (recordedCost === null) group.estimatedUnits += quantity;
      });
    }
  });

  return summary;
}

/**
 * The share of the store's orders that reach the customer, from orders old enough to have ended.
 * Null when it cannot be told: too few orders, or a store that does not record deliveries.
 */
async function getStoreDeliveryRate(prisma, companyId) {
  const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);
  const groups = await prisma.order.groupBy({
    by: ["status"],
    where: {
      companyId,
      createdAt: { gte: daysAgo(RATE_FROM_DAYS), lte: daysAgo(RATE_TO_DAYS) },
      status: { notIn: IGNORED_ORDER_STATUSES },
    },
    _count: { _all: true },
  });
  const counts = { delivered: 0, cancelled: 0, returned: 0, inTransit: 0 };
  groups.forEach((group) => {
    counts[getOrderOutcome(group.status)] += group._count._all;
  });
  const ended = counts.delivered + counts.cancelled + counts.returned;
  const isRecorded = counts.delivered > 0 && ended >= counts.inTransit;
  return isRecorded && ended >= RATE_MIN_ORDERS ? counts.delivered / ended : null;
}

/**
 * What the ad's sales come to once its orders end. Meta counts a sale when it is placed. When the
 * store has at least half of those orders on this ad, their own outcomes are used, and the store's
 * rate only for those still on their way. Below that the ad is not tracked well enough.
 */
function expectDeliveries(summary, exactOrders, deliveryRate) {
  const { placed, delivered, inTransit } = exactOrders;
  const purchases = Math.max(toNumber(summary.purchases), placed.orders);
  const purchaseValue = Math.max(toNumber(summary.purchaseValue), placed.revenue);
  const hasOwnOrders = placed.orders > 0 && placed.orders * 2 >= purchases;
  const rate = deliveryRate ?? 1;
  const share = (key) =>
    hasOwnOrders && placed[key] > 0 ? (delivered[key] + inTransit[key] * rate) / placed[key] : rate;

  return {
    purchases,
    purchaseValue,
    hasOwnOrders,
    // Without a rate, orders still on their way are taken as if all of them arrive.
    knowsDelivery: deliveryRate !== null || (hasOwnOrders && inTransit.orders === 0),
    deliveredPurchases: purchases * share("orders"),
    deliveredValue: purchaseValue * share("revenue"),
  };
}

function getProductEconomics(product, relatedOrderStats, summary) {
  const productPrice = toNumber(product?.price);
  const productCost = getRecordedCost(product?.cost);
  const variantAverageCost = getAverageCost(
    (product?.productVariants || []).map((variant) => variant.cost),
  );
  const { placed } = relatedOrderStats;
  const unitRevenueFromOrders = placed.units > 0 ? placed.revenue / placed.units : 0;
  const unitCostFromOrders = placed.units > 0 ? placed.cogs / placed.units : 0;
  const price =
    productPrice ||
    unitRevenueFromOrders ||
    (summary.purchases > 0 ? toNumber(summary.purchaseValue) / summary.purchases : 0);
  const cost = productCost ?? variantAverageCost ?? (unitCostFromOrders || price * 0.6);
  const avgShipping = placed.orders > 0 ? placed.shipping / placed.orders : 0;
  const grossProfitPerPurchase = Math.max(0, price - cost - avgShipping);
  const targetCpa = grossProfitPerPurchase > 0 ? grossProfitPerPurchase * 0.8 : 0;
  const breakEvenRoas =
    grossProfitPerPurchase > 0 && price > 0 ? price / grossProfitPerPurchase : 0;
  const targetRoas = targetCpa > 0 && price > 0 ? price / targetCpa : 0;

  return {
    productId: product?.id || null,
    productName: product?.name || null,
    price: round(price),
    unitCost: round(cost),
    avgShipping: round(avgShipping),
    grossProfitPerPurchase: round(grossProfitPerPurchase),
    breakEvenCpa: round(grossProfitPerPurchase),
    targetCpa: round(targetCpa),
    breakEvenRoas: round(breakEvenRoas, 3),
    targetRoas: round(targetRoas, 3),
    costSource: productCost !== null
      ? "PRODUCT"
      : variantAverageCost !== null
        ? "VARIANT_AVERAGE"
        : unitCostFromOrders > 0
          ? "ORDER_ITEMS"
          : "ESTIMATED_60_PERCENT",
  };
}

function buildDecisionPayload(status, overrides = {}) {
  const defaults = {
    [DECISION_STATUS.NO_DATA]: {
      label: "لا توجد بيانات",
      tone: "slate",
      priority: "LOW",
      reason: "الإعلان لا يملك بيانات كافية لاتخاذ قرار.",
      nextAction: "زامن الإحصائيات أو وسّع الفترة.",
    },
    [DECISION_STATUS.LEARNING]: {
      label: "اتركه يتعلم",
      tone: "blue",
      priority: "LOW",
      reason: "العينة ما زالت صغيرة، والقرار الآن قد يقطع التعلم بدري.",
      nextAction: "راقب حتى يصل الإنفاق أو التحويلات للحد المناسب.",
    },
    [DECISION_STATUS.SCALE]: {
      label: "وسّع تدريجيًا",
      tone: "green",
      priority: "MEDIUM",
      reason: "الأداء أعلى من هدف الربحية ومعه حجم نتائج مناسب.",
      nextAction: "ارفع الميزانية 15-20% ثم راقب CPA لمدة 24-48 ساعة.",
    },
    [DECISION_STATUS.KILL]: {
      label: "مرشح للإيقاف",
      tone: "red",
      priority: "HIGH",
      reason: "الإعلان تعدى حدود الربحية أو صرف بدون نتيجة كافية.",
      nextAction: "أوقفه أو انقل الميزانية لنسخة رابحة بعد مراجعة التتبع.",
    },
    [DECISION_STATUS.WATCH]: {
      label: "راقب",
      tone: "amber",
      priority: "MEDIUM",
      reason: "الأداء غير كافٍ للتوسيع أو الإيقاف بثقة.",
      nextAction: "راجع breakdowns واستكمل المراقبة قبل تغيير الميزانية.",
    },
    [DECISION_STATUS.FIX_CREATIVE]: {
      label: "أصلح الكريتيف",
      tone: "amber",
      priority: "MEDIUM",
      reason: "الجمهور يرى الإعلان لكن معدل الضغط ضعيف.",
      nextAction: "اختبر Hook وصورة/فيديو أوضح قبل زيادة الإنفاق.",
    },
    [DECISION_STATUS.FIX_LANDING]: {
      label: "أصلح صفحة الهبوط",
      tone: "red",
      priority: "HIGH",
      reason: "يوجد تسريب بين الضغطات ومشاهدة صفحة الهبوط.",
      nextAction: "راجع سرعة الصفحة، الرابط، وحدث PageView/Landing Page View.",
    },
    [DECISION_STATUS.FIX_TRACKING]: {
      label: "أصلح التتبع",
      tone: "red",
      priority: "HIGH",
      reason: "بيانات الشراء أو Pixel/CAPI غير كافية للحكم على الربحية.",
      nextAction: "اختبر Pixel وCAPI وPurchase event قبل قرار الإيقاف أو التوسيع.",
    },
    [DECISION_STATUS.FIX_OFFER]: {
      label: "أصلح العرض",
      tone: "amber",
      priority: "MEDIUM",
      reason: "الإعلان يحصل على اهتمام لكن لا يحول لمشتريات كافية.",
      nextAction: "راجع السعر، الشحن، العرض، وخطوات checkout.",
    },
  };

  return { status, ...defaults[status], ...overrides };
}

function getConfidence({ economics, exactOrders, relatedOrders, summary, campaign }) {
  let score = 35;

  if (economics.productId) score += 15;
  if (economics.costSource !== "ESTIMATED_60_PERCENT") score += 20;
  if (exactOrders.delivered.orders > 0) score += 15;
  else if (relatedOrders.delivered.orders > 0) score += 8;
  if (summary.purchases >= 3 || summary.spend >= Math.max(100, economics.targetCpa || 0)) {
    score += 15;
  }
  if (/SALES|CONVERSIONS/i.test(campaign?.objective || "") && !campaign?.pixelId) {
    score -= 20;
  }

  const boundedScore = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score: boundedScore,
    level: boundedScore >= 75 ? "HIGH" : boundedScore >= 50 ? "MEDIUM" : "LOW",
  };
}

function chooseDecision({ summary, economics, exactOrders, relatedOrders, campaign, expected }) {
  const spend = toNumber(summary.spend);
  const { purchases, deliveredPurchases, deliveredValue } = expected;
  // Per order that reaches the customer: one that comes back brings nothing.
  const cpa = deliveredPurchases > 0 ? spend / deliveredPurchases : 0;
  const roas = spend > 0 ? deliveredValue / spend : 0;
  const costName = expected.knowsDelivery ? "تكلفة الأوردر المتسلّم" : "تكلفة الأوردر";
  const roasName = expected.knowsDelivery ? "ROAS بعد التسليم" : "ROAS";
  const linkClicks = toNumber(summary.linkClicks || summary.clicks);
  const landingPageViews = toNumber(summary.landingPageViews);
  const landingRate = linkClicks > 0 ? landingPageViews / linkClicks : 0;
  const targetCpa = toNumber(economics.targetCpa);
  const breakEvenCpa = toNumber(economics.breakEvenCpa);
  const targetRoas = toNumber(economics.targetRoas);
  const trackingGap = /SALES|CONVERSIONS/i.test(campaign?.objective || "") && !campaign?.pixelId;

  if (toNumber(summary.impressions) === 0 && spend === 0) {
    return buildDecisionPayload(DECISION_STATUS.NO_DATA);
  }

  if (trackingGap && (spend >= 50 || purchases === 0)) {
    return buildDecisionPayload(DECISION_STATUS.FIX_TRACKING, {
      reason: "الحملة هدفها مبيعات لكن Pixel غير واضح محليًا، فقرارات CPA/ROAS ممكن تكون مضللة.",
    });
  }

  if (linkClicks >= 20 && landingPageViews > 0 && landingRate < 0.65) {
    return buildDecisionPayload(DECISION_STATUS.FIX_LANDING, {
      reason: `نسبة Landing Page Views من الضغطات ${round(landingRate * 100)}% فقط.`,
    });
  }

  if (toNumber(summary.impressions) >= 1000 && toNumber(summary.ctr) > 0 && toNumber(summary.ctr) < 1) {
    return buildDecisionPayload(DECISION_STATUS.FIX_CREATIVE, {
      reason: `CTR الحالي ${round(summary.ctr)}% أقل من الحد الصحي المبدئي 1%.`,
    });
  }

  if (purchases >= 3 && targetCpa > 0 && cpa <= targetCpa && roas >= targetRoas) {
    return buildDecisionPayload(DECISION_STATUS.SCALE, {
      reason: `${costName} ${round(cpa)} أقل من الهدف ${round(targetCpa)} و${roasName} ${round(roas, 2)}x فوق الهدف.`,
    });
  }

  if (deliveredPurchases > 0 && breakEvenCpa > 0 && cpa > breakEvenCpa * 1.15) {
    return buildDecisionPayload(DECISION_STATUS.KILL, {
      reason: `${costName} ${round(cpa)} أعلى من نقطة التعادل ${round(breakEvenCpa)}.`,
    });
  }

  if (purchases >= 3 && deliveredPurchases === 0 && spend >= Math.max(100, targetCpa * 1.25)) {
    return buildDecisionPayload(DECISION_STATUS.KILL, {
      reason: `صرف ${round(spend)} وكل أوردرات الإعلان اتلغت أو رجعت.`,
    });
  }

  if (purchases === 0 && targetCpa > 0 && spend >= Math.max(100, targetCpa * 1.25)) {
    return buildDecisionPayload(DECISION_STATUS.KILL, {
      reason: `صرف ${round(spend)} بدون Purchase وتجاوز حد الاختبار المبني على هامش المنتج.`,
    });
  }

  if (purchases === 0 && spend >= 100) {
    return buildDecisionPayload(DECISION_STATUS.FIX_OFFER);
  }

  if (spend < Math.max(100, targetCpa || 0) && purchases < 3) {
    return buildDecisionPayload(DECISION_STATUS.LEARNING);
  }

  const hasRelatedOrders = relatedOrders.delivered.orders > exactOrders.delivered.orders;
  return buildDecisionPayload(DECISION_STATUS.WATCH, {
    reason: hasRelatedOrders
      ? "يوجد طلبات مرتبطة بالحملة/المجموعة لكن ليست منسوبة للإعلان بدقة."
      : "الأرقام لا تكفي لقرار توسع أو إيقاف بثقة.",
  });
}

function getUsualCost({ summary, campaignSummary, previousSummary }) {
  const fromCampaign = toNumber(campaignSummary?.primaryResult) > toNumber(summary.primaryResult);
  const source = fromCampaign ? campaignSummary : previousSummary;
  const isSameType = source?.primaryResultType === summary.primaryResultType;
  return {
    cost: isSameType ? toNumber(source?.costPerResult) : 0,
    whose: fromCampaign ? "متوسط الحملة" : "الفترة السابقة",
  };
}

function getKnownCost(source, summary) {
  return source?.primaryResultType === summary.primaryResultType
    ? round(toNumber(source?.costPerResult))
    : 0;
}

function getResultConfidence(summary) {
  const results = toNumber(summary.primaryResult);
  let score = 40;
  if (toNumber(summary.spend) >= 100) score += 20;
  if (results >= 50) score += 20;
  else if (results >= 10) score += 10;
  return {
    score,
    level: score >= 75 ? "HIGH" : score >= 50 ? "MEDIUM" : "LOW",
  };
}

function chooseResultDecision({ summary, campaignSummary, previousSummary }) {
  const spend = toNumber(summary.spend);
  const impressions = toNumber(summary.impressions);
  const ctr = toNumber(summary.ctr);
  const results = toNumber(summary.primaryResult);
  const cost = toNumber(summary.costPerResult);
  const type = summary.primaryResultType;
  const names = getResultNames(type);

  if (impressions === 0 && spend === 0) {
    return buildDecisionPayload(DECISION_STATUS.NO_DATA);
  }

  if (type !== "REACH" && type !== "VIDEO_VIEW" && impressions >= 1000 && ctr > 0 && ctr < 1) {
    return buildDecisionPayload(DECISION_STATUS.FIX_CREATIVE, {
      reason: `CTR الحالي ${round(summary.ctr)}% أقل من الحد الصحي المبدئي 1%.`,
    });
  }

  if (results === 0 && spend >= 100) {
    return buildDecisionPayload(DECISION_STATUS.FIX_OFFER, {
      label: "أصلح الإعلان",
      reason: `صرف ${round(spend)} من غير ${names.none}.`,
      nextAction:
        type === "MESSAGE"
          ? "راجع زرار المحادثة والعرض ورسالة الترحيب."
          : "راجع الكريتيف والجمهور.",
    });
  }

  if (spend < 100) {
    return buildDecisionPayload(DECISION_STATUS.LEARNING);
  }

  const { cost: usual, whose } = getUsualCost({ summary, campaignSummary, previousSummary });
  const sentence = (comparison) =>
    `تكلفة ${names.one} ${round(cost)} ${comparison} ${whose} ${round(usual)}.`;

  if (usual > 0 && results >= 10 && cost <= usual * 0.8) {
    return buildDecisionPayload(DECISION_STATUS.SCALE, {
      reason: sentence("أقل من"),
      nextAction: `ارفع الميزانية 15-20% وراقب تكلفة ${names.one} لمدة 24-48 ساعة.`,
    });
  }

  if (usual > 0 && cost >= usual * 1.25) {
    return buildDecisionPayload(DECISION_STATUS.WATCH, {
      reason: sentence("أعلى من"),
      nextAction: "جرّب كريتيف أو جمهور جديد قبل زيادة الميزانية.",
    });
  }

  return buildDecisionPayload(DECISION_STATUS.WATCH, {
    label: "مستقر",
    tone: "blue",
    priority: "LOW",
    reason:
      usual > 0
        ? `تكلفة ${names.one} ${round(cost)} قريبة من ${whose}.`
        : `تكلفة ${names.one} ${round(cost)}.`,
    nextAction: "كمّل وراقب التكلفة.",
  });
}

async function resolveProduct(prisma, companyId, ad, preFetchedProductMap) {
  if (preFetchedProductMap) {
    const byId = preFetchedProductMap.get(ad?.productId);
    if (byId) return byId;
    const slug = parseProductSlug(ad?.linkUrl);
    if (slug) {
      const bySlug = preFetchedProductMap.get(slug);
      if (bySlug) return bySlug;
    }
    return null;
  }

  if (ad?.productId) {
    const product = await prisma.product.findFirst({
      where: { id: ad.productId, companyId },
      include: {
        productVariants: {
          select: { cost: true, price: true },
        },
      },
    });
    if (product) return product;
  }

  const productSlug = parseProductSlug(ad?.linkUrl);
  if (!productSlug) return null;

  return prisma.product.findFirst({
    where: { companyId, slug: productSlug },
    include: {
      productVariants: {
        select: { cost: true, price: true },
      },
    },
  });
}

async function getRelatedOrders(prisma, companyId, ad, dateRange) {
  const orders = await prisma.order.findMany({
    where: {
      companyId,
      createdAt: {
        gte: dateRange.rangeStart,
        lte: dateRange.rangeEnd,
      },
      status: { notIn: IGNORED_ORDER_STATUSES },
    },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      total: true,
      shipping: true,
      metadata: true,
      createdAt: true,
      orderItems: {
        include: {
          product: {
            select: { id: true, name: true, price: true, cost: true },
          },
          productVariant: {
            select: { id: true, price: true, cost: true },
          },
        },
      },
    },
  });

  const exact = [];
  const related = [];

  orders.forEach((order) => {
    const strength = getOrderMatchStrength(order, ad);
    if (strength === "AD") {
      exact.push(order);
      related.push(order);
    } else if (strength === "ADSET" || strength === "CAMPAIGN") {
      related.push(order);
    }
  });

  return {
    exact,
    related,
  };
}

async function buildAdDecisionForAd({
  prisma,
  companyId,
  ad,
  summary,
  campaignSummary,
  previousSummary,
  dateRange,
  preFetchedOrders,
  preFetchedProductMap,
  deliveryRate,
}) {
  const campaign = ad?.facebookAdset?.facebookCampaign || {};
  const product = await resolveProduct(prisma, companyId, ad, preFetchedProductMap);
  const orders = preFetchedOrders
    ? (() => {
        const exact = [];
        const related = [];
        preFetchedOrders.forEach((order) => {
          const strength = getOrderMatchStrength(order, ad);
          if (strength === "AD") {
            exact.push(order);
            related.push(order);
          } else if (strength === "ADSET" || strength === "CAMPAIGN") {
            related.push(order);
          }
        });
        return { exact, related };
      })()
    : await getRelatedOrders(prisma, companyId, ad, dateRange);
  const exactOrders = summarizeOrders(orders.exact);
  const relatedOrders = summarizeOrders(orders.related);
  const economics = getProductEconomics(product, relatedOrders, summary || {});
  const storeRate =
    deliveryRate === undefined ? await getStoreDeliveryRate(prisma, companyId) : deliveryRate;
  const expected = expectDeliveries(summary || {}, exactOrders, storeRate);
  const judgedByResults = !isSalesGoal(getAdGoal(campaign, ad?.facebookAdset));
  const baseDecision = judgedByResults
    ? chooseResultDecision({ summary: summary || {}, campaignSummary, previousSummary })
    : chooseDecision({
        summary: summary || {},
        economics,
        exactOrders,
        relatedOrders,
        campaign,
        campaignSummary,
        expected,
      });
  const confidence = judgedByResults
    ? getResultConfidence(summary || {})
    : getConfidence({
        economics,
        exactOrders,
        relatedOrders,
        summary: summary || {},
        campaign,
      });
  // Most sales of a messages ad are closed in the chat, unseen by Meta. A profit from the few it
  // knows would be a loss that is not there.
  const knowsProfit =
    !judgedByResults || (toNumber(summary?.purchases) > 0 && expected.hasOwnOrders);
  const spend = toNumber(summary?.spend);
  const { delivered, placed } = exactOrders;
  const costPerOrder = expected.hasOwnOrders
    ? { cogs: placed.cogs / placed.orders, shipping: placed.shipping / placed.orders }
    : { cogs: economics.unitCost, shipping: economics.avgShipping };
  const cogs = costPerOrder.cogs * expected.deliveredPurchases;
  const shipping = costPerOrder.shipping * expected.deliveredPurchases;

  return {
    ...baseDecision,
    confidence,
    judgedBy: judgedByResults ? "RESULTS" : "PURCHASES",
    metrics: {
      spend: round(spend),
      purchases: round(expected.purchases, 0),
      purchaseValue: round(expected.purchaseValue),
      // From here on, only what is expected to reach the customer counts.
      cpa: expected.deliveredPurchases > 0 ? round(spend / expected.deliveredPurchases) : 0,
      roas: spend > 0 ? round(expected.deliveredValue / spend, 3) : 0,
      estimatedCogs: round(cogs),
      estimatedShipping: round(shipping),
      estimatedProfit: knowsProfit
        ? round(expected.deliveredValue - cogs - shipping - spend)
        : null,
      // What the delivered orders alone have brought so far. Null when the ad's orders are not known.
      deliveredProfit: expected.hasOwnOrders && knowsProfit
        ? round(delivered.revenue - delivered.cogs - delivered.shipping - spend)
        : null,
      deliveryRate: storeRate === null ? null : round(storeRate, 3),
      ctr: round(summary?.ctr),
      frequency: round(summary?.frequency),
      results: round(summary?.primaryResult, 0),
      resultType: summary?.primaryResultType || null,
      costPerResult: round(summary?.costPerResult),
      campaignCostPerResult: getKnownCost(campaignSummary, summary || {}),
      previousCostPerResult: getKnownCost(previousSummary, summary || {}),
    },
    economics,
    attribution: {
      exactOrders: placed.orders,
      exactDeliveredOrders: delivered.orders,
      exactInTransitOrders: exactOrders.inTransit.orders,
      relatedOrders: relatedOrders.placed.orders,
      relatedDeliveredOrders: relatedOrders.delivered.orders,
      cancelledOrders: relatedOrders.cancelled.orders,
      returnedOrders: relatedOrders.returned.orders,
    },
    tracking: {
      pixelId: campaign?.pixelId || null,
      hasPixel: Boolean(campaign?.pixelId),
      productLinked: Boolean(economics.productId),
      costSource: economics.costSource,
    },
  };
}

module.exports = {
  DECISION_STATUS,
  IGNORED_ORDER_STATUSES,
  buildAdDecisionForAd,
  getOrderAttribution,
  getStoreDeliveryRate,
  summarizeOrders,
};
