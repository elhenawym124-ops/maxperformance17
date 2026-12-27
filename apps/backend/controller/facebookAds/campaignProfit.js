const { getSharedPrismaClient } = require("./_shared/dependencies");
const { getAdAccountReadScope } = require("./_shared/accountHelpers");
const { normalizeReportDateRange } = require("./_shared/insightsHelpers");
const { getCampaignOrders } = require("../../services/facebookCampaignProfitService");

/** What the orders of one campaign, or of an ad account's campaigns, brought in after delivery. */
const getCampaignProfit = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(403).json({ success: false, error: "غير مصرح" });

    const { startDate, endDate, adAccountId, campaignId } = req.query;
    const prisma = getSharedPrismaClient();
    const dateRange = normalizeReportDateRange(startDate, endDate);
    const [account, company, { deliveryRate, missing, campaigns }] = await Promise.all([
      campaignId ? null : getAdAccountReadScope(companyId, adAccountId),
      prisma.company.findUnique({ where: { id: companyId }, select: { currency: true } }),
      getCampaignOrders({ prisma, companyId, dateRange }),
    ]);

    return res.json({
      success: true,
      data: {
        // The orders' currency. An ad account can be billed in another one.
        currency: company?.currency || "EGP",
        deliveryRate,
        // Of the whole company, whichever account is asked about.
        missing,
        campaigns: campaigns.filter((campaign) =>
          campaignId
            ? campaign.campaignId === String(campaignId)
            : Boolean(account) && campaign.adAccountId === account.id,
        ),
      },
    });
  } catch (error) {
    console.error("❌ Error getting campaign profit:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = { getCampaignProfit };
