const { getSharedPrismaClient } = require('./sharedDatabase');
const { FacebookAdLibraryService } = require('./facebookAdLibraryService');
const { getCompanyAdsAccessToken } = require('../controller/facebookAds/_shared/tokens');

const getPrisma = () => getSharedPrismaClient();

function buildMetaAdLibraryWebUrl({ searchTerms, pageIds, countries, activeStatus = 'ALL' }) {
  const country = (Array.isArray(countries) && countries[0] ? String(countries[0]) : 'EG').toUpperCase();
  const statusMap = { ACTIVE: 'active', INACTIVE: 'inactive', ALL: 'all' };
  const params = new URLSearchParams({
    active_status: statusMap[String(activeStatus || 'ALL').toUpperCase()] || 'all',
    ad_type: 'all',
    country,
  });
  if (Array.isArray(pageIds) && pageIds.length > 0) {
    params.set('view_all_page_id', String(pageIds[0]));
  } else if (searchTerms) {
    params.set('q', String(searchTerms));
  }
  return `https://www.facebook.com/ads/library/?${params.toString()}`;
}

function extractFacebookPageIds(competitor, explicitPageIds) {
  const fromExplicit = Array.isArray(explicitPageIds)
    ? explicitPageIds.map((v) => String(v || '').trim()).filter((v) => /^\d{5,}$/.test(v))
    : [];
  if (fromExplicit.length > 0) return fromExplicit.slice(0, 10);

  const ids = [];
  const meta = competitor?.metadata && typeof competitor.metadata === 'object' ? competitor.metadata : {};
  if (meta.facebookPageId && /^\d{5,}$/.test(String(meta.facebookPageId).trim())) {
    ids.push(String(meta.facebookPageId).trim());
  }
  for (const profile of competitor?.socialProfiles || []) {
    if (String(profile.platform || '').toLowerCase() !== 'facebook') continue;
    const raw = String(profile.profileUrl || '');
    const idMatch = raw.match(/(?:profile\.php\?id=|view_all_page_id=|pages\/[^/]+\/)(\d{5,})/i);
    if (idMatch && !ids.includes(idMatch[1])) {
      ids.push(idMatch[1]);
    }
  }
  return ids.slice(0, 10);
}

class CompetitorAdService {
  async upsertCampaign(companyId, competitorId, platform, data) {
    return getPrisma().competitorAdCampaign.upsert({
      where: {
        competitorId_platform_campaignId: {
          competitorId,
          platform,
          campaignId: data.campaignId,
        },
      },
      create: {
        platform,
        campaignId: data.campaignId,
        campaignName: data.campaignName,
        objective: data.objective,
        status: data.status,
        startedAt: data.startedAt,
        stoppedAt: data.stoppedAt,
        budget: data.budget,
        budgetCurrency: data.budgetCurrency || 'USD',
        spend: data.spend,
        impressions: data.impressions,
        clicks: data.clicks,
        conversions: data.conversions,
        reach: data.reach,
        frequency: data.frequency,
        ctr: data.ctr,
        cpc: data.cpc,
        cpm: data.cpm,
        roas: data.roas,
        competitorId,
        companyId,
      },
      update: {
        campaignName: data.campaignName,
        objective: data.objective,
        status: data.status,
        startedAt: data.startedAt,
        stoppedAt: data.stoppedAt,
        budget: data.budget,
        spend: data.spend,
        impressions: data.impressions,
        clicks: data.clicks,
        conversions: data.conversions,
        reach: data.reach,
        frequency: data.frequency,
        ctr: data.ctr,
        cpc: data.cpc,
        cpm: data.cpm,
        roas: data.roas,
        lastUpdated: new Date(),
      },
    });
  }

  async getCampaigns(companyId, competitorId, platform = null) {
    const where = { companyId, competitorId };
    if (platform) where.platform = platform;

    return getPrisma().competitorAdCampaign.findMany({
      where,
      include: {
        adCreatives: { take: 10, orderBy: { lastSeen: 'desc' } },
      },
      orderBy: { lastUpdated: 'desc' },
    });
  }

  async getCampaign(companyId, competitorId, campaignId) {
    return getPrisma().competitorAdCampaign.findFirst({
      where: { companyId, competitorId, id: campaignId },
      include: {
        adCreatives: {
          orderBy: { lastSeen: 'desc' },
        },
      },
    });
  }

  async upsertCreative(campaignId, data) {
    return getPrisma().competitorAdCreative.upsert({
      where: {
        campaignId_adId: { campaignId, adId: data.adId },
      },
      create: {
        campaignId,
        adId: data.adId,
        platform: data.platform,
        adType: data.adType,
        status: data.status,
        headline: data.headline,
        primaryText: data.primaryText,
        description: data.description,
        callToAction: data.callToAction,
        landingPageUrl: data.landingPageUrl,
        imageUrl: data.imageUrl,
        videoUrl: data.videoUrl,
        adFormat: data.adFormat,
        impressions: data.impressions,
        clicks: data.clicks,
        ctr: data.ctr,
        spend: data.spend,
        firstSeen: new Date(),
        lastSeen: new Date(),
      },
      update: {
        adType: data.adType,
        status: data.status,
        headline: data.headline,
        primaryText: data.primaryText,
        description: data.description,
        callToAction: data.callToAction,
        landingPageUrl: data.landingPageUrl,
        imageUrl: data.imageUrl,
        videoUrl: data.videoUrl,
        adFormat: data.adFormat,
        impressions: data.impressions,
        clicks: data.clicks,
        ctr: data.ctr,
        spend: data.spend,
        lastSeen: new Date(),
      },
    });
  }

  async getCreatives(companyId, competitorId, campaignId = null) {
    const where = { campaign: { companyId, competitorId } };
    if (campaignId) where.campaignId = campaignId;

    return getPrisma().competitorAdCreative.findMany({
      where,
      include: {
        campaign: true,
      },
      orderBy: { lastSeen: 'desc' },
    });
  }

  async getAdIntelligence(companyId, competitorId, platform = null) {
    const where = { companyId, competitorId };
    if (platform) where.platform = platform;

    return getPrisma().competitorAdIntelligence.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async addAdIntelligence(companyId, competitorId, data) {
    return getPrisma().competitorAdIntelligence.create({
      data: {
        platform: data.platform,
        advertiserId: data.advertiserId,
        advertiserName: data.advertiserName,
        adLibraryId: data.adLibraryId,
        adType: data.adType,
        creativeDetails: data.creativeDetails,
        targeting: data.targeting,
        placements: data.placements,
        startDate: data.startDate,
        endDate: data.endDate,
        impressionsMin: data.impressionsMin,
        impressionsMax: data.impressionsMax,
        spendMin: data.spendMin,
        spendMax: data.spendMax,
        pageId: data.pageId,
        pageName: data.pageName,
        metadata: data.metadata,
        competitorId,
        companyId,
      },
    });
  }

  async getAdSummary(companyId, competitorId, platform = null) {
    const where = { companyId, competitorId };
    if (platform) where.platform = platform;

    const campaigns = await getPrisma().competitorAdCampaign.findMany({
      where,
    });

    const totalSpend = campaigns.reduce((sum, c) => sum + Number(c.spend || 0), 0);
    const totalImpressions = campaigns.reduce((sum, c) => sum + (c.impressions || 0), 0);
    const totalClicks = campaigns.reduce((sum, c) => sum + (c.clicks || 0), 0);
    const totalConversions = campaigns.reduce((sum, c) => sum + (c.conversions || 0), 0);

    const avgCTR = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : 0;
    const avgCPC = totalClicks > 0 ? (totalSpend / totalClicks).toFixed(2) : 0;
    const avgROAS = totalSpend > 0 ? (totalConversions * avgCPC / totalSpend).toFixed(2) : 0;

    const byPlatform = {};
    for (const c of campaigns) {
      if (!byPlatform[c.platform]) byPlatform[c.platform] = [];
      byPlatform[c.platform].push(c);
    }

    const platformStats = Object.entries(byPlatform).map(([plat, camps]) => ({
      platform: plat,
      campaignCount: camps.length,
      totalSpend: camps.reduce((s, c) => s + Number(c.spend || 0), 0),
      totalImpressions: camps.reduce((s, c) => s + (c.impressions || 0), 0),
      totalClicks: camps.reduce((s, c) => s + (c.clicks || 0), 0),
    }));

    return {
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter(c => c.status === 'active').length,
      totalSpend: totalSpend.toFixed(2),
      totalImpressions,
      totalClicks,
      totalConversions,
      avgCTR,
      avgCPC,
      avgROAS,
      platformStats,
    };
  }

  async getTopCreatives(companyId, competitorId, platform, limit = 10) {
    return getPrisma().competitorAdCreative.findMany({
      where: {
        campaign: { companyId, competitorId, platform },
      },
      include: {
        campaign: true,
      },
      orderBy: { impressions: 'desc' },
      take: limit,
    });
  }

  async deleteCampaign(companyId, competitorId, campaignId) {
    return getPrisma().competitorAdCampaign.deleteMany({
      where: { companyId, competitorId, id: campaignId },
    });
  }

  async syncMetaAdLibrary(companyId, competitorId, options = {}) {
    const prisma = getPrisma();
    const competitor = await prisma.competitor.findFirst({
      where: { id: competitorId, companyId },
      include: {
        socialProfiles: { select: { id: true, platform: true, profileUrl: true } },
        ads: { where: { platform: 'facebook' }, orderBy: { lastSeen: 'desc' }, take: 200 },
      },
    });
    if (!competitor) {
      return { success: false, statusCode: 404, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
    }

    const countries = Array.isArray(options.countries) && options.countries.length > 0
      ? options.countries.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
      : ['EG'];
    const pageIds = extractFacebookPageIds(competitor, options.pageIds);
    const searchTerms = String(options.searchTerms || '').trim() || (pageIds.length === 0 ? competitor.name : '');
    const adLibraryWebUrl = buildMetaAdLibraryWebUrl({ searchTerms, pageIds, countries, activeStatus: 'ALL' });

    const accessToken = await getCompanyAdsAccessToken(companyId);
    if (!accessToken) {
      return {
        success: false,
        statusCode: 401,
        status: 'META_ADS_TOKEN_REQUIRED',
        error: 'حساب إعلانات فيسبوك غير مربوط حالياً. اربط حساب إعلانات فيسبوك أولاً لتفعيل فحص مكتبة إعلانات Meta.',
        adLibraryWebUrl,
      };
    }

    const adLibraryService = new FacebookAdLibraryService(accessToken);
    const searchResult = await adLibraryService.search({
      searchTerms: searchTerms || undefined,
      pageIds: pageIds.length > 0 ? pageIds : undefined,
      countries,
      adActiveStatus: options.adActiveStatus || 'ALL',
      limit: Math.min(Math.max(Number(options.limit) || 25, 1), 100),
    });

    if (!searchResult.success) {
      const errMsg = String(searchResult.error || 'فشل الاستعلام من مكتبة إعلانات Meta');
      const isPermErr = /permission for this action|ad library|not authorized|oauth|access denied/i.test(errMsg);
      return {
        success: false,
        statusCode: 400,
        status: isPermErr ? 'META_AD_LIBRARY_PERMISSION_REQUIRED' : 'META_AD_LIBRARY_ERROR',
        error: isPermErr
          ? 'تطبيق فيسبوك المربوط لا يملك بعد صلاحية Meta Ad Library API (/ads_archive) — يرجى تفعيلها من facebook.com/ads/library/api.'
          : errMsg,
        metaError: errMsg,
        errorCode: searchResult.errorCode || null,
        adLibraryWebUrl,
      };
    }

    const verifiedAt = new Date();
    const verifiedAtIso = verifiedAt.toISOString();
    const liveAds = Array.isArray(searchResult.data) ? searchResult.data : [];
    const existingByAdId = new Map();
    for (const saved of competitor.ads || []) {
      if (saved.adId) existingByAdId.set(String(saved.adId), saved);
    }

    const newAds = [];
    const stoppedAds = [];
    let activeCount = 0;
    let inactiveCount = 0;

    for (const live of liveAds) {
      const externalId = live.id ? String(live.id) : null;
      if (!externalId) continue;

      const isActive = !live.ad_delivery_stop_time;
      const nextStatus = isActive ? 'active' : 'inactive';
      if (isActive) activeCount += 1;
      else inactiveCount += 1;

      const startedAtDate = live.ad_delivery_start_time ? new Date(live.ad_delivery_start_time) : verifiedAt;
      const validStart = Number.isNaN(startedAtDate.getTime()) ? verifiedAt : startedAtDate;
      const headline = Array.isArray(live.ad_creative_link_titles) && live.ad_creative_link_titles[0]
        ? String(live.ad_creative_link_titles[0]).slice(0, 300)
        : null;
      const copy = Array.isArray(live.ad_creative_bodies) && live.ad_creative_bodies[0]
        ? String(live.ad_creative_bodies[0]).slice(0, 2000)
        : '';

      const metaPayload = {
        source: 'meta_ad_library_api',
        lastVerifiedAt: verifiedAtIso,
        isActive,
        startedAt: live.ad_delivery_start_time || null,
        stoppedAt: live.ad_delivery_stop_time || null,
        snapshotUrl: live.ad_snapshot_url || null,
        pageId: live.page_id || null,
        pageName: live.page_name || null,
        publisherPlatforms: Array.isArray(live.publisher_platforms) ? live.publisher_platforms : [],
      };

      const existing = existingByAdId.get(externalId);
      if (!existing) {
        await prisma.competitorAd.create({
          data: {
            platform: 'facebook',
            adId: externalId,
            headline,
            copy,
            destinationUrl: live.ad_snapshot_url || null,
            status: nextStatus,
            firstSeen: validStart,
            lastSeen: verifiedAt,
            metadata: metaPayload,
            competitorId,
          },
        });
        newAds.push({
          adId: externalId,
          headline: headline || copy.slice(0, 80),
          status: nextStatus,
          startedAt: live.ad_delivery_start_time || null,
          snapshotUrl: live.ad_snapshot_url || null,
        });
      } else {
        const prevMeta = existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
        await prisma.competitorAd.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            lastSeen: verifiedAt,
            ...(headline && !existing.headline ? { headline } : {}),
            ...(copy && !existing.copy ? { copy } : {}),
            metadata: { ...prevMeta, ...metaPayload },
          },
        });
        if (existing.status === 'active' && nextStatus === 'inactive') {
          stoppedAds.push({
            adId: externalId,
            headline: existing.headline || headline || copy.slice(0, 80),
            stoppedAt: live.ad_delivery_stop_time || verifiedAtIso,
          });
        }
      }
    }

    const prevCompMeta = competitor.metadata && typeof competitor.metadata === 'object' ? competitor.metadata : {};
    await prisma.competitor.update({
      where: { id: competitorId },
      data: {
        metadata: {
          ...prevCompMeta,
          adLibraryLastVerifiedAt: verifiedAtIso,
          adLibraryActiveCount: activeCount,
          adLibraryInactiveCount: inactiveCount,
        },
      },
    });

    if (newAds.length > 0 || stoppedAds.length > 0) {
      const parts = [];
      if (newAds.length > 0) parts.push(`${newAds.length} إعلان جديد`);
      if (stoppedAds.length > 0) parts.push(`${stoppedAds.length} إعلان توقّف`);
      const alertTitle = `تحديث إعلانات المنافس (${competitor.name}): ${parts.join(' و')}`;
      const alertMessage = `تم فحص مكتبة إعلانات Meta للمنافس ${competitor.name}: ${activeCount} نشط، ${inactiveCount} متوقف (${parts.join('، ')}).`;

      try {
        const changelogService = require('./competitorChangelogService');
        await changelogService.recordChange(companyId, competitorId, {
          type: 'AD_CHANGE',
          title: alertTitle,
          description: alertMessage,
          diff: {
            verifiedAt: verifiedAtIso,
            newAdsCount: newAds.length,
            stoppedAdsCount: stoppedAds.length,
            newAds: newAds.slice(0, 10),
            stoppedAds: stoppedAds.slice(0, 10),
          },
          severity: 'medium',
        });
      } catch (err) {
        console.warn('[CompetitorAdService] changelog record failed:', err.message);
      }

      try {
        if (prisma.notification && typeof prisma.notification.create === 'function') {
          await prisma.notification.create({
            data: {
              companyId,
              userId: null,
              type: 'COMPETITOR_AD_ALERT',
              title: alertTitle,
              message: alertMessage,
              data: {
                competitorId,
                competitorName: competitor.name,
                newAdsCount: newAds.length,
                stoppedAdsCount: stoppedAds.length,
                verifiedAt: verifiedAtIso,
              },
              isRead: false,
            },
          });
        }
      } catch (err) {
        console.warn('[CompetitorAdService] notification create failed:', err.message);
      }
    }

    const summary = await this.getAdSummary(companyId, competitorId, 'facebook');
    return {
      success: true,
      statusCode: 200,
      source: 'Meta Ad Library API',
      verifiedAt: verifiedAtIso,
      scannedAt: verifiedAtIso,
      platform: 'facebook',
      totalFetched: liveAds.length,
      activeCount,
      inactiveCount,
      newAdsCount: newAds.length,
      stoppedAdsCount: stoppedAds.length,
      newAds: newAds.slice(0, 15),
      stoppedAds: stoppedAds.slice(0, 15),
      adLibraryWebUrl,
      message: `تم فحص مكتبة إعلانات Meta للمنافس ${competitor.name}: ${activeCount} إعلان نشط، ${inactiveCount} متوقف، ${newAds.length} جديد، ${stoppedAds.length} توقف.`,
      summary,
    };
  }
}

module.exports = new CompetitorAdService();
