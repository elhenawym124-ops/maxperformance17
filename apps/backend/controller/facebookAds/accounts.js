const {
  fetchUsersLookupMap,
  recordFacebookAuditEvent,
} = require("../../utils/facebookAuditLog");
const {
  isHiddenAdAccount,
  withAdAccountVisibility,
} = require("../../utils/facebookAdAccountVisibility");
const { syncProblemOf, describeSyncProblem } = require("../../utils/facebookAdSyncProblem");
const {
  resolveEffectiveSystemUserToken,
  resolveAllActiveSystemUserTokens,
  hasAnyRequiredScope,
  getSystemUserAppsContext,
} = require("../../services/facebookSystemUserTokenService");

const parseAdAccountSettings = (settings) => {
  if (!settings) return null;
  if (typeof settings === "object") return settings;
  try {
    return JSON.parse(settings);
  } catch (_) {
    return null;
  }
};

const isSystemUserSyncedAccount = (account) => {
  if (!account || account.connectionSourceId) return false;
  return parseAdAccountSettings(account.settings)?.syncSource === "system_user";
};
const {
  crypto,
  axios,
  FacebookAdsService,
  facebookAdsDecisionService,
  FacebookAdLibraryService,
  getSharedPrismaClient,
  validateFacebookPageAccessToken,
  // constants & caches
  PRODUCT_LAUNCH_ALLOWED_HOSTS,
  PRODUCT_LAUNCH_DEV_HOSTS,
  PRODUCT_LAUNCH_METADATA_PRODUCT_SELECT,
  FACEBOOK_ACTIVE_STATUS,
  FACEBOOK_ISSUE_STATUSES,
  SUPPORTED_FULL_AD_CREATIVE_TYPES,
  PURCHASE_ACTION_TYPES,
  CONVERSION_ACTION_TYPES,
  FULL_AD_MINIMUM_BUDGET_BY_CURRENCY,
  ACTIVE_PUBLISH_CONFIRMATION_TOKEN,
  PUBLISH_REQUEST_LOCK_TTL_MS,
  AD_ACCOUNTS_CACHE_TTL_MS,
  adAccountsMemoryCache,
  PERFORMANCE_CACHE_TTL_MS,
  performanceSummaryMemoryCache,
  FACEBOOK_PAGE_RECOMMENDED_PERMISSIONS,
  // tokens
  getCompanyAdsAccessToken,
  getAllCompanyAdsTokens,
  getCompanyFacebookTokens,
  getCompanyPageAccessToken,
  // utils
  toNullableNumber,
  toMajorCurrencyUnit,
  stripHtml,
  parseJsonObject,
  stringifyJson,
  toFiniteNumber,
  safeStringifyJson,
  safeParseJson,
  stableStringify,
  // account helpers
  sanitizeFacebookAdAccountForClient,
  getFacebookAdAccountStatusLabel,
  normalizeFacebookBusiness,
  getSafeFundingSourceSummary,
  buildAdAccountBillingHealth,
  sanitizeRemoteFacebookAdAccountForClient,
  sanitizeSavedFacebookAdAccountForClient,
  buildSavedAdAccountFallbacks,
  normalizeAdAccountId,
  getAdAccountLookupVariants,
  doesAdAccountMatch,
  setActiveAdAccount,
  upsertAdAccount,
  hydrateRemoteAdAccount,
  getOrCreateAdAccount,
  getAdAccountReadScope,
  // payload builders
  buildCampaignMetaSettings,
  buildAdSetMetaSettings,
  buildAdMetaSettings,
  getEntityStatusFromSettings,
  countStatuses,
  buildAdClientPayload,
  buildAdSetClientPayload,
  createDeliveryReason,
  buildCampaignDeliveryReadiness,
  mergeCampaignSettings,
  mergeSettings,
  buildCampaignClientPayload,
  getMetaBudget,
  getMetaCampaignIdFromAdSet,
  getMetaAdSetIdFromAd,
  groupByMetaParentId,
  extractMetaAdCreative,
  sanitizeFacebookPageForClient,
  sortFacebookPageOptions,
  // insights helpers
  getInsightActionValue,
  aggregateMetaInsights,
  getPurchaseRoas,
  buildInsightPersistenceData,
  createEmptyPerformanceTotals,
  addInsightToTotals,
  addMetaInsightToTotals,
  withDerivedPerformance,
  buildPerformanceRecommendations,
  normalizeGeoPerformanceBreakdown,
  getGeoPerformanceLabel,
  buildGeoPerformanceRecommendations,
  normalizePerformanceBreakdown,
  getTranslatedGender,
  getTranslatedPublisherPlatform,
  getTranslatedPlatformPosition,
  getTranslatedDevicePlatform,
  getPerformanceBreakdownLabel,
  getPerformanceBreakdownKey,
  buildPerformanceBreakdownRecommendations,
  toIsoDateOnly,
  parseReportDateInput,
  normalizeReportDateRange,
  getPreviousDateRange,
  aggregatePersistedInsights,
  getMetaInsightsOrNull,
  percentChange,
  buildAdComparison,
  buildAdFunnel,
  buildAdVerdict,
  buildAdDetailRecommendations,
  buildAdBreakdownRecommendations,
  // full ad helpers
  isAllowedProductLaunchHost,
  parseProductLaunchUrl,
  decodeProductLaunchSlug,
  normalizeProductLaunchImageUrl,
  collectProductLaunchImages,
  normalizeFullAdCreativeType,
  normalizeFullAdBidStrategy,
  normalizeFullAdDeliverySettings,
  getFullAdMinimumBudgetAmount,
  buildFullAdBudgetValidationError,
  normalizeFullAdStatus,
  normalizeClientRequestId,
  buildPublishRequestHash,
  isPublishRequestLockExpired,
  isPublishRequestStale,
  hasActivePublishConfirmation,
  getExistingPublishRequest,
  buildStoredPublishResponse,
  sendExistingPublishRequestResponse,
  createPublishRequest,
  updatePublishRequest,
  didFullAdAttemptReachMeta,
  validateFullAdStorefrontPixelReadiness,
  validateFullAdAssetReadiness,
  requiresFullAdPixel,
  validateFullAdCreativePayload,
  getPersistedCreativePayload,
} = require("./_shared");


const getAdAccounts = async (req, res) => {
  try {
    const companyId = req.user?.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        error: "Company ID is required",
      });
    }

    const allSavedAdAccounts = await getSharedPrismaClient().facebookAdAccount.findMany(
      {
        where: { companyId },
        select: {
          id: true,
          accountId: true,
          name: true,
          currency: true,
          timezone: true,
          isActive: true,
          settings: true,
        },
        orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
      },
    );

    const savedAdAccounts = allSavedAdAccounts.filter(
      (account) => !isHiddenAdAccount(account),
    );
    const savedIds = new Set(
      savedAdAccounts.map((account) => normalizeAdAccountId(account.accountId)),
    );
    // Once a company hides any, the login is shared: an account never saved here stays out too.
    const isShared = savedAdAccounts.length < allSavedAdAccounts.length;
    // Read fresh each time: the list itself may come from the cache below.
    const syncProblems = new Map(
      savedAdAccounts.map((account) => [normalizeAdAccountId(account.accountId), syncProblemOf(account)]),
    );
    const withSyncProblem = (accounts) =>
      accounts.map((account) => ({
        ...account,
        syncProblem: syncProblems.get(normalizeAdAccountId(account.account_id || account.id)) || null,
      }));
    const isOpenHere = (account) =>
      !isShared || savedIds.has(normalizeAdAccountId(account.account_id || account.id));

    if (process.env.NODE_ENV !== "test" && req.query?.refresh !== "true") {
      const cached = adAccountsMemoryCache.get(companyId);
      if (cached && Date.now() < cached.expiresAt) {
        return res.json({
          success: true,
          data: withSyncProblem(cached.data.filter(isOpenHere)),
          meta: {
            ...cached.meta,
            cached: true,
          },
        });
      }
    }

    const tokenEntries = await getAllCompanyAdsTokens(companyId);

    if (!tokenEntries || tokenEntries.length === 0) {
      return res.json({
        success: true,
        data: withSyncProblem(buildSavedAdAccountFallbacks(
          savedAdAccounts,
          new Set(),
          "NO_COMPANY_ACCESS_TOKEN",
        )),
        meta: {
          configured: false,
          reason: "NO_ACCESS_TOKEN",
        },
      });
    }

    // جلب الحسابات الإعلانية بالتوازي من كل التوكنات النشطة للشركة (Multi-BM + Multi-OAuth)
    const remoteBatches = await Promise.all(
      tokenEntries.map(async (entry) => {
        try {
          const adsService = new FacebookAdsService(entry.token);
          const result = await adsService.getAdAccounts();
          return { entry, result };
        } catch (err) {
          return { entry, result: { success: false, error: err.message } };
        }
      }),
    );

    const anySucceeded = remoteBatches.some((b) => b.result?.success);
    if (!anySucceeded) {
      const firstErr = remoteBatches.find((b) => b.result?.error)?.result?.error;
      return res.json({
        success: true,
        data: withSyncProblem(buildSavedAdAccountFallbacks(
          savedAdAccounts,
          new Set(),
          "FACEBOOK_API_ERROR",
        )),
        meta: {
          configured: false,
          reason: "FACEBOOK_API_ERROR",
          error: firstErr || "Failed to fetch Ad Accounts from Facebook",
        },
      });
    }

    const savedAdAccountsById = new Map(
      savedAdAccounts.map((account) => [
        normalizeAdAccountId(account.accountId),
        account,
      ]),
    );

    const seenRemoteIds = new Set();
    const enrichedAdAccounts = [];
    for (const { entry, result } of remoteBatches) {
      if (!result?.success || !Array.isArray(result.data)) continue;
      for (const account of result.data) {
        if (!isOpenHere(account)) continue;
        const normalizedAccountId = normalizeAdAccountId(
          account.account_id || account.id,
        );
        if (!normalizedAccountId || seenRemoteIds.has(normalizedAccountId)) continue;
        seenRemoteIds.add(normalizedAccountId);

        const savedAccount = savedAdAccountsById.get(normalizedAccountId);
        const safeAccount = sanitizeRemoteFacebookAdAccountForClient(account);
        const isSu = entry.kind === "system_user";

        enrichedAdAccounts.push({
          ...safeAccount,
          account_id: normalizedAccountId,
          isSaved: Boolean(savedAccount),
          isActive: Boolean(savedAccount?.isActive),
          ...(isSu
            ? {
                tokenSource: "system_user",
                systemUserTokenId: entry.tokenId || null,
                systemUserLabel: entry.label || null,
                systemUserTokenLast4: entry.tokenLast4 || null,
                systemUserAppKey: entry.appKey || "standalone",
              }
            : {}),
        });
      }
    }
    const remoteAccountIds = new Set(
      enrichedAdAccounts
        .map((account) => normalizeAdAccountId(account.account_id || account.id))
        .filter(Boolean),
    );
    const savedFallbackAccounts = buildSavedAdAccountFallbacks(
      savedAdAccounts,
      remoteAccountIds,
      "REMOTE_ACCOUNT_NOT_RETURNED",
    );

    const finalAccounts = [...enrichedAdAccounts, ...savedFallbackAccounts];
    adAccountsMemoryCache.set(companyId, {
      data: finalAccounts,
      meta: {
        total: finalAccounts.length,
      },
      expiresAt: Date.now() + AD_ACCOUNTS_CACHE_TTL_MS,
    });

    res.json({
      success: true,
      data: withSyncProblem(finalAccounts),
    });
  } catch (error) {
    console.error("❌ Error getting Ad Accounts:", error);
    res.status(500).json({
      success: false,
      error: "Internal server error while fetching Ad Accounts",
      details:
        process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

/**
 * ============================================
 * AdSet Endpoints
 * ============================================
 */

/**
 * GET /api/v1/facebook-ads/campaigns/:campaignId/adsets
 * جلب جميع AdSets في حملة
 */

const saveAdAccount = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    let { accountId, name, currency, timezone } = req.body || {};

    if (!accountId) {
      return res.status(400).json({
        success: false,
        error: "Missing required field: accountId",
      });
    }

    const prisma = getSharedPrismaClient();
    const normalizedAccountId = normalizeAdAccountId(accountId);
    // An account saved by another login must be queried with that login's token, not the company's current one.
    const savedAccount = await prisma.facebookAdAccount.findFirst({
      where: {
        companyId,
        accountId: { in: [normalizedAccountId, `act_${normalizedAccountId}`] },
      },
      select: {
        id: true,
        accessToken: true,
        settings: true,
        connectionSourceId: true,
        connectionSource: { select: { accessToken: true, status: true } },
      },
    });
    const ownSource = savedAccount?.connectionSource;
    const accountOwnToken =
      ownSource?.status === "connected" && ownSource.accessToken
        ? ownSource.accessToken
        : null;
    const isSystemUserAccount = Boolean(
      savedAccount && !accountOwnToken && !savedAccount.accessToken && isSystemUserSyncedAccount(savedAccount),
    );
    const requestedTokenId = req.body?.systemUserTokenId || null;
    const allSuTokens = await resolveAllActiveSystemUserTokens(companyId, {
      requiredScopes: ["ads_management", "ads_read"],
    }).catch(() => []);
    const matchedSuById = requestedTokenId
      ? (allSuTokens || []).find((entry) => entry.id === requestedTokenId) || null
      : null;
    const accessToken =
      accountOwnToken ||
      matchedSuById?.token ||
      (await getCompanyAdsAccessToken(companyId, normalizedAccountId));
    if (!accessToken) {
      return res.status(400).json({
        success: false,
        error: "Facebook Access Token not found",
      });
    }
    const matchedSuToken =
      matchedSuById ||
      (!accountOwnToken
        ? (allSuTokens || []).find((entry) => entry.token === accessToken) || null
        : null);

    // Auto-hydrate name/currency/timezone directly from Meta when caller only passes accountId
    if (!name || !currency || !timezone) {
      const adsService = new FacebookAdsService(accessToken);
      const metaAcc = await adsService.getAdAccount(accountId);
      if (metaAcc?.success && metaAcc.data) {
        name = name || metaAcc.data.name || `Facebook Ad Account ${normalizeAdAccountId(accountId)}`;
        currency = currency || metaAcc.data.currency || "USD";
        timezone = timezone || metaAcc.data.timezone_name || null;
      }
    }

    if (!name) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: accountId, name",
      });
    }

    // حافظ على مصدر الحقيقة المشفّر: لا تنسخ توكن السيستم يوزر كنص خام داخل facebook_ad_accounts أبدًا
    let adAccount;
    if (isSystemUserAccount) {
      await prisma.facebookAdAccount.update({
        where: { id: savedAccount.id },
        data: { name, currency: currency || "USD", timezone: timezone || null },
      });
      adAccount = await setActiveAdAccount(companyId, savedAccount.id);
    } else if (matchedSuToken) {
      adAccount = await upsertAdAccount(
        companyId,
        null,
        { accountId, name, currency, timezone },
        {
          setAsDefault: true,
          preserveSystemUserToken: true,
          appKey: matchedSuToken.appKey || "standalone",
          settingsPatch: {
            syncSource: "system_user",
            systemUserTokenId: matchedSuToken.id || null,
            systemUserLabel: matchedSuToken.label || null,
            systemUserTokenLast4: matchedSuToken.tokenLast4 || null,
            systemUserAppKey: matchedSuToken.appKey || "standalone",
            systemUserScope: matchedSuToken.scope,
          },
        },
      );
    } else {
      adAccount = await upsertAdAccount(companyId, accessToken, {
        accountId,
        name,
        currency,
        timezone,
      });
    }
    if (accountOwnToken) {
      const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { facebookAdsAccessToken: true },
      });
      if (company && company.facebookAdsAccessToken !== accountOwnToken) {
        await prisma.company.update({
          where: { id: companyId },
          data: { facebookAdsAccessToken: accountOwnToken },
        });
      }
    }
    adAccountsMemoryCache.delete(companyId);

    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: "FACEBOOK_ADS_ACTIVE_ACCOUNT_CHANGED",
      description: `تم تعيين الحساب الإعلاني النشط (${name} - ${accountId})`,
      targetType: "FACEBOOK_AD_ACCOUNT",
      targetId: adAccount?.accountId || accountId,
      targetName: name,
      severity: "MEDIUM",
      metadata: {
        scope: "ads",
        accountId: adAccount?.accountId || accountId,
        name,
        currency: currency || null,
      },
    });

    // Trigger immediate backfill sync (campaigns, ad sets, ads, and 30-day insights)
    // so the newly connected account never sits at 0 campaigns waiting for the cron.
    let sync = { skipped: true };
    if (req.body?.skipSync !== true && adAccount?.accountId) {
      const runBackfill = async () => {
        const { syncFromFacebook } = require("./sync");
        const sink = {
          statusCode: 200,
          body: null,
          status(code) { this.statusCode = code; return this; },
          json(payload) { this.body = payload; return this; },
        };
        await syncFromFacebook(
          {
            user: req.user,
            body: { adAccountId: adAccount.accountId, includeStructure: true },
          },
          sink,
        );
        if (sink.body?.success) {
          return {
            synced: true,
            campaignsCount: Array.isArray(sink.body.data) ? sink.body.data.length : 0,
            adSetsCount: sink.body.meta?.syncedAdSets || 0,
            adsCount: sink.body.meta?.syncedAds || 0,
            insightsSaved: sink.body.meta?.insights?.saved || 0,
            insightsSuccess: Boolean(sink.body.meta?.insights?.success),
            message: sink.body.message || null,
          };
        }
        return {
          synced: false,
          error: sink.body?.error || "تعذر إكمال المزامنة الفورية — ستتم إعادة المحاولة تلقائياً",
        };
      };

      if (req.body?.backgroundSync === true) {
        runBackfill().catch((syncErr) => {
          console.warn("⚠️ Auto-sync after saveAdAccount failed (non-fatal):", syncErr.message);
        });
        sync = { started: true };
      } else {
        try {
          sync = await runBackfill();
        } catch (syncErr) {
          console.warn("⚠️ Auto-sync after saveAdAccount failed (non-fatal):", syncErr.message);
          sync = { synced: false, error: syncErr.message };
        }
      }
    }

    res.json({
      success: true,
      data: sanitizeFacebookAdAccountForClient(adAccount),
      sync,
      message: "Ad Account saved successfully",
    });
  } catch (error) {
    console.error("❌ Error saving Ad Account:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * GET /api/v1/facebook-ads/saved-ad-accounts
 * جلب Ad Accounts المحفوظة
 */
const getSavedAdAccounts = async (req, res) => {
  try {
    const companyId = req.user?.companyId;

    const adAccounts = await getSharedPrismaClient().facebookAdAccount.findMany(
      {
        where: { companyId },
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      },
    );

    res.json({
      success: true,
      data: adAccounts
        .filter((account) => !isHiddenAdAccount(account))
        .map(sanitizeFacebookAdAccountForClient),
    });
  } catch (error) {
    console.error("❌ Error getting saved Ad Accounts:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/** The roles that may connect a Meta login also choose which of its accounts the company sees. */
const AD_ACCOUNT_ADMIN_ROLES = ["OWNER", "MANAGER", "COMPANY_ADMIN", "SUPER_ADMIN"];

/**
 * PATCH /api/v1/facebook-ads/ad-accounts/:id/visibility
 * إخفاء حساب إعلاني عن الشركة أو إظهاره
 */
const setAdAccountVisibility = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const hidden = req.body?.hidden === true;
    const prisma = getSharedPrismaClient();
    const account = await prisma.facebookAdAccount.findFirst({
      where: { id: req.params.id, companyId },
    });

    if (!account) {
      return res.status(404).json({ success: false, error: "الحساب الإعلاني غير موجود" });
    }

    await prisma.facebookAdAccount.update({
      where: { id: account.id },
      data: {
        settings: withAdAccountVisibility(account.settings, hidden),
        ...(hidden && { isActive: false }),
      },
    });
    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: hidden ? "FACEBOOK_ADS_ACCOUNT_HIDDEN" : "FACEBOOK_ADS_ACCOUNT_SHOWN",
      description: `${hidden ? "تم إخفاء" : "تم إظهار"} الحساب الإعلاني (${account.name} - ${account.accountId})`,
      targetType: "FACEBOOK_AD_ACCOUNT",
      targetId: account.accountId,
      targetName: account.name,
      severity: "MEDIUM",
      metadata: { scope: "ads", accountId: account.accountId, hidden },
    });

    res.json({ success: true });
  } catch (error) {
    console.error("❌ Error changing Ad Account visibility:", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/v1/facebook-ads/connection/status
 * حالة ربط الإعلانات المعزول: المصادر + الحسابات المحفوظة + صحة التوكنات.
 * لا يُرجِع أي access token إلى المتصفح.
 */
const getAdsConnectionStatus = async (req, res) => {
  try {
    const companyId = req.user?.companyId;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        error: "Company ID is required",
      });
    }

    const [allSources, allAdAccounts, connectedPagesCount, companyAdsRow, allSystemUserTokens, appsContext] =
      await Promise.all([
        getSharedPrismaClient().facebookAdsConnectionSource.findMany({
          where: { companyId },
          orderBy: [{ status: "asc" }, { connectedAt: "desc" }],
          include: {
            adAccounts: { select: { id: true } },
          },
        }),
        getSharedPrismaClient().facebookAdAccount.findMany({
          where: { companyId },
          orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
          include: {
            connectionSource: {
              select: {
                id: true,
                facebookUserName: true,
                facebookUserEmail: true,
              },
            },
          },
        }),
        getSharedPrismaClient().facebookPage.count({
          where: { companyId, status: "connected" },
        }),
        getSharedPrismaClient().company.findUnique({
          where: { id: companyId },
          select: { facebookAdsAccessToken: true },
        }),
        resolveAllActiveSystemUserTokens(companyId, {
          requiredScopes: ["ads_management", "ads_read"],
        }).catch(() => []),
        getSystemUserAppsContext().catch(() => ({
          hasConfiguredApps: false,
          activeAppKey: null,
          fallbackAppKey: null,
          apps: [],
        })),
      ]);

    const systemUser = (allSystemUserTokens || [])[0] || null;
    const systemUserHasAds = Boolean(
      systemUser?.token && hasAnyRequiredScope(systemUser, ["ads_management", "ads_read"]),
    );

    const sourceRows = allSources || [];
    const sources = sourceRows.filter((source) => source.status !== "disconnected");
    const listedSourceIds = new Set(sources.map((source) => source.id));
    const listedTokens = new Set(
      sources.map((source) => source.accessToken).filter(Boolean),
    );
    if (companyAdsRow?.facebookAdsAccessToken) {
      listedTokens.add(companyAdsRow.facebookAdsAccessToken);
    }
    const linkedAccounts = sourceRows.length > 0
      ? (allAdAccounts || []).filter((account) => {
          const accountSourceId = account.connectionSourceId || account.connectionSource?.id;
          if (accountSourceId && listedSourceIds.has(accountSourceId)) return true;
          if (systemUserHasAds && isSystemUserSyncedAccount(account)) return true;
          return Boolean(account.accessToken && listedTokens.has(account.accessToken));
        })
      : (allAdAccounts || []);

    const canHide = AD_ACCOUNT_ADMIN_ROLES.includes(req.user?.role);
    const adAccounts = linkedAccounts.filter(
      (account) => canHide || !isHiddenAdAccount(account),
    );

    const userLookup = await fetchUsersLookupMap(
      getSharedPrismaClient(),
      (sources || []).map((source) => source.connectedByUserId),
    );

    const connectionSources = sources.map((source) => ({
      id: source.id,
      facebookUserId: source.facebookUserId,
      facebookUserName: source.facebookUserName,
      facebookUserEmail: source.facebookUserEmail,
      status: source.status,
      hasToken: Boolean(source.accessToken),
      isPrimary: Boolean(
        companyAdsRow?.facebookAdsAccessToken &&
          source.accessToken &&
          source.accessToken === companyAdsRow.facebookAdsAccessToken,
      ),
      connectedByUser: source.connectedByUserId
        ? userLookup.get(source.connectedByUserId) || {
            id: source.connectedByUserId,
            name: null,
            email: null,
          }
        : null,
      syncedAdAccountsCount: source.adAccounts?.length || 0,
      connectedAt: source.connectedAt,
      lastSyncedAt: source.lastSyncedAt,
      lastError: source.lastError,
    }));

    const savedAdAccounts = adAccounts.map((account) => {
      const parsedSettings = parseAdAccountSettings(account.settings);
      const isSystemUserBacked = !account.connectionSourceId && parsedSettings?.syncSource === "system_user";
      const hasIsolatedToken = Boolean(account.accessToken);
      const tokenSource = account.connectionSourceId
        ? "facebook_account"
        : isSystemUserBacked
          ? "system_user"
          : hasIsolatedToken
            ? "isolated"
            : "company_connection_only";

      const metaHealth = parsedSettings
        ? {
            accountStatus: parsedSettings?.accountStatus || null,
            disableReason: parsedSettings?.disableReason || null,
          }
        : null;

      return {
        id: account.id,
        accountId: account.accountId,
        name: account.name,
        currency: account.currency,
        timezone: account.timezone,
        isActive: account.isActive,
        isHidden: isHiddenAdAccount(account),
        canHide,
        connectionSourceId: account.connectionSourceId,
        connectionSource: account.connectionSource
          ? {
              id: account.connectionSource.id,
              facebookUserName: account.connectionSource.facebookUserName,
              facebookUserEmail: account.connectionSource.facebookUserEmail,
            }
          : null,
        tokenSource,
        systemUserAppKey: isSystemUserBacked
          ? parsedSettings?.systemUserAppKey || account.fbAppKey || account.facebookAppKey || "standalone"
          : null,
        systemUserTokenId: isSystemUserBacked ? parsedSettings?.systemUserTokenId || null : null,
        systemUserLabel: isSystemUserBacked ? parsedSettings?.systemUserLabel || null : null,
        systemUserTokenLast4: isSystemUserBacked ? parsedSettings?.systemUserTokenLast4 || null : null,
        hasIsolatedToken,
        metaHealth,
      };
    });

    const activeAccounts = adAccounts.filter(
      (account) => !isHiddenAdAccount(account) && account.isActive,
    );
    const activeAdAccount =
      activeAccounts.length === 1 ? activeAccounts[0] : null;

    // فحص مصادر الربط عبر Meta بالتوازي دون تأخير متسلسل ودون إرجاع أي توكن
    const remoteSources = await Promise.all(
      sources.map(async (source) => {
        if (!source.accessToken) {
          return {
            sourceId: source.id,
            checked: true,
            ok: false,
            accountsCount: 0,
            error: "MISSING_TOKEN",
            reason: "LOGIN_EXPIRED",
          };
        }

        try {
          const adsService = new FacebookAdsService(source.accessToken);
          const result = await adsService.getAdAccounts();
          const accountsCount = result.success
            ? (result.data || []).length
            : 0;
          return {
            sourceId: source.id,
            checked: true,
            ok: result.success,
            accountsCount,
            error: result.success
              ? null
              : typeof result.error === "string"
                ? result.error
                : result.error?.error?.message ||
                  result.error?.message ||
                  "FACEBOOK_API_ERROR",
            reason: result.success
              ? null
              : describeSyncProblem(result.error).reason,
          };
        } catch (checkError) {
          return {
            sourceId: source.id,
            checked: true,
            ok: false,
            accountsCount: 0,
            error:
              checkError.response?.data?.error?.message || checkError.message,
            reason: describeSyncProblem(
              checkError.response?.data || checkError.message,
            ).reason,
          };
        }
      }),
    );

    const companyAdsToken = await getCompanyAdsAccessToken(companyId);

    const hasOAuthConnected = connectionSources.some(
      (source) => source.status === "connected" && source.hasToken,
    );

    let remoteChecked = Boolean(companyAdsToken) && remoteSources.length > 0;
    let remoteOk = remoteSources.some((entry) => entry.ok);
    let remoteAccountsCount = remoteSources.reduce(
      (sum, entry) => sum + (entry.accountsCount || 0),
      0,
    );
    let remoteError = null;

    let sysRemoteChecked = false;
    let sysRemoteOk = false;
    let sysRemoteAccountsCount = 0;
    let sysRemoteError = null;
    let systemUserTokensHealth = [];

    // فحص كل توكنات السيستم يوزر النشطة للشركة بالتوازي (Multi-BM)
    if (systemUserHasAds && (!remoteChecked || !remoteOk || systemUser.mode === "PRIMARY" || (allSystemUserTokens || []).length > 1)) {
      const uniqueSysAccountIds = new Set();
      systemUserTokensHealth = await Promise.all(
        (allSystemUserTokens || []).map(async (entry) => {
          try {
            const adsService = new FacebookAdsService(entry.token);
            const sysResult = await adsService.getAdAccounts();
            const list = sysResult.success && Array.isArray(sysResult.data) ? sysResult.data : [];
            for (const acc of list) {
              const norm = normalizeAdAccountId(acc.account_id || acc.id);
              if (norm) uniqueSysAccountIds.add(norm);
            }
            return {
              tokenId: entry.id || null,
              label: entry.label || null,
              tokenLast4: entry.tokenLast4 || null,
              appKey: entry.appKey || "standalone",
              scope: entry.scope,
              mode: entry.mode,
              checked: true,
              ok: Boolean(sysResult.success),
              accountsCount: list.length,
              error: sysResult.success
                ? null
                : typeof sysResult.error === "string"
                  ? sysResult.error
                  : sysResult.error?.error?.message || sysResult.error?.message || "FACEBOOK_API_ERROR",
            };
          } catch (sysErr) {
            return {
              tokenId: entry.id || null,
              label: entry.label || null,
              tokenLast4: entry.tokenLast4 || null,
              appKey: entry.appKey || "standalone",
              scope: entry.scope,
              mode: entry.mode,
              checked: true,
              ok: false,
              accountsCount: 0,
              error: sysErr.response?.data?.error?.message || sysErr.message,
            };
          }
        }),
      );

      sysRemoteChecked = systemUserTokensHealth.length > 0;
      sysRemoteOk = systemUserTokensHealth.some((entry) => entry.ok);
      sysRemoteAccountsCount = uniqueSysAccountIds.size;
      sysRemoteError = sysRemoteOk
        ? null
        : systemUserTokensHealth.find((entry) => entry.error)?.error || null;

      if (!remoteChecked || !remoteOk || systemUser.mode === "PRIMARY") {
        remoteChecked = true;
        remoteOk = remoteOk || sysRemoteOk;
        remoteAccountsCount =
          systemUser.mode === "PRIMARY" || remoteSources.length === 0 || !remoteSources.some((s) => s.ok)
            ? sysRemoteAccountsCount
            : remoteAccountsCount + sysRemoteAccountsCount;
        remoteError = remoteOk ? null : sysRemoteError;
      }
    }

    res.json({
      success: true,
      connected: hasOAuthConnected || systemUserHasAds,
      systemUserConnected: systemUserHasAds,
      systemUser: systemUserHasAds
        ? {
            connected: true,
            source: systemUser.scope,
            mode: systemUser.mode,
            appKey: systemUser.appKey || "standalone",
            appId: systemUser.appId || null,
            label: systemUser.label || null,
            tokenLast4: systemUser.tokenLast4 || null,
            tokensCount: (allSystemUserTokens || []).length,
            checked: sysRemoteChecked,
            ok: sysRemoteOk,
            accountsCount: sysRemoteAccountsCount,
            error: sysRemoteError,
          }
        : {
            connected: false,
            source: null,
            mode: null,
            appKey: null,
            appId: null,
            label: null,
            tokenLast4: null,
            tokensCount: 0,
            checked: false,
            ok: false,
            accountsCount: 0,
            error: null,
          },
      systemUserTokensHealth,
      appsContext,
      connectedFacebookAccountsCount: connectionSources.length,
      isolatedAdAccountsCount: savedAdAccounts.filter(
        (account) => account.hasIsolatedToken,
      ).length,
      savedAdAccounts,
      connectionSources,
      remoteSources,
      remote: {
        checked: remoteChecked,
        ok: remoteOk,
        accountsCount: remoteAccountsCount,
        error: remoteError,
      },
      activeAdAccount: activeAdAccount
        ? { accountId: activeAdAccount.accountId }
        : null,
      canManage: canHide,
      pageConnection: {
        connectedPagesCount,
        messengerTokensProtected: true,
      },
    });
  } catch (error) {
    console.error("❌ Error getting Ads connection status:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * DELETE /api/v1/facebook-ads/connection/sources/:sourceId
 * فصل مصدر إعلانات معزول: لا يمس توكنات الصفحات/الماسنجر.
 */
const disconnectAdsConnectionSource = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const { sourceId } = req.params;

    if (!companyId || !sourceId) {
      return res.status(400).json({
        success: false,
        error: "Company ID and source ID are required",
      });
    }

    const source = await getSharedPrismaClient().facebookAdsConnectionSource.findFirst(
      {
        where: { id: sourceId, companyId },
      },
    );

    if (!source) {
      return res.status(404).json({
        success: false,
        error: "Connection source not found",
      });
    }

    // A second click must not erase the ad account remembered for the next reconnect.
    if (source.status === "disconnected") {
      return res.json({ success: true, message: "تم فصل مصدر الإعلانات بنجاح", sourceId });
    }

    const prisma = getSharedPrismaClient();
    const activeAccounts = await prisma.facebookAdAccount.findMany({
      where: { companyId, connectionSourceId: sourceId, isActive: true },
      select: { accountId: true },
    });
    const metadata =
      activeAccounts.length === 1
        ? JSON.stringify({
            activeAdAccountId: normalizeAdAccountId(activeAccounts[0].accountId),
          })
        : null;

    await prisma.$transaction(async (tx) => {
      // Disconnect only forgets our token; revoking at Meta would kill Messenger tokens too.
      const accountWhere = source.accessToken
        ? {
            companyId,
            OR: [
              { connectionSourceId: sourceId },
              { connectionSourceId: null, accessToken: source.accessToken },
            ],
          }
        : { companyId, connectionSourceId: sourceId };
      await tx.facebookAdAccount.updateMany({
        where: accountWhere,
        data: {
          connectionSourceId: null,
          isActive: false,
          accessToken: null,
        },
      });

      await tx.facebookAdsConnectionSource.update({
        where: { id: sourceId },
        data: {
          status: "disconnected",
          accessToken: null,
          lastError: "disconnected by owner",
          metadata,
        },
      });

      const remainingSources = await tx.facebookAdsConnectionSource.findMany({
        where: {
          companyId,
          status: "connected",
          accessToken: { not: null },
          id: { not: sourceId },
        },
        orderBy: { updatedAt: "desc" },
        select: { accessToken: true },
      });
      const remainingTokens = (remainingSources || [])
        .map((item) => item.accessToken)
        .filter(Boolean);
      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { facebookAdsAccessToken: true },
      });
      const currentToken = company?.facebookAdsAccessToken || null;
      if (!currentToken || !remainingTokens.includes(currentToken)) {
        await tx.company.update({
          where: { id: companyId },
          data: { facebookAdsAccessToken: remainingTokens[0] || null },
        });
      }
    });

    adAccountsMemoryCache.delete(companyId);
    for (const key of performanceSummaryMemoryCache.keys()) {
      if (String(key).startsWith(`${companyId}:`)) {
        performanceSummaryMemoryCache.delete(key);
      }
    }

    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: "FACEBOOK_ADS_SOURCE_DISCONNECTED",
      description: `تم فصل حساب إعلانات فيسبوك (${source.facebookUserName || source.facebookUserId})`,
      targetType: "FACEBOOK_ADS_SOURCE",
      targetId: sourceId,
      targetName: source.facebookUserName || source.facebookUserId,
      severity: "HIGH",
      metadata: {
        scope: "ads",
        sourceId,
        facebookUserId: source.facebookUserId,
        facebookUserName: source.facebookUserName,
      },
    });

    res.json({
      success: true,
      message: "تم فصل مصدر الإعلانات بنجاح",
      sourceId,
    });
  } catch (error) {
    console.error("❌ Error disconnecting Ads connection source:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/connection/sources/:sourceId/set-primary
 * تعيين مصدر إعلانات كالحساب الأساسي للشركة مع تسجيل الحدث
 */
const setPrimaryAdsConnectionSource = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const { sourceId } = req.params;

    if (!companyId || !sourceId) {
      return res.status(400).json({
        success: false,
        error: "Company ID and source ID are required",
      });
    }

    const prisma = getSharedPrismaClient();
    const source = await prisma.facebookAdsConnectionSource.findFirst({
      where: { id: sourceId, companyId },
    });

    if (!source) {
      return res.status(404).json({
        success: false,
        error: "Connection source not found",
      });
    }

    if (!source.accessToken || source.status !== "connected") {
      return res.status(400).json({
        success: false,
        error: "Source is not connected",
        message: "هذا الحساب غير متصل حالياً: أعد ربطه أولاً",
      });
    }

    const activeAccounts = await prisma.facebookAdAccount.findMany({
      where: { companyId, isActive: true },
      select: { id: true, accountId: true, connectionSourceId: true },
    });
    if (activeAccounts.length === 1 && activeAccounts[0].connectionSourceId !== source.id) {
      const active = activeAccounts[0];
      let result;
      try {
        result = await new FacebookAdsService(source.accessToken).getAdAccount(
          active.accountId,
        );
      } catch (checkError) {
        result = {
          success: false,
          error: checkError.response?.data || checkError.message,
        };
      }
      if (result?.success) {
        await prisma.facebookAdAccount.update({
          where: { id: active.id },
          data: {
            connectionSourceId: source.id,
            accessToken: source.accessToken,
          },
        });
      } else if (describeSyncProblem(result?.errorBody || result?.error).reason === "NO_PERMISSION") {
        await prisma.facebookAdAccount.update({
          where: { id: active.id },
          data: { isActive: false },
        });
      } else {
        return res.status(502).json({
          success: false,
          error: "META_UNAVAILABLE",
          message: "Meta لا ترد الآن. حاول بعد قليل.",
        });
      }
    }

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { facebookAdsAccessToken: true },
    });

    let previousSource = null;
    if (company?.facebookAdsAccessToken && company.facebookAdsAccessToken !== source.accessToken) {
      previousSource = await prisma.facebookAdsConnectionSource.findFirst({
        where: {
          companyId,
          accessToken: company.facebookAdsAccessToken,
          id: { not: source.id },
        },
        select: {
          id: true,
          facebookUserId: true,
          facebookUserName: true,
          facebookUserEmail: true,
        },
      });
    }

    await prisma.company.update({
      where: { id: companyId },
      data: { facebookAdsAccessToken: source.accessToken },
    });
    adAccountsMemoryCache.delete(companyId);

    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: "FACEBOOK_ADS_PRIMARY_SOURCE_SWITCHED",
      description: previousSource
        ? `تم تبديل حساب الإعلانات الأساسي من (${previousSource.facebookUserName || previousSource.facebookUserId}) إلى (${source.facebookUserName || source.facebookUserId})`
        : `تم تعيين (${source.facebookUserName || source.facebookUserId}) كحساب الإعلانات الأساسي`,
      targetType: "FACEBOOK_ADS_SOURCE",
      targetId: source.id,
      targetName: source.facebookUserName || source.facebookUserId,
      severity: "HIGH",
      metadata: {
        scope: "ads",
        previousAccount: previousSource || null,
        newAccount: {
          id: source.id,
          facebookUserId: source.facebookUserId,
          facebookUserName: source.facebookUserName,
          facebookUserEmail: source.facebookUserEmail,
        },
      },
    });

    res.json({
      success: true,
      message: `تم تعيين "${source.facebookUserName || source.facebookUserId}" كحساب الإعلانات الأساسي`,
      sourceId: source.id,
    });
  } catch (error) {
    console.error("❌ Error setting primary Ads connection source:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * GET /api/v1/facebook-ads/instagram-accounts
 * جلب حسابات Instagram المرتبطة بالحساب الإعلاني
 */
const getInstagramAccounts = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, error: "Company ID is required" });
    }

    const requestedAdAccountId = req.query?.adAccountId;
    const accessToken = await getCompanyAdsAccessToken(companyId, requestedAdAccountId);
    if (!accessToken) {
      return res.json({ success: true, data: [] });
    }

    const adAccount = await getOrCreateAdAccount(companyId, accessToken, requestedAdAccountId);
    if (!adAccount) {
      return res.json({ success: true, data: [] });
    }

    const adsService = new FacebookAdsService(accessToken, adAccount.accountId);
    const result = await adsService.getInstagramAccounts();

    res.json({
      success: true,
      data: result.data || [],
    });
  } catch (error) {
    console.error("❌ Error in getInstagramAccounts controller:", error);
    res.json({
      success: true,
      data: [],
      error: error.message,
    });
  }
};

/**
 * GET /api/v1/facebook-ads/business-managers
 * جلب Business Managers المتاحة، مع فحص اختياري لمستخدمي وصلاحيات BM أو حساب إعلاني محدد
 */
const getBusinessManagers = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, error: "Company ID is required" });
    }

    const businessId = req.query?.businessId ? String(req.query.businessId).trim() : null;
    const adAccountId = req.query?.adAccountId ? String(req.query.adAccountId).trim() : null;
    const accessToken = await getCompanyAdsAccessToken(companyId, adAccountId);
    if (!accessToken) {
      return res.status(400).json({
        success: false,
        error: "لا يوجد توكن اتصال نشط بإعلانات فيسبوك لهذه الشركة",
      });
    }

    const adsService = new FacebookAdsService(accessToken);

    const [businessesRes, businessAccessRes, accountUsersRes] = await Promise.all([
      adsService.getBusinesses(),
      businessId ? adsService.getBusinessAccess(businessId) : Promise.resolve(null),
      adAccountId ? adsService.getAdAccountUsers(adAccountId, businessId) : Promise.resolve(null),
    ]);

    return res.json({
      success: true,
      businesses: businessesRes?.success ? businessesRes.data || [] : [],
      businessesError: businessesRes?.success ? null : businessesRes?.error || null,
      businessAccess: businessAccessRes?.data || null,
      adAccountUsers: accountUsersRes?.data || null,
    });
  } catch (error) {
    console.error("❌ Error in getBusinessManagers controller:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to fetch Business Managers",
    });
  }
};

/**
 * Shared live connection health collector used by both
 * GET /api/v1/facebook-ads/connection/health and periodic monitoring.
 */
async function collectAdsConnectionHealth(companyId) {
  const prisma = getSharedPrismaClient();
  const allSaved = await prisma.facebookAdAccount.findMany({
    where: { companyId },
    select: {
      id: true,
      accountId: true,
      name: true,
      currency: true,
      timezone: true,
      isActive: true,
      settings: true,
    },
    orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
  });

  const savedAccounts = (allSaved || []).filter((a) => !isHiddenAdAccount(a));
  const savedById = new Map(
    savedAccounts.map((a) => [normalizeAdAccountId(a.accountId), a]),
  );
  const isShared = savedAccounts.length < (allSaved || []).length;
  const activeAcc = savedAccounts.find((a) => a.isActive) || savedAccounts[0] || null;

  let activeCampaignsCount = 0;
  if (activeAcc?.id && prisma.facebookCampaign?.count) {
    activeCampaignsCount = await prisma.facebookCampaign.count({
      where: { companyId, adAccountId: activeAcc.id },
    });
  }

  const activeSettings = activeAcc ? parseJsonObject(activeAcc.settings) : {};
  const activeSyncProblem = activeAcc ? syncProblemOf(activeAcc) : null;
  const insightsSyncedAt = activeSettings?.insightsSyncedAt || null;

  const accessToken = await getCompanyAdsAccessToken(companyId);
  const alerts = [];

  if (!accessToken) {
    alerts.push({
      code: "NO_ACCESS_TOKEN",
      severity: "high",
      message: "لا يوجد توكن ربط نشط لإعلانات Meta — يرجى إعادة الربط من /advertising/facebook-ads/connection.",
      recommendedAction: "reconnect_meta_ads",
    });
    return {
      connected: false,
      permissions: { ok: false, granted: [], declined: [], missingRequired: [] },
      accounts: {
        totalRemote: 0,
        totalSaved: savedAccounts.length,
        unsavedCount: 0,
        unsavedAccounts: [],
      },
      businessManagers: { count: 0, error: null },
      activeAccount: activeAcc
        ? {
            id: activeAcc.id,
            accountId: `act_${normalizeAdAccountId(activeAcc.accountId)}`,
            name: activeAcc.name,
            campaignsCount: activeCampaignsCount,
            insightsSyncedAt,
            syncProblem: activeSyncProblem,
            needsSync: true,
          }
        : null,
      alerts,
    };
  }

  const adsService = new FacebookAdsService(accessToken);
  const [permsRes, remoteAccountsRes, businessesRes] = await Promise.all([
    typeof adsService.getTokenPermissions === "function"
      ? adsService.getTokenPermissions()
      : Promise.resolve({ success: true, granted: [], declined: [], missingRequired: [] }),
    adsService.getAdAccounts(),
    typeof adsService.getBusinesses === "function"
      ? adsService.getBusinesses()
      : Promise.resolve({ success: true, data: [] }),
  ]);

  const remoteAccounts = remoteAccountsRes?.success ? remoteAccountsRes.data || [] : [];
  const unsavedAccounts = isShared
    ? []
    : remoteAccounts
        .filter((acc) => !savedById.has(normalizeAdAccountId(acc.account_id || acc.id)))
        .map((acc) => {
          const numId = normalizeAdAccountId(acc.account_id || acc.id);
          return {
            accountId: `act_${numId}`,
            name: acc.name || "Unnamed Account",
            status: acc.account_status ?? null,
            statusLabel: getFacebookAdAccountStatusLabel(acc.account_status),
            currency: acc.currency || null,
          };
        });

  if (permsRes?.missingRequired?.length) {
    alerts.push({
      code: "MISSING_PERMISSIONS",
      severity: "high",
      missingPermissions: permsRes.missingRequired,
      message: `صلاحيات ناقصة على توكن Meta: ${permsRes.missingRequired.join("، ")}. أعد الربط من /advertising/facebook-ads/connection.`,
      recommendedAction: "reauthorize_meta_oauth",
    });
  }

  const optionalCatalogOrLeads = ["catalog_management", "leads_retrieval"];
  const declinedSet = new Set(permsRes?.declined || []);
  const declinedOptional = optionalCatalogOrLeads.filter((scope) => declinedSet.has(scope));
  if (declinedOptional.length) {
    alerts.push({
      code: "OPTIONAL_PERMISSIONS_DECLINED",
      severity: "low",
      declinedPermissions: declinedOptional,
      reauthPath: "/advertising/facebook-ads/connection",
      message: `صلاحيات اختيارية غير ممنوحة على توكن Meta: ${declinedOptional.join("، ")}. هذه الصلاحيات تخص مزامنة كتالوج Meta أو نماذج الليدز (ولا تمنع إضافة/تعديل منتجات متجر MaxP). لمنحها، يقوم التاجر بإعادة الربط من /advertising/facebook-ads/connection (المسار يطلب الإذن تلقائياً عبر auth_type=rerequest) والموافقة عليها في شاشة Meta.`,
      recommendedAction: "merchant_reauthorize_from_ads_connection",
    });
  }

  if (activeSyncProblem) {
    alerts.push({
      code: "SYNC_PROBLEM",
      severity: "high",
      message: `توقفت مزامنة الحساب النشط (${activeAcc?.name || ""}): ${activeSyncProblem.message || activeSyncProblem.reason || "خطأ مزامنة"}`,
      recommendedAction: "sync_or_reconnect",
    });
  }

  const staleThresholdMs = 36 * 60 * 60 * 1000;
  const insightsStale =
    !insightsSyncedAt ||
    Date.now() - new Date(insightsSyncedAt).getTime() > staleThresholdMs;

  if (activeAcc && activeCampaignsCount === 0) {
    alerts.push({
      code: "ACTIVE_ACCOUNT_NO_CAMPAIGNS",
      severity: "medium",
      message: `الحساب النشط (${activeAcc.name}) مربوط لكن لا توجد حملات مزامَنة محلياً بعد (0 حملة) — شغّل المزامنة الفورية (facebook_ad_sync).`,
      recommendedAction: "run_facebook_ad_sync",
    });
  } else if (activeAcc && insightsStale) {
    alerts.push({
      code: "INSIGHTS_STALE",
      severity: "low",
      message: `بيانات أداء الحساب النشط (${activeAcc.name}) لم تُحدَّث خلال آخر 36 ساعة — يُنصح بتشغيل المزامنة الفورية.`,
      recommendedAction: "run_facebook_ad_sync",
    });
  }

  if (unsavedAccounts.length > 0) {
    const activeUnsaved = unsavedAccounts.filter((a) => Number(a.status) === 1);
    alerts.push({
      code: "UNSAVED_AD_ACCOUNTS",
      severity: activeUnsaved.length > 0 ? "medium" : "low",
      count: unsavedAccounts.length,
      activeUnsavedCount: activeUnsaved.length,
      sample: unsavedAccounts.slice(0, 5),
      message: `يوجد ${unsavedAccounts.length} حساب إعلاني متاح على توكن Meta غير مربوط بعد في MaxP (منها ${activeUnsaved.length} نشط).`,
      recommendedAction: "review_or_connect_accounts",
    });
  }

  return {
    connected: true,
    permissions: {
      ok: Boolean(permsRes?.success && !(permsRes?.missingRequired?.length)),
      granted: permsRes?.granted || [],
      declined: permsRes?.declined || [],
      missingRequired: permsRes?.missingRequired || [],
      error: permsRes?.success ? null : permsRes?.error || null,
    },
    accounts: {
      totalRemote: remoteAccounts.length,
      totalSaved: savedAccounts.length,
      unsavedCount: unsavedAccounts.length,
      unsavedAccounts: unsavedAccounts.slice(0, 25),
      remoteError: remoteAccountsRes?.success ? null : remoteAccountsRes?.error || null,
    },
    businessManagers: {
      count: businessesRes?.success ? (businessesRes.data || []).length : 0,
      degradedFields: Boolean(businessesRes?.degradedFields),
      error: businessesRes?.success ? null : businessesRes?.error || null,
    },
    activeAccount: activeAcc
      ? {
          id: activeAcc.id,
          accountId: `act_${normalizeAdAccountId(activeAcc.accountId)}`,
          name: activeAcc.name,
          currency: activeAcc.currency,
          campaignsCount: activeCampaignsCount,
          insightsSyncedAt,
          syncProblem: activeSyncProblem,
          needsSync: activeCampaignsCount === 0 || insightsStale,
        }
      : null,
    alerts,
  };
}

/**
 * GET /api/v1/facebook-ads/connection/health
 * فحص صحة ربط Meta الشامل (الصلاحيات، الحسابات غير المربوطة، Business Managers، حالة مزامنة الحساب النشط)
 */
const getAdsConnectionHealth = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ success: false, error: "Company ID is required" });
    }
    const health = await collectAdsConnectionHealth(companyId);
    return res.json({ success: true, data: health });
  } catch (error) {
    console.error("❌ Error in getAdsConnectionHealth controller:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to inspect Meta Ads connection health",
    });
  }
};

module.exports = {
  getAdAccounts,
  saveAdAccount,
  getSavedAdAccounts,
  setAdAccountVisibility,
  AD_ACCOUNT_ADMIN_ROLES,
  getAdsConnectionStatus,
  disconnectAdsConnectionSource,
  setPrimaryAdsConnectionSource,
  getInstagramAccounts,
  getBusinessManagers,
  getAdsConnectionHealth,
  collectAdsConnectionHealth,
};
