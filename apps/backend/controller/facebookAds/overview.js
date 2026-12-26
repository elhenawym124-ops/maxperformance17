const { getSharedPrismaClient, FacebookAdsService } = require("./_shared/dependencies");
const { getCompanyAdsAccessToken } = require("./_shared/tokens");
const { buildAdAccountBillingHealth, normalizeAdAccountId } = require("./_shared/accountHelpers");
const {
  addMetaInsightToTotals,
  createEmptyPerformanceTotals,
  withDerivedPerformance,
} = require("./_shared/insightsHelpers");
const { isHiddenAdAccount } = require("../../utils/facebookAdAccountVisibility");

/** First and last day of each period, in days before today. */
const PERIODS = { today: [0, 0], yesterday: [1, 1], last_7d: [6, 0] };
const DEFAULT_TIME_ZONE = "Africa/Cairo";
const STORED_BALANCE = 20; // Meta's funding source type of a prepaid account
const ACCOUNTS_AT_ONCE = 4;
const ACCOUNT_TIMEOUT_MS = 20 * 1000;
const CACHE_TTL_MS = 60 * 1000;
const cache = new Map();

/** An ad account's day starts at its own midnight, not the server's. */
function periodDates(period, timeZone) {
  const day = (daysAgo) => {
    const at = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    try {
      return at.toLocaleDateString("sv-SE", { timeZone: timeZone || DEFAULT_TIME_ZONE });
    } catch {
      return at.toLocaleDateString("sv-SE", { timeZone: DEFAULT_TIME_ZONE });
    }
  };
  const [first, last] = PERIODS[period];
  return { since: day(first), until: day(last) };
}

/** What Meta says now. Null when it does not answer: zeros would read as "nothing was spent". */
async function readFromMeta(saved, listed, companyToken, period) {
  let token = companyToken;
  let remote = listed;
  if (!remote) {
    // Not in the company login's list: it may belong to another login the company connected.
    token = (await getCompanyAdsAccessToken(saved.companyId, saved.accountId)) || companyToken;
    const single = await new FacebookAdsService(token).getAdAccount(saved.accountId);
    remote = single.success ? single.data : null;
  }
  if (!remote) return null;

  const ads = new FacebookAdsService(token, saved.accountId);
  const [insights, campaigns] = await Promise.all([
    ads.getCampaignInsightsSummary(
      saved.accountId,
      periodDates(period, remote.timezone_name || saved.timezone),
    ),
    ads.getCampaigns(saved.accountId, ["name", "effective_status"], {
      effectiveStatus: ["ACTIVE", "WITH_ISSUES"],
    }),
  ]);
  if (!insights.success || !campaigns.success) return null;

  const totals = createEmptyPerformanceTotals();
  insights.data.forEach((row) => addMetaInsightToTotals(totals, row));
  const billing = buildAdAccountBillingHealth(remote);
  const withStatus = (status) => campaigns.data.filter((item) => item.effective_status === status);

  return {
    name: remote.name || saved.name,
    currency: remote.currency || saved.currency,
    isUsable: billing.isAccountUsable,
    statusLabel: billing.accountStatusLabel,
    performance: withDerivedPerformance(totals),
    activeCampaigns: withStatus("ACTIVE").length,
    campaignsWithIssues: withStatus("WITH_ISSUES").map((item) => item.name),
    // Meta's "balance" is the bill due, so it is not among what is left to spend.
    capLeft:
      billing.spendCap > 0 ? Math.max(0, billing.spendCap - (billing.amountSpent || 0)) : null,
    prepaid:
      Number(billing.fundingSourceType) === STORED_BALANCE ? billing.fundingSourceDisplay : null,
  };
}

async function readAccount(saved, listed, companyToken, period) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ACCOUNT_TIMEOUT_MS);
  });
  const answer = await Promise.race([
    readFromMeta(saved, listed, companyToken, period).catch(() => null),
    late,
  ]);
  clearTimeout(timer);
  return {
    accountId: normalizeAdAccountId(saved.accountId),
    name: saved.name,
    currency: saved.currency,
    isActive: saved.isActive,
    failed: !answer,
    ...answer,
  };
}

/**
 * GET /api/v1/facebook-ads/overview?period=today|yesterday|last_7d
 * One line for each ad account of the request's company, straight from Meta.
 */
const getAdsOverview = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const period = Object.hasOwn(PERIODS, req.query?.period) ? req.query.period : "today";
    const saved = (
      await getSharedPrismaClient().facebookAdAccount.findMany({
        where: { companyId },
        select: {
          companyId: true,
          accountId: true,
          name: true,
          currency: true,
          timezone: true,
          isActive: true,
          settings: true,
        },
      })
    ).filter((account) => !isHiddenAdAccount(account));
    const token = saved.length ? await getCompanyAdsAccessToken(companyId) : null;
    if (!token) {
      return res.json({ success: true, data: { connected: false, accounts: [] } });
    }

    // The accounts are part of the key: hiding or showing one takes effect at once.
    const key = [companyId, period, ...saved.map((account) => account.accountId).sort()].join(":");
    const kept = cache.get(key);
    if (kept?.expiresAt > Date.now() && req.query?.refresh !== "true") {
      return res.json({ success: true, data: kept.data });
    }

    const list = await new FacebookAdsService(token).getAdAccounts();
    const listed = new Map(
      (list.success ? list.data : []).map((account) => [
        normalizeAdAccountId(account.account_id || account.id),
        account,
      ]),
    );
    const accounts = [];
    for (let start = 0; start < saved.length; start += ACCOUNTS_AT_ONCE) {
      accounts.push(
        ...(await Promise.all(
          saved
            .slice(start, start + ACCOUNTS_AT_ONCE)
            .map((account) =>
              readAccount(account, listed.get(normalizeAdAccountId(account.accountId)), token, period),
            ),
        )),
      );
    }

    const data = { connected: true, accounts };
    if (!accounts.some((account) => account.failed)) {
      if (cache.size > 500) cache.clear();
      cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    res.json({ success: true, data });
  } catch (error) {
    console.error("❌ Error getting ads overview:", error);
    res.status(500).json({ success: false, error: "تعذر تحميل حسابات الإعلانات" });
  }
};

module.exports = { getAdsOverview };
