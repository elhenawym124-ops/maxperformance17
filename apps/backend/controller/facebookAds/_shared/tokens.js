/**
 * Token Resolution & Validation Helpers
 */
const { getSharedPrismaClient, validateFacebookPageAccessToken } = require("./dependencies");
const {
  resolveEffectiveSystemUserToken,
  resolveAllActiveSystemUserTokens,
  resolveSystemUserTokenById,
  resolveSystemUserDirectToken,
} = require("../../../services/facebookSystemUserTokenService");
const agencyVaultService = require("../../../services/agencyVaultService");

function parseAdAccountSettings(adAccount) {
  if (!adAccount?.settings) return null;
  if (typeof adAccount.settings === "object") return adAccount.settings;
  try {
    return JSON.parse(adAccount.settings);
  } catch (_) {
    return null;
  }
}

function isSystemUserSyncedAdAccount(adAccount) {
  return parseAdAccountSettings(adAccount)?.syncSource === "system_user";
}

async function getCompanyAdsAccessToken(companyId, adAccountId = null, options = {}) {
  const requiredScopes =
    Array.isArray(options?.requiredScopes) && options.requiredScopes.length > 0
      ? options.requiredScopes
      : ["ads_management", "ads_read"];
  try {
    const prisma = getSharedPrismaClient();

    // 1️⃣ لو تم تمرير معرف الحساب الإعلاني (سواء ID الجدول أو accountId/act_xxx)، نسحب التوكن الخاص به بالذات
    if (adAccountId) {
      const rawId = String(adAccountId).trim();
      const normalizedId = rawId.replace(/^act_/, "");
      const adAccount = await prisma.facebookAdAccount.findFirst({
        where: {
          companyId,
          OR: [
            { id: rawId },
            { accountId: { in: [normalizedId, `act_${normalizedId}`] } },
          ],
        },
        select: {
          accessToken: true,
          settings: true,
          facebookAppKey: true,
          fbAppKey: true,
          connectionSource: {
            select: { accessToken: true, status: true },
          },
        },
      });

      // Prefer the connected login's token: the account's own copy may be stale or from another login.
      const ownToken =
        (adAccount?.connectionSource?.status === "connected" && adAccount.connectionSource.accessToken) ||
        adAccount?.accessToken ||
        null;
      if (ownToken) {
        // A system token stands in for the account's own login only when it was seen to hold this account:
        // a token of another Business Manager cannot open it.
        const tiedTokenId = parseAdAccountSettings(adAccount)?.systemUserTokenId;
        const tied = tiedTokenId ? await resolveSystemUserTokenById(companyId, tiedTokenId) : null;
        return tied?.token && tied.mode === "PRIMARY" ? tied.token : ownToken;
      }
      // حساب مزامن عبر توكن السيستم يوزر (بدون تكرار التوكن كنص خام): يقرأ بالتوكن المربوط بهذا الحساب أولاً (Multi-BM)
      if (adAccount && isSystemUserSyncedAdAccount(adAccount)) {
        const parsed = parseAdAccountSettings(adAccount);
        if (parsed?.systemUserTokenId) {
          const exactToken = await resolveSystemUserTokenById(
            companyId,
            parsed.systemUserTokenId,
          );
          if (exactToken?.token) {
            return exactToken.token;
          }
        }
        const sysEffective = await resolveEffectiveSystemUserToken(companyId, {
          appKey: adAccount.fbAppKey || adAccount.facebookAppKey || null,
          requiredScopes,
        });
        if (sysEffective?.token) {
          return sysEffective.token;
        }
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
        requiredScopes,
      });
    }

    // 3️⃣ قراءة من أحدث مصدر معزول نشط (ConnectionSource)
    const source =
      typeof prisma.facebookAdsConnectionSource?.findFirst === "function"
        ? await prisma.facebookAdsConnectionSource.findFirst({
            where: { companyId, status: "connected" },
            select: { accessToken: true },
            orderBy: { updatedAt: "desc" },
          })
        : null;

    if (source?.accessToken) {
      return await resolveSystemUserDirectToken(companyId, source.accessToken, {
        requiredScopes,
      });
    }

    // 4️⃣ المعمارية التكاملية: توكن السيستم يوزر (بصلاحية ads) يتقدم على facebookUserAccessToken العام للصفحات
    const direct = await resolveSystemUserDirectToken(companyId, null, {
      dedicatedToken: null,
      weakFallbackToken: company?.facebookUserAccessToken || null,
      requiredScopes,
    });
    if (direct) return direct;

    // 5️⃣ خزنة اعتمادات الوكالة (Agency Credentials Vault) كبديل مشفّر آمن
    const vaultHit = await agencyVaultService
      .resolveSecretForInternalUse(companyId, {
        credentialType: "META_ACCESS_TOKEN",
        clientId: null,
        allowAgencyFallback: true,
        purpose: "facebook_ads_api",
        prisma,
      })
      .catch(() => null);
    return vaultHit?.secret || null;
  } catch (error) {
    console.error("❌ Error getting company access token:", error);
    return null;
  }
}

/**
 * جلب كل توكنات الإعلانات النشطة للشركة (متعدد الـ BM + مصادر OAuth المتعددة) بدون تكرار،
 * لتمكين سحب الحسابات الإعلانية من كل المصادر بالتوازي.
 */
async function getAllCompanyAdsTokens(companyId) {
  if (!companyId) return [];
  try {
    const prisma = getSharedPrismaClient();
    const [suTokens, sources, company, vaultTokens] = await Promise.all([
      resolveAllActiveSystemUserTokens(companyId, {
        requiredScopes: ["ads_management", "ads_read"],
      }).catch(() => []),
      typeof prisma.facebookAdsConnectionSource?.findMany === "function"
        ? prisma.facebookAdsConnectionSource
            .findMany({
              where: { companyId, status: "connected" },
              select: {
                id: true,
                accessToken: true,
                facebookUserName: true,
                facebookUserEmail: true,
              },
              orderBy: { updatedAt: "desc" },
            })
            .catch(() => [])
        : Promise.resolve([]),
      typeof prisma.company?.findUnique === "function"
        ? prisma.company
            .findUnique({
              where: { id: companyId },
              select: {
                facebookAdsAccessToken: true,
                facebookUserAccessToken: true,
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
      agencyVaultService.resolveAllActiveVaultMetaTokens(companyId, { prisma }).catch(() => []),
    ]);

    const seen = new Set();
    const out = [];
    const pushEntry = (entry) => {
      const tok = typeof entry?.token === "string" ? entry.token.trim() : "";
      if (!tok || seen.has(tok)) return;
      seen.add(tok);
      out.push({ ...entry, token: tok });
    };

    const primarySu = (suTokens || []).filter((t) => t.mode === "PRIMARY");
    const fallbackSu = (suTokens || []).filter((t) => t.mode !== "PRIMARY");

    for (const su of primarySu) {
      pushEntry({
        token: su.token,
        kind: "system_user",
        tokenId: su.id || null,
        label: su.label || null,
        tokenLast4: su.tokenLast4 || null,
        appKey: su.appKey || "standalone",
        scope: su.scope,
        mode: su.mode,
      });
    }

    if (company?.facebookAdsAccessToken) {
      pushEntry({
        token: company.facebookAdsAccessToken,
        kind: "company",
      });
    }

    for (const src of sources || []) {
      if (!src?.accessToken) continue;
      pushEntry({
        token: src.accessToken,
        kind: "oauth_source",
        sourceId: src.id,
        label: src.facebookUserName || src.facebookUserEmail || null,
      });
    }

    for (const su of fallbackSu) {
      pushEntry({
        token: su.token,
        kind: "system_user",
        tokenId: su.id || null,
        label: su.label || null,
        tokenLast4: su.tokenLast4 || null,
        appKey: su.appKey || "standalone",
        scope: su.scope,
        mode: su.mode,
      });
    }

    for (const vt of vaultTokens || []) {
      if (!vt?.secret) continue;
      pushEntry({
        token: vt.secret,
        kind: "agency_vault",
        vaultCredentialId: vt.id,
        label: vt.label || null,
        clientId: vt.clientId || null,
      });
    }

    if (out.length === 0 && company?.facebookUserAccessToken) {
      pushEntry({
        token: company.facebookUserAccessToken,
        kind: "company_fallback",
      });
    }

    return out;
  } catch (error) {
    console.error("❌ Error getting all company ads tokens:", error);
    const single = await getCompanyAdsAccessToken(companyId);
    return single ? [{ token: single, kind: "fallback" }] : [];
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

    const resolvedAds = await resolveSystemUserDirectToken(companyId, null, {
      dedicatedToken: company?.facebookAdsAccessToken || null,
      weakFallbackToken: null,
      requiredScopes: ["ads_management", "ads_read"],
    });
    let adsAccessToken = resolvedAds;
    if (!adsAccessToken) {
      const vaultHit = await agencyVaultService
        .resolveSecretForInternalUse(companyId, {
          credentialType: "META_ACCESS_TOKEN",
          clientId: null,
          allowAgencyFallback: true,
          purpose: "facebook_ads_tokens",
        })
        .catch(() => null);
      adsAccessToken = vaultHit?.secret || null;
    }

    return {
      adsAccessToken,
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
  getAllCompanyAdsTokens,
  getCompanyFacebookTokens,
  getCompanyPageAccessToken,
};
