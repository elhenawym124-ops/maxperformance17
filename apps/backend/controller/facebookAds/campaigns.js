/**
 * Shared context imports
 */
const { recordFacebookAuditEvent } = require("../../utils/facebookAuditLog");
const adVerificationService = require("../../services/adVerificationService");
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


const getCampaigns = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.body.companyId;
    const requestedAdAccountId = req.query?.adAccountId || req.body?.adAccountId;
    if (!companyId) {
      return res.status(400).json({
        success: false,
        error: "Company ID is required",
      });
    }

    const adAccountScope = await getAdAccountReadScope(
      companyId,
      requestedAdAccountId,
    );

    if (!adAccountScope) {
      // لا يوجد حساب Meta مربوط: نعرض الحملات المحلية (غير المرتبطة بحساب)
      // بدل إرجاع قائمة فاضية تُخفي حملات العميل المُدخلة يدويًا.
      const localCampaigns = await getSharedPrismaClient().facebookCampaign.findMany({
        where: { companyId, adAccountId: null },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return res.json({
        success: true,
        data: localCampaigns,
        count: localCampaigns.length,
        meta: {
          accountScoped: false,
          adAccount: null,
          localOnly: true,
          hint: 'لا يوجد حساب إعلاني مربوط: تُعرض الحملات المحلية فقط.',
        },
      });
    }

    // جلب الحملات من قاعدة البيانات
    const campaigns = await getSharedPrismaClient().facebookCampaign.findMany({
      where: {
        companyId,
        adAccountId: adAccountScope.id,
      },
      include: {
        facebookAdsets: {
          include: {
            facebookAds: {
              include: {
                facebookAdInsights: {
                  take: 1,
                  orderBy: { date: "desc" },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const clientCampaigns = campaigns.map((campaign) =>
      buildCampaignClientPayload(campaign, adAccountScope),
    );

    res.json({
      success: true,
      data: clientCampaigns,
      count: clientCampaigns.length,
      meta: {
        accountScoped: true,
        adAccount: sanitizeFacebookAdAccountForClient(adAccountScope),
      },
    });
  } catch (error) {
    console.error("❌ Error getting campaigns:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/campaigns
 * إنشاء حملة جديدة
 */
const createCampaign = async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.body.companyId;
    if (!companyId) {
      return res.status(400).json({
        success: false,
        error: "Company ID is required",
      });
    }

    const {
      name,
      objective,
      status = "PAUSED",
      budgetType,
      budgetAmount,
      startDate,
      endDate,
      pixelId,
      adAccountId,
      // Campaign settings
      description,
      specialAdCategories,
      budgetOptimization,
      spendLimit,
      timezone,
      buyingType = "AUCTION",
      bidStrategy,
      // Targeting settings
      conversionLocation,
      optimizationGoal,
      targeting,
      // Placements settings
      placementType,
      placements,
    } = req.body;

    // التحقق من البيانات المطلوبة
    if (!name || !objective || !budgetType || !budgetAmount) {
      return res.status(400).json({
        success: false,
        error:
          "Missing required fields: name, objective, budgetType, budgetAmount",
      });
    }

    // جلب Access Token (مربوط بالحساب الإعلاني المطلوب عند تعدد التوكنات/BM)
    const accessToken = await getCompanyAdsAccessToken(companyId, adAccountId);
    if (!accessToken) {
      return res.status(400).json({
        success: false,
        error:
          "Facebook Access Token not found. Please connect your Facebook account first.",
      });
    }

    // جلب أو إنشاء Ad Account
    const adAccount = await getOrCreateAdAccount(
      companyId,
      accessToken,
      adAccountId,
    );
    if (!adAccount) {
      return res.status(400).json({
        success: false,
        error:
          "Ad Account not found. Please choose and activate your Ad Account first.",
      });
    }

    // إنشاء Service
    const adsService = new FacebookAdsService(accessToken, adAccount.accountId);

    // إنشاء الحملة في Facebook مع كل البيانات
    const facebookResult = await adsService.createCampaign({
      name,
      objective,
      status,
      adAccountId: adAccount.accountId,
      specialAdCategories: specialAdCategories || [],
      budgetOptimization: budgetOptimization || false,
      budgetType,
      budgetAmount,
      spendLimit,
      buyingType,
      bidStrategy,
    });

    if (!facebookResult.success) {
      return res.status(400).json({
        success: false,
        error: facebookResult.error,
      });
    }

    // حفظ الحملة في قاعدة البيانات مع كل البيانات
    const campaign = await getSharedPrismaClient().facebookCampaign.create({
      data: {
        companyId,
        adAccountId: adAccount.id,
        name,
        objective,
        status,
        facebookCampaignId: facebookResult.campaignId,
        budgetType,
        budgetAmount,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        pixelId,
        // حفظ كل الإعدادات في JSON
        settings: JSON.stringify({
          description,
          specialAdCategories,
          budgetOptimization,
          spendLimit,
          timezone,
          buyingType,
          bidStrategy,
          // Targeting settings
          conversionLocation,
          optimizationGoal,
          targeting,
          // Placements settings
          placementType,
          placements,
          meta: buildCampaignMetaSettings(
            {
              id: facebookResult.campaignId,
              status,
              configured_status: status,
              effective_status: status,
            },
            adAccount,
          ),
        }),
      },
    });

    // إذا كان هناك targeting، ننشئ Ad Set تلقائياً
    if (targeting && facebookResult.campaignId) {
      try {
        const adSetResult = await adsService.createAdSet(
          facebookResult.campaignId,
          {
            name: `${name} - Ad Set`,
            status,
            targeting,
            budgetType: budgetOptimization ? undefined : budgetType,
            budgetAmount: budgetOptimization ? undefined : budgetAmount,
            optimizationGoal: optimizationGoal || "LINK_CLICKS",
            billingEvent: "IMPRESSIONS",
            placementType,
            placements,
          },
        );

        if (adSetResult.success) {
          // حفظ Ad Set في قاعدة البيانات
          await getSharedPrismaClient().facebookAdset.create({
            data: {
              campaignId: campaign.id,
              facebookAdSetId: adSetResult.adSetId,
              name: `${name} - Ad Set`,
              status,
              targeting: JSON.stringify(targeting),
              budgetType: budgetType || "DAILY",
              budgetAmount: toFiniteNumber(budgetAmount),
              optimizationGoal: optimizationGoal || "LINK_CLICKS",
              settings: JSON.stringify({
                budgetOptimization: Boolean(budgetOptimization),
                budgetSource: budgetOptimization ? "CAMPAIGN" : "AD_SET",
              }),
            },
          });
          console.log("✅ Ad Set created automatically:", adSetResult.adSetId);
        }
      } catch (adSetError) {
        console.warn(
          "⚠️ Failed to create automatic Ad Set:",
          adSetError.message,
        );
        // لا نفشل الحملة إذا فشل إنشاء Ad Set
      }
    }

    res.json({
      success: true,
      data: campaign,
      message: "Campaign created successfully",
    });
  } catch (error) {
    console.error("❌ Error creating campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/full-ad
 * إنشاء إعلان كامل (Campaign + AdSet + Ad) في خطوة واحدة
 * هذا هو الـ endpoint الرئيسي لإنشاء إعلان من الـ Wizard
 */

const getCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;

    const campaign = await getSharedPrismaClient().facebookCampaign.findFirst({
      where: {
        id,
        companyId,
      },
      include: {
        facebookAdsets: {
          include: {
            facebookAds: {
              include: {
                facebookAdInsights: {
                  take: 30,
                  orderBy: { date: "desc" },
                },
              },
            },
          },
        },
        facebookAdAccount: true,
      },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Campaign not found",
      });
    }

    res.json({
      success: true,
      data: buildCampaignClientPayload(campaign, campaign.facebookAdAccount),
    });
  } catch (error) {
    console.error("❌ Error getting campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * PUT /api/v1/facebook-ads/campaigns/:id
 * تحديث حملة
 */
const updateCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;
    const updateData = req.body;

    // جلب الحملة
    const campaign = await getSharedPrismaClient().facebookCampaign.findFirst({
      where: { id, companyId },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Campaign not found",
      });
    }

    // تحديث في Facebook إذا كان موجود
    if (campaign.facebookCampaignId) {
      const accessToken = await getCompanyAdsAccessToken(companyId, campaign.adAccountId);
      if (accessToken) {
        const adsService = new FacebookAdsService(accessToken);
        const metaUpdateData = {};
        if (updateData.status) metaUpdateData.status = updateData.status;
        if (updateData.name) metaUpdateData.name = updateData.name;
        if (updateData.budgetAmount !== undefined) {
          const cents = Math.round(Number(updateData.budgetAmount) * 100);
          if (campaign.budgetType === "LIFETIME") {
            metaUpdateData.lifetime_budget = cents;
          } else {
            metaUpdateData.daily_budget = cents;
          }
        }
        if (Object.keys(metaUpdateData).length > 0) {
          await adsService.updateCampaign(
            campaign.facebookCampaignId,
            metaUpdateData,
          );
        }
      }
    }

    const updatePayload = { ...updateData };
    if (updateData.status || updateData.budgetAmount !== undefined) {
      const parsedSettings = parseJsonObject(campaign.settings);
      if (updateData.status) {
        parsedSettings.meta = {
          ...(parsedSettings.meta || {}),
          configuredStatus: updateData.status,
          effectiveStatus: updateData.status,
        };
      }
      updatePayload.settings = JSON.stringify(parsedSettings);
    }

    // تحديث في قاعدة البيانات
    const updated = await getSharedPrismaClient().facebookCampaign.update({
      where: { id },
      data: {
        ...updatePayload,
        updatedAt: new Date(),
      },
    });

    res.json({
      success: true,
      data: updated,
      message: "Campaign updated successfully",
    });
  } catch (error) {
    console.error("❌ Error updating campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * DELETE /api/v1/facebook-ads/campaigns/:id
 * حذف حملة
 */
const deleteCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;

    // جلب الحملة
    const campaign = await getSharedPrismaClient().facebookCampaign.findFirst({
      where: { id, companyId },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Campaign not found",
      });
    }

    // حذف من Facebook إذا كان موجود
    if (campaign.facebookCampaignId) {
      const accessToken = await getCompanyAdsAccessToken(companyId, campaign.adAccountId);
      if (accessToken) {
        const adsService = new FacebookAdsService(accessToken);
        await adsService.deleteCampaign(campaign.facebookCampaignId);
      }
    }

    // حذف من قاعدة البيانات
    await getSharedPrismaClient().facebookCampaign.delete({
      where: { id },
    });

    res.json({
      success: true,
      message: "Campaign deleted successfully",
    });
  } catch (error) {
    console.error("❌ Error deleting campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/campaigns/:id/pause
 * إيقاف حملة
 */
const pauseCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;

    const campaign = await getSharedPrismaClient().facebookCampaign.findFirst({
      where: { id, companyId },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Campaign not found",
      });
    }

    // إيقاف في Facebook
    if (campaign.facebookCampaignId) {
      const accessToken = await getCompanyAdsAccessToken(companyId, campaign.adAccountId);
      if (accessToken) {
        const adsService = new FacebookAdsService(accessToken);
        await adsService.updateCampaign(campaign.facebookCampaignId, {
          status: "PAUSED",
        });
      }
    }

    const parsedSettings = parseJsonObject(campaign.settings);
    parsedSettings.meta = {
      ...(parsedSettings.meta || {}),
      configuredStatus: "PAUSED",
      effectiveStatus: "PAUSED",
    };

    // تحديث في قاعدة البيانات
    const updated = await getSharedPrismaClient().facebookCampaign.update({
      where: { id },
      data: {
        status: "PAUSED",
        settings: JSON.stringify(parsedSettings),
      },
    });

    res.json({
      success: true,
      data: updated,
      message: "Campaign paused successfully",
    });
  } catch (error) {
    console.error("❌ Error pausing campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/campaigns/:id/resume
 * استئناف حملة
 */
const resumeCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = req.user?.companyId;

    const campaign = await getSharedPrismaClient().facebookCampaign.findFirst({
      where: { id, companyId },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Campaign not found",
      });
    }

    // تفعيل في Facebook
    if (campaign.facebookCampaignId) {
      const accessToken = await getCompanyAdsAccessToken(companyId, campaign.adAccountId);
      if (accessToken) {
        const adsService = new FacebookAdsService(accessToken);
        await adsService.updateCampaign(campaign.facebookCampaignId, {
          status: "ACTIVE",
        });
      }
    }

    const parsedSettings = parseJsonObject(campaign.settings);
    parsedSettings.meta = {
      ...(parsedSettings.meta || {}),
      configuredStatus: "ACTIVE",
      effectiveStatus: "ACTIVE",
    };

    // تحديث في قاعدة البيانات
    const updated = await getSharedPrismaClient().facebookCampaign.update({
      where: { id },
      data: {
        status: "ACTIVE",
        settings: JSON.stringify(parsedSettings),
      },
    });

    res.json({
      success: true,
      data: updated,
      message: "Campaign resumed successfully",
    });
  } catch (error) {
    console.error("❌ Error resuming campaign:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

const getBulkStatusModel = (entityType) => {
  switch (String(entityType || "").toLowerCase()) {
    case "campaign":
    case "campaigns":
      return {
        type: "campaign",
        prismaKey: "facebookCampaign",
        metaIdKey: "facebookCampaignId",
        findWhere: (ids, companyId) => ({
          companyId,
          OR: [{ id: { in: ids } }, { facebookCampaignId: { in: ids } }],
        }),
        findInclude: undefined,
        getAdAccountId: (record) => record?.adAccountId || null,
        serviceUpdate: (adsService, metaId, status) =>
          adsService.updateCampaign(metaId, { status }),
      };
    case "adset":
    case "adsets":
    case "ad_set":
    case "ad_sets":
      return {
        type: "adset",
        prismaKey: "facebookAdset",
        metaIdKey: "facebookAdSetId",
        findWhere: (ids, companyId) => ({
          facebookCampaign: { companyId },
          OR: [{ id: { in: ids } }, { facebookAdSetId: { in: ids } }],
        }),
        findInclude: { facebookCampaign: { select: { adAccountId: true } } },
        getAdAccountId: (record) => record?.facebookCampaign?.adAccountId || null,
        serviceUpdate: (adsService, metaId, status) =>
          adsService.updateAdSet(metaId, { status }),
      };
    case "ad":
    case "ads":
      return {
        type: "ad",
        prismaKey: "facebookAd",
        metaIdKey: "facebookAdId",
        findWhere: (ids, companyId) => ({
          companyId,
          OR: [{ id: { in: ids } }, { facebookAdId: { in: ids } }],
        }),
        findInclude: {
          facebookAdset: {
            select: { facebookCampaign: { select: { adAccountId: true } } },
          },
        },
        getAdAccountId: (record) =>
          record?.facebookAdset?.facebookCampaign?.adAccountId || null,
        serviceUpdate: (adsService, metaId, status) =>
          adsService.updateAd(metaId, { status }),
      };
    default:
      return null;
  }
};

const resolveBulkStatus = (action, explicitStatus) => {
  const normalizedAction = String(action || "").toLowerCase();
  const normalizedStatus = String(explicitStatus || "").toUpperCase();

  if (normalizedAction === "pause") return "PAUSED";
  if (normalizedAction === "resume") return "ACTIVE";
  if (normalizedAction === "delete") return "DELETE_NOT_SUPPORTED";
  if (["PAUSED", "ACTIVE"].includes(normalizedStatus)) return normalizedStatus;
  return null;
};

const BULK_STATUS_AT_ONCE = 5;

/**
 * POST /api/v1/facebook-ads/bulk/status
 * تحديث حالة عدة Campaigns / AdSets / Ads بأمان
 */
const bulkUpdateStatus = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const { entityType, targetType, ids, action, status } = req.body || {};
    const model = getBulkStatusModel(entityType || targetType);
    const nextStatus = resolveBulkStatus(action, status);
    const uniqueIds = Array.from(
      new Set(
        (Array.isArray(ids) ? ids : [])
          .map((id) => String(id || "").trim())
          .filter(Boolean),
      ),
    );

    if (!companyId) {
      return res.status(401).json({
        success: false,
        error: "Company context is required.",
      });
    }

    if (!model) {
      return res.status(400).json({
        success: false,
        error: "entityType must be one of campaign, adset, or ad.",
      });
    }

    if (nextStatus === "DELETE_NOT_SUPPORTED") {
      return res.status(400).json({
        success: false,
        error: "Bulk delete is not enabled. Use single-item delete routes with explicit confirmation.",
      });
    }

    if (!nextStatus) {
      return res.status(400).json({
        success: false,
        error: "Bulk status supports only pause/resume actions or ACTIVE/PAUSED status.",
      });
    }

    if (uniqueIds.length === 0 || uniqueIds.length > 50) {
      return res.status(400).json({
        success: false,
        error: "ids must include between 1 and 50 local record ids.",
      });
    }

    const prisma = getSharedPrismaClient();
    const records = await prisma[model.prismaKey].findMany({
      where: model.findWhere(uniqueIds, companyId),
      ...(model.findInclude ? { include: model.findInclude } : {}),
    });
    const recordsById = new Map();
    for (const record of records) {
      recordsById.set(record.id, record);
      if (record[model.metaIdKey]) {
        recordsById.set(String(record[model.metaIdKey]), record);
      }
    }
    const adsServiceCache = new Map();
    const getAdsServiceForRecord = async (record) => {
      const adAccountId = model.getAdAccountId(record) || null;
      const cacheKey = adAccountId || "__default__";
      if (!adsServiceCache.has(cacheKey)) {
        const token = await getCompanyAdsAccessToken(companyId, adAccountId);
        adsServiceCache.set(cacheKey, token ? new FacebookAdsService(token) : null);
      }
      return adsServiceCache.get(cacheKey);
    };
    const updateOne = async (id) => {
      const record = recordsById.get(id);
      if (!record) {
        return { id, success: false, error: "Record not found for this company." };
      }

      const metaId = record[model.metaIdKey];
      const adsService = metaId ? await getAdsServiceForRecord(record) : null;
      if (metaId && !adsService) {
        return { id, success: false, error: "Facebook Ads Access Token not found." };
      }

      if (metaId) {
        const metaResult = await model.serviceUpdate(adsService, metaId, nextStatus);
        if (!metaResult?.success) {
          return {
            id,
            success: false,
            metaId,
            error: metaResult?.error || "Meta status update failed.",
          };
        }
      }

      const updated = await prisma[model.prismaKey]
        .update({
          where: { id: record.id },
          data: {
            status: nextStatus,
            updatedAt: new Date(),
          },
        })
        .catch((error) => {
          // It did change on Meta, and the next sync brings our copy up to date.
          if (!metaId) throw error;
          console.error("❌ Facebook Ads status changed on Meta but was not saved:", metaId, error.message);
          return null;
        });

      return {
        id,
        localId: record.id,
        name: record.name || null,
        success: true,
        status: nextStatus,
        metaId: metaId || null,
        metaUpdated: Boolean(metaId),
        data: updated,
      };
    };

    // Meta takes about a second per item and an approval waits 60 seconds, so a few run at once.
    // One item that breaks must not hide what happened to the others.
    const results = [];
    for (let i = 0; i < uniqueIds.length; i += BULK_STATUS_AT_ONCE) {
      results.push(
        ...(await Promise.all(
          uniqueIds
            .slice(i, i + BULK_STATUS_AT_ONCE)
            .map((id) => updateOne(id).catch((error) => ({ id, success: false, error: error.message }))),
        )),
      );
    }

    const failed = results.filter((result) => !result.success);
    const updatedCount = results.length - failed.length;

    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: "FACEBOOK_ADS_BULK_STATUS_UPDATED",
      description: `تحديث جماعي لحالة ${updatedCount} من ${results.length} (${model.type}) إلى ${nextStatus}`,
      targetType: `FACEBOOK_${model.type.toUpperCase()}`,
      targetId: uniqueIds.slice(0, 5).join(","),
      severity: "HIGH",
      metadata: {
        scope: "ads",
        entityType: model.type,
        status: nextStatus,
        updatedCount,
        failedCount: failed.length,
        ids: uniqueIds,
      },
    }).catch(() => {});

    return res.status(failed.length > 0 ? 207 : 200).json({
      success: failed.length === 0,
      entityType: model.type,
      status: nextStatus,
      updatedCount,
      failedCount: failed.length,
      results,
    });
  } catch (error) {
    console.error("❌ Error bulk updating Facebook Ads status:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * POST /api/v1/facebook-ads/bulk/budget
 * تحديث الميزانية اليومية لعدة حملات أو مجموعات إعلانية في خطوة واحدة مع سجل تدقيق
 */
const BULK_MAX_DAILY_BUDGET = 10000;

const bulkUpdateBudget = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    const rawType = String(req.body?.entityType || req.body?.targetType || "campaign").toLowerCase();
    const isCampaign = rawType === "campaign" || rawType === "campaigns";
    const isAdSet = ["adset", "adsets", "ad_set", "ad_sets"].includes(rawType);
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const allowHighJump = Boolean(req.body?.allowHighJump);

    if (!companyId) {
      return res.status(401).json({ success: false, error: "Company context is required." });
    }
    if (!isCampaign && !isAdSet) {
      return res.status(400).json({
        success: false,
        error: "entityType must be campaign or adset for bulk budget updates.",
      });
    }
    if (items.length === 0 || items.length > 25) {
      return res.status(400).json({
        success: false,
        error: "items must include between 1 and 25 entries.",
      });
    }

    const normalizedItems = items
      .map((item) => ({
        id: String(item?.id || item?.campaignId || item?.adSetId || "").trim(),
        dailyBudget: Number(item?.dailyBudget ?? item?.daily_budget),
      }))
      .filter((item) => item.id);

    if (!normalizedItems.length) {
      return res.status(400).json({ success: false, error: "Valid item IDs are required." });
    }

    const prisma = getSharedPrismaClient();
    const ids = Array.from(new Set(normalizedItems.map((item) => item.id)));

    const records = isCampaign
      ? await prisma.facebookCampaign.findMany({
          where: { companyId, OR: [{ id: { in: ids } }, { facebookCampaignId: { in: ids } }] },
        })
      : await prisma.facebookAdset.findMany({
          where: {
            facebookCampaign: { companyId },
            OR: [{ id: { in: ids } }, { facebookAdSetId: { in: ids } }],
          },
          include: { facebookCampaign: { select: { adAccountId: true } } },
        });

    const adsServiceCache = new Map();
    const getAdsServiceForRecord = async (record) => {
      const adAccountId = isCampaign
        ? record?.adAccountId || null
        : record?.facebookCampaign?.adAccountId || null;
      const cacheKey = adAccountId || "__default__";
      if (!adsServiceCache.has(cacheKey)) {
        const token = await getCompanyAdsAccessToken(companyId, adAccountId);
        adsServiceCache.set(cacheKey, token ? new FacebookAdsService(token) : null);
      }
      return adsServiceCache.get(cacheKey);
    };
    const defaultAdsService = await getAdsServiceForRecord(records[0] || null);
    if (!defaultAdsService && records.length === 0) {
      const fallbackToken = await getCompanyAdsAccessToken(companyId);
      if (!fallbackToken) {
        return res.status(400).json({
          success: false,
          error: "Facebook Ads Access Token not found.",
        });
      }
    }

    const metaKey = isCampaign ? "facebookCampaignId" : "facebookAdSetId";
    const recordsByLookup = new Map();
    for (const record of records) {
      recordsByLookup.set(record.id, record);
      if (record[metaKey]) recordsByLookup.set(String(record[metaKey]), record);
    }

    const results = [];
    for (const item of normalizedItems) {
      if (!Number.isFinite(item.dailyBudget) || item.dailyBudget <= 0) {
        results.push({ id: item.id, success: false, error: "مبلغ الميزانية اليومية غير صالح." });
        continue;
      }
      if (item.dailyBudget > BULK_MAX_DAILY_BUDGET) {
        results.push({
          id: item.id,
          success: false,
          error: `الميزانية اليومية تتجاوز سقف الأمان الأقصى (${BULK_MAX_DAILY_BUDGET} ج.م/يوم).`,
        });
        continue;
      }

      const record = recordsByLookup.get(item.id);
      if (!record) {
        results.push({ id: item.id, success: false, error: "Record not found for this company." });
        continue;
      }

      const metaId = record[metaKey];
      if (!metaId) {
        results.push({ id: item.id, success: false, error: "No Meta ID linked to this record." });
        continue;
      }

      const adsService = await getAdsServiceForRecord(record);
      if (!adsService) {
        results.push({ id: item.id, metaId, success: false, error: "Facebook Ads Access Token not found." });
        continue;
      }

      try {
        let currentBudget = Number(record.budgetAmount || 0);
        let updateTarget = isCampaign ? { level: "campaign", id: metaId } : { level: "adset", id: metaId };

        if (isCampaign) {
          const { data: live } = await axios.get(`${adsService.baseUrl}/${metaId}`, {
            params: {
              access_token: adsService.accessToken,
              fields: "daily_budget,adsets.limit(100){id,name,status,daily_budget}",
            },
            timeout: 12000,
          });
          if (Number(live?.daily_budget) > 0) {
            currentBudget = Number(live.daily_budget) / 100;
          } else {
            const adSets = live?.adsets?.data || [];
            const active = adSets.filter((s) => s.status === "ACTIVE");
            const spending = active.length ? active : adSets;
            if (spending.length > 1) {
              results.push({
                id: item.id,
                metaId,
                success: false,
                error: `ميزانية الحملة موزعة على ${spending.length} مجموعات إعلانية — استهدف الـ adsets مباشرة.`,
              });
              continue;
            }
            if (!(Number(spending[0]?.daily_budget) > 0)) {
              results.push({
                id: item.id,
                metaId,
                success: false,
                error: "لا توجد ميزانية يومية على الحملة أو مجموعتها على فيسبوك.",
              });
              continue;
            }
            currentBudget = Number(spending[0].daily_budget) / 100;
            updateTarget = { level: "adset", id: spending[0].id };
          }
        } else {
          const { data: live } = await axios.get(`${adsService.baseUrl}/${metaId}`, {
            params: { access_token: adsService.accessToken, fields: "daily_budget" },
            timeout: 12000,
          });
          if (Number(live?.daily_budget) > 0) {
            currentBudget = Number(live.daily_budget) / 100;
          }
        }

        const verification = await adVerificationService.verifyBudgetUpdate(companyId, {
          campaignId: metaId,
          newDailyBudget: item.dailyBudget,
          currentDailyBudget: currentBudget,
          allowHighJump,
        });
        if (!verification.verified) {
          results.push({
            id: item.id,
            metaId,
            success: false,
            error: verification.blockers.join(" "),
            blockers: verification.blockers,
          });
          continue;
        }

        const metaResult =
          updateTarget.level === "campaign"
            ? await adsService.updateCampaign(updateTarget.id, {
                daily_budget: Math.round(item.dailyBudget * 100),
              })
            : await adsService.updateAdSet(updateTarget.id, {
                budgetType: "DAILY",
                budgetAmount: item.dailyBudget,
              });

        if (!metaResult?.success) {
          results.push({
            id: item.id,
            metaId,
            success: false,
            error: metaResult?.error?.error?.message || metaResult?.error || "Meta budget update failed.",
          });
          continue;
        }

        if (isCampaign) {
          await prisma.facebookCampaign.update({
            where: { id: record.id },
            data: { budgetAmount: item.dailyBudget, updatedAt: new Date() },
          });
          if (updateTarget.level === "adset") {
            await prisma.facebookAdset.updateMany({
              where: { facebookAdSetId: updateTarget.id, facebookCampaign: { companyId } },
              data: { budgetAmount: item.dailyBudget, updatedAt: new Date() },
            });
          }
        } else {
          await prisma.facebookAdset.update({
            where: { id: record.id },
            data: { budgetAmount: item.dailyBudget, updatedAt: new Date() },
          });
        }

        results.push({
          id: item.id,
          localId: record.id,
          name: record.name || null,
          metaId,
          success: true,
          previousDailyBudget: currentBudget,
          dailyBudget: item.dailyBudget,
        });
      } catch (itemErr) {
        results.push({
          id: item.id,
          metaId,
          success: false,
          error: itemErr.response?.data?.error?.message || itemErr.message,
        });
      }
    }

    const failed = results.filter((r) => !r.success);
    const updatedCount = results.length - failed.length;
    const entityLabel = isCampaign ? "campaign" : "adset";

    await recordFacebookAuditEvent({
      companyId,
      userId: req.user?.id || null,
      action: "FACEBOOK_ADS_BULK_BUDGET_UPDATED",
      description: `تعديل جماعي لميزانية ${updatedCount} من ${results.length} (${entityLabel})`,
      targetType: `FACEBOOK_${entityLabel.toUpperCase()}`,
      targetId: ids.slice(0, 5).join(","),
      severity: "HIGH",
      metadata: {
        scope: "ads",
        entityType: entityLabel,
        updatedCount,
        failedCount: failed.length,
        items: results.map((r) => ({
          id: r.id,
          metaId: r.metaId || null,
          success: r.success,
          previousDailyBudget: r.previousDailyBudget ?? null,
          dailyBudget: r.dailyBudget ?? null,
          error: r.error || null,
        })),
      },
    }).catch(() => {});

    return res.status(failed.length > 0 ? 207 : 200).json({
      success: failed.length === 0,
      entityType: entityLabel,
      updatedCount,
      failedCount: failed.length,
      results,
    });
  } catch (error) {
    console.error("❌ Error bulk updating Facebook Ads budgets:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = {
  getCampaigns,
  createCampaign,
  getCampaign,
  updateCampaign,
  deleteCampaign,
  pauseCampaign,
  resumeCampaign,
  bulkUpdateStatus,
  bulkUpdateBudget,
};
