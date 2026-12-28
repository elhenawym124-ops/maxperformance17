/**
 * Token Resolution & Validation Helpers
 */
const { getSharedPrismaClient, validateFacebookPageAccessToken } = require("./dependencies");
const {
  resolveSystemUserDirectToken,
} = require("../../../services/facebookSystemUserTokenService");

async function getCompanyAdsAccessToken(companyId, adAccountId = null) {
  try {
    const prisma = getSharedPrismaClient();

    // 1️⃣ لو تم تمرير معرف الحساب الإعلاني، نحاول أولاً سحب التوكن المعزول الخاص به أو بمصدره
    if (adAccountId) {
      const normalizedId = String(adAccountId).trim().replace(/^act_/, "");
      const adAccount = await prisma.facebookAdAccount.findFirst({
        where: {
          companyId,
          accountId: { in: [normalizedId, `act_${normalizedId}`] },
        },
        select: {
          accessToken: true,
          connectionSource: {
            select: { accessToken: true, status: true },
          },
        },
      });

      // Prefer the connected login's token: the account's own copy may be stale or from another login.
      if (
        adAccount?.connectionSource?.status === "connected" &&
        adAccount.connectionSource.accessToken
      ) {
        return await resolveSystemUserDirectToken(
          companyId,
          adAccount.connectionSource.accessToken,
          { requiredScopes: ["ads_management", "ads_read"] },
        );
      }
      if (adAccount?.accessToken) {
        return await resolveSystemUserDirectToken(companyId, adAccount.accessToken, {
          requiredScopes: ["ads_management", "ads_read"],
        });
      }
    }

    // 2️⃣ أولوية لـ Ads Access Token الخاص بالشركة
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        facebookAdsAccessToken: true,
        facebookUserAccessToken: true,
      },
    });

    if (company?.facebookAdsAccessToken) {
      return await resolveSystemUserDirectToken(companyId, company.facebookAdsAccessToken, {
        requiredScopes: ["ads_management", "ads_read"],
      });
    }

    // 3️⃣ قراءة من أحدث مصدر معزول نشط (ConnectionSource)
    const source = await prisma.facebookAdsConnectionSource.findFirst({
      where: { companyId, status: "connected" },
      select: { accessToken: true },
      orderBy: { updatedAt: "desc" },
    });

    if (source?.accessToken) {
      return await resolveSystemUserDirectToken(companyId, source.accessToken, {
        requiredScopes: ["ads_management", "ads_read"],
      });
    }

    // 4️⃣ المعمارية التكاملية: توكن السيستم يوزر (بصلاحية ads) يتقدم على facebookUserAccessToken العام للصفحات
    return await resolveSystemUserDirectToken(companyId, null, {
      dedicatedToken: null,
      weakFallbackToken: company?.facebookUserAccessToken || null,
      requiredScopes: ["ads_management", "ads_read"],
    });
  } catch (error) {
    console.error("❌ Error getting company access token:", error);
    return null;
  }
}

async function getCompanyFacebookTokens(companyId) {
  try {
    const company = await getSharedPrismaClient().company.findUnique({
      where: { id: companyId },
      select: {
        facebookAdsAccessToken: true,
        facebookUserAccessToken: true,
      },
    });

    return {
      adsAccessToken: await resolveSystemUserDirectToken(companyId, null, {
        dedicatedToken: company?.facebookAdsAccessToken || null,
        weakFallbackToken: null,
        requiredScopes: ["ads_management", "ads_read"],
      }),
      userAccessToken: await resolveSystemUserDirectToken(companyId, null, {
        dedicatedToken: null,
        weakFallbackToken: company?.facebookUserAccessToken || null,
        requiredScopes: ["pages_manage_ads", "ads_management"],
      }),
    };
  } catch (error) {
    console.error("❌ Error getting company Facebook tokens:", error);
    return {
      adsAccessToken: null,
      userAccessToken: null,
    };
  }
}

async function getCompanyPageAccessToken(companyId) {
  const tokens = await getCompanyFacebookTokens(companyId);
  return tokens.userAccessToken || tokens.adsAccessToken || null;
}

module.exports = {
  getCompanyAdsAccessToken,
  getCompanyFacebookTokens,
  getCompanyPageAccessToken,
};
