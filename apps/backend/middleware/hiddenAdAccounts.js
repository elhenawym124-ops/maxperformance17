const { getSharedPrismaClient } = require("../services/sharedDatabase");
const { isHiddenAdAccount } = require("../utils/facebookAdAccountVisibility");
const { isAdAccountClosedToCompany } = require("../controller/facebookAds/_shared/accountHelpers");

const account = { facebookAdAccount: { select: { settings: true } } };
const byId = (metaKey, ids) => ({ OR: [{ id: { in: ids } }, { [metaKey]: { in: ids } }] });
/** The ad accounts that the company's own campaigns, ad sets or ads run on. */
const ACCOUNTS_OF = {
  campaign: async (prisma, companyId, ids) =>
    (await prisma.facebookCampaign.findMany({
      where: { companyId, ...byId("facebookCampaignId", ids) },
      select: account,
    })).map((item) => item.facebookAdAccount),
  adset: async (prisma, companyId, ids) =>
    (await prisma.facebookAdset.findMany({
      where: { facebookCampaign: { companyId }, ...byId("facebookAdSetId", ids) },
      select: { facebookCampaign: { select: account } },
    })).map((item) => item.facebookCampaign?.facebookAdAccount),
  ad: async (prisma, companyId, ids) =>
    (await prisma.facebookAd.findMany({
      where: { companyId, ...byId("facebookAdId", ids) },
      select: { facebookAdset: { select: { facebookCampaign: { select: account } } } },
    })).map((item) => item.facebookAdset?.facebookCampaign?.facebookAdAccount),
};

// Express matches paths in any letter case and decodes ids, so this does too.
const ITEM_PATH = /^\/(?:ai\/)?(campaign|adset|ad)s\/([^/]+)/i;

/** Every campaign, ad set and ad a request names: in its path, its fields, or a bulk list. */
function namedItems(req) {
  const fields = { ...req.query, ...req.body };
  const [, kind, id] = ITEM_PATH.exec(req.path || "") || [];
  const bulkKind = String(fields.entityType || fields.targetType || "").toLowerCase().replace("_", "").replace(/s$/, "");
  return [
    [kind?.toLowerCase(), id && [decodeURIComponent(id)]],
    ["campaign", fields.campaignId && [fields.campaignId]],
    ["adset", fields.adSetId && [fields.adSetId]],
    [bulkKind, fields.ids],
  ]
    .filter(([itemKind, ids]) => ACCOUNTS_OF[itemKind] && Array.isArray(ids))
    .map(([itemKind, ids]) => [itemKind, ids.map((value) => String(value).trim())]);
}

async function reachesHiddenAdAccount(req, companyId) {
  const named = req.query?.adAccountId || req.body?.adAccountId || req.body?.accountId;
  if (named && (await isAdAccountClosedToCompany(companyId, named))) return true;
  for (const [kind, ids] of namedItems(req)) {
    if ((await ACCOUNTS_OF[kind](getSharedPrismaClient(), companyId, ids)).some(isHiddenAdAccount)) return true;
  }
  return false;
}

/** Refuses a request that names an ad account the company hid, or anything that runs on it. */
async function refuseHiddenAdAccount(req, res, next) {
  try {
    const companyId = req.user?.companyId;
    // Without a company the lookup would read every company's accounts.
    if (!companyId || !(await reachesHiddenAdAccount(req, companyId))) return next();
    return res.status(403).json({
      success: false,
      code: "AD_ACCOUNT_HIDDEN",
      error: "هذا الحساب الإعلاني غير متاح في هذه الشركة",
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { refuseHiddenAdAccount };
