const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { FacebookAdLibraryService } = require('./facebookAdLibraryService');
const { getCompanyAdsAccessToken } = require('../controller/facebookAds/_shared/tokens');
const redisCacheService = require('./redisCacheService');
const {
  CACHE_TTL,
  resolveCompanySecretKey,
  consumePlatformQuota,
} = require('./competitorIntelConnectors');

const getPrisma = () => getSharedPrismaClient();

const EU_UK_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'UK',
]);

const CLIPPER_DOWNLOAD_URL = 'https://maxp.online/downloads/maxp-competitor-clipper.zip';
const COMPETITOR_SETTINGS_PATH = '/competitors/settings';

function normalizeDomainInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const u = new URL(withProto);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].toLowerCase().trim();
  }
}

function normalizeBrandVariants(name, domain = '') {
  const variants = [];
  const push = (v) => {
    const clean = String(v || '').trim();
    if (clean && !variants.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      variants.push(clean);
    }
  };
  const rawName = String(name || '').trim();
  if (rawName) {
    push(rawName);
    const arFolded = rawName
      .replace(/[\u064b-\u065f\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
    push(arFolded);
    // Split bilingual names like "سوان (Swan)" into separate search variants
    const parenMatch = rawName.match(/^([^()]+)\(([^()]+)\)$/);
    if (parenMatch) {
      push(parenMatch[1]);
      push(parenMatch[2]);
    }
  }
  const cleanDomain = normalizeDomainInput(domain);
  if (cleanDomain) {
    push(cleanDomain);
    const stem = cleanDomain.split('.')[0].replace(/[-_]+/g, ' ').trim();
    if (stem && stem.length >= 2) push(stem);
  }
  return variants.slice(0, 6);
}

function buildTikTokAdLibraryWebUrl({ searchTerms, region = 'EG' }) {
  const params = new URLSearchParams({ region: String(region || 'EG').toUpperCase() });
  if (searchTerms) params.set('adv_name', String(searchTerms).trim());
  return `https://library.tiktok.com/ads?${params.toString()}`;
}

function buildTikTokCreativeCenterUrl({ searchTerms, region = 'EG' }) {
  const params = new URLSearchParams({ region: String(region || 'EG').toUpperCase() });
  if (searchTerms) params.set('keyword', String(searchTerms).trim());
  return `https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?${params.toString()}`;
}

function buildGoogleAdsTransparencyUrl({ searchTerms, domain, advertiserId, region = 'EG' }) {
  const reg = String(region || 'EG').toUpperCase();
  if (advertiserId) {
    return `https://adstransparency.google.com/advertiser/${encodeURIComponent(String(advertiserId).trim())}?region=${encodeURIComponent(reg)}`;
  }
  const params = new URLSearchParams({ region: reg });
  const cleanDom = normalizeDomainInput(domain);
  if (cleanDom) params.set('domain', cleanDom);
  else if (searchTerms) params.set('text', String(searchTerms).trim());
  return `https://adstransparency.google.com/?${params.toString()}`;
}

function normalizeTikTokAdItem(raw, provider, fallbackWebUrl) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.ad_id || raw.creative_id || raw.material_id || '').trim();
  if (!id) return null;
  const videoUrl = raw.video?.url || raw.video_url || (Array.isArray(raw.videos) ? raw.videos[0]?.url : null) || null;
  const creativeUrl = raw.cover_image || raw.image || raw.thumbnail || raw.video?.cover || (Array.isArray(raw.images) ? raw.images[0] : null) || null;
  const advertiserName = raw.advertiser || raw.advertiser_name || raw.brand_name || null;
  const headline = raw.title || raw.ad_title || advertiserName || null;
  const copy = raw.description || raw.caption || raw.text || raw.ad_text || '';
  const startRaw = raw.first_shown_date || raw.first_shown || raw.start_date || raw.created_at || null;
  const endRaw = raw.last_shown_date || raw.last_shown || raw.end_date || null;
  const isActive = raw.is_active !== false && raw.status !== 'inactive';
  return {
    id,
    platform: 'tiktok',
    advertiser_id: raw.advertiser_id || null,
    advertiser_name: advertiserName,
    headline: headline ? String(headline).slice(0, 300) : null,
    copy: String(copy || '').slice(0, 2000),
    format: String(raw.format || (videoUrl ? 'video' : 'image')).toLowerCase(),
    creative_url: creativeUrl,
    video_url: videoUrl,
    destination_url: raw.landing_page || raw.target_url || raw.url || fallbackWebUrl,
    ad_snapshot_url: raw.url || raw.ad_url || fallbackWebUrl,
    first_shown: startRaw,
    last_shown: endRaw,
    impressions: raw.impressions || raw.reach || null,
    is_active: isActive,
    _provider: provider,
  };
}

function normalizeGoogleAdItem(raw, provider, region) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.creative_id || raw.ad_id || '').trim();
  if (!id) return null;
  const advId = raw.advertiser?.id || raw.advertiser_id || null;
  const advName = raw.advertiser?.name || raw.advertiser_name || null;
  const fmt = String(raw.format || raw.ad_format || 'TEXT').toUpperCase();
  const detailsUrl = raw.details_link || raw.link
    || (advId
      ? `https://adstransparency.google.com/advertiser/${encodeURIComponent(advId)}/creative/${encodeURIComponent(id)}?region=${encodeURIComponent(region || 'EG')}`
      : null);
  const headline = raw.headline || raw.title || (advName ? `${advName} (${fmt})` : null);
  const copy = raw.description || raw.text || raw.snippet || '';
  return {
    id,
    platform: 'google',
    google_surface: String(raw.platform || raw.surface || 'SEARCH').toUpperCase(),
    format: fmt.toLowerCase(),
    advertiser_id: advId,
    advertiser_name: advName,
    headline: headline ? String(headline).slice(0, 300) : null,
    copy: String(copy || '').slice(0, 2000),
    creative_url: raw.image_link || raw.thumbnail || raw.preview_url || null,
    destination_url: raw.target_domain ? `https://${raw.target_domain}` : (detailsUrl || null),
    ad_snapshot_url: detailsUrl,
    first_shown: raw.first_shown_datetime || raw.first_shown || null,
    last_shown: raw.last_shown_datetime || raw.last_shown || null,
    total_days_shown: raw.total_days_shown != null ? Number(raw.total_days_shown) : null,
    is_active: raw.is_active !== false,
    _provider: provider,
  };
}

async function fetchTikTokAdsViaManagedProvider(companyId, { searchTerms, advertiserId, country = 'EG', format = null, limit = 25, webUrl }) {
  const reg = String(country || 'EG').toUpperCase();
  const targetKey = advertiserId ? `adv:${advertiserId}` : `q:${String(searchTerms || '').toLowerCase().trim()}`;
  const cacheKey = `competitor:tiktok_adlib:${reg}:${targetKey}:${String(format || 'all').toLowerCase()}`;

  const cached = await redisCacheService.get(cacheKey).catch(() => null);
  if (cached && Array.isArray(cached.ads)) {
    return { success: true, ads: cached.ads, source: cached.source, cached: true };
  }

  // 1. SearchApi (BYOK -> Platform)
  const byokSearchApi = await resolveCompanySecretKey(companyId, 'searchApiKey');
  const platformSearchApi = String(process.env.SEARCHAPI_API_KEY || '').trim() || null;
  const searchApiKey = byokSearchApi || platformSearchApi;
  if (searchApiKey) {
    const usingPlatform = Boolean(!byokSearchApi && platformSearchApi);
    if (usingPlatform) {
      const qCheck = await consumePlatformQuota(companyId, 'searchapi_tiktok_ads');
      if (!qCheck.allowed) return { success: false, quotaExceeded: qCheck };
    }
    try {
      const params = {
        engine: 'tiktok_ads_library',
        api_key: searchApiKey,
        country: reg,
      };
      if (advertiserId) params.advertiser_id = advertiserId;
      else if (searchTerms) params.q = searchTerms;
      if (format && ['video', 'image'].includes(String(format).toLowerCase())) {
        params.format = String(format).toLowerCase();
      }
      const resp = await axios.get('https://www.searchapi.io/api/v1/search', { params, timeout: 20000 });
      const rawAds = Array.isArray(resp.data?.ads) ? resp.data.ads : [];
      const ads = rawAds
        .slice(0, limit)
        .map((a) => normalizeTikTokAdItem(a, 'searchapi_tiktok_ads_library', webUrl))
        .filter(Boolean);
      const source = `SearchApi TikTok Ads Library (${usingPlatform ? 'platform_key' : 'company_byok'})`;
      await redisCacheService.set(cacheKey, { ads, source }, CACHE_TTL.AD_LIBRARY).catch(() => {});
      return { success: true, ads, source, cached: false };
    } catch {
      // fall through to Apify
    }
  }

  // 2. Apify TikTok Ads Library Scraper (BYOK -> Platform)
  const byokApify = await resolveCompanySecretKey(companyId, 'apifyToken');
  const platformApify = String(process.env.APIFY_API_TOKEN || '').trim() || null;
  const apifyToken = byokApify || platformApify;
  if (apifyToken && webUrl) {
    const usingPlatform = Boolean(!byokApify && platformApify);
    if (usingPlatform) {
      const qCheck = await consumePlatformQuota(companyId, 'apify_tiktok_ads');
      if (!qCheck.allowed) return { success: false, quotaExceeded: qCheck };
    }
    try {
      const resp = await axios.post(
        `https://api.apify.com/v2/acts/clockworks~tiktok-ads-library-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}&timeout=25`,
        { startUrls: [{ url: webUrl }], maxItems: Math.min(limit, 30) },
        { timeout: 28000 }
      );
      const rows = Array.isArray(resp.data) ? resp.data : [];
      const ads = rows
        .slice(0, limit)
        .map((a) => normalizeTikTokAdItem(a, 'apify_tiktok_ads_library', webUrl))
        .filter(Boolean);
      const source = `Apify TikTok Ads Library (${usingPlatform ? 'platform_key' : 'company_byok'})`;
      await redisCacheService.set(cacheKey, { ads, source }, CACHE_TTL.AD_LIBRARY).catch(() => {});
      return { success: true, ads, source, cached: false };
    } catch {
      // fall through
    }
  }

  return { success: false };
}

async function fetchGoogleAdsViaManagedProvider(companyId, { searchTerms, domain, advertiserId, region = 'EG', platform = null, adFormat = null, limit = 25 }) {
  const reg = String(region || 'EG').toUpperCase();
  const cleanDomain = normalizeDomainInput(domain);
  const targetKey = advertiserId ? `adv:${advertiserId}` : (cleanDomain ? `dom:${cleanDomain}` : `q:${String(searchTerms || '').toLowerCase().trim()}`);
  const cacheKey = `competitor:google_ads:${reg}:${targetKey}:${String(platform || 'all').toLowerCase()}:${String(adFormat || 'all').toLowerCase()}`;

  const cached = await redisCacheService.get(cacheKey).catch(() => null);
  if (cached && Array.isArray(cached.ads)) {
    return {
      success: true,
      ads: cached.ads,
      resolvedAdvertiserId: cached.resolvedAdvertiserId || advertiserId || null,
      advertisers: cached.advertisers || [],
      source: cached.source,
      cached: true,
    };
  }

  const byokSearchApi = await resolveCompanySecretKey(companyId, 'searchApiKey');
  const platformSearchApi = String(process.env.SEARCHAPI_API_KEY || '').trim() || null;
  const searchApiKey = byokSearchApi || platformSearchApi;
  if (!searchApiKey) {
    return { success: false };
  }

  const usingPlatform = Boolean(!byokSearchApi && platformSearchApi);
  if (usingPlatform) {
    const qCheck = await consumePlatformQuota(companyId, 'searchapi_google_ads');
    if (!qCheck.allowed) return { success: false, quotaExceeded: qCheck };
  }

  let resolvedAdvertiserId = String(advertiserId || '').trim() || null;
  let advertisers = [];

  try {
    // If caller supplied brand text (no domain & no advertiserId), resolve advertiser_id via advertiser search first
    if (!resolvedAdvertiserId && !cleanDomain && searchTerms) {
      const advResp = await axios.get('https://www.searchapi.io/api/v1/search', {
        params: {
          engine: 'google_ads_transparency_center_advertiser_search',
          api_key: searchApiKey,
          q: searchTerms,
          region: reg,
        },
        timeout: 15000,
      });
      advertisers = Array.isArray(advResp.data?.advertisers) ? advResp.data.advertisers.slice(0, 5) : [];
      if (advertisers[0]?.id) {
        resolvedAdvertiserId = String(advertisers[0].id);
      }
    }

    if (!resolvedAdvertiserId && !cleanDomain) {
      const source = `SearchApi Google Ads Transparency (${usingPlatform ? 'platform_key' : 'company_byok'})`;
      return { success: true, ads: [], advertisers, resolvedAdvertiserId: null, source, cached: false };
    }

    const params = {
      engine: 'google_ads_transparency_center',
      api_key: searchApiKey,
      region: reg,
    };
    if (resolvedAdvertiserId) params.advertiser_id = resolvedAdvertiserId;
    else params.domain = cleanDomain;
    if (platform) params.platform = String(platform).toLowerCase();
    if (adFormat) params.ad_format = String(adFormat).toLowerCase();

    const resp = await axios.get('https://www.searchapi.io/api/v1/search', { params, timeout: 20000 });
    const rawAds = Array.isArray(resp.data?.ad_creatives)
      ? resp.data.ad_creatives
      : (Array.isArray(resp.data?.ads) ? resp.data.ads : []);
    const ads = rawAds
      .slice(0, limit)
      .map((a) => normalizeGoogleAdItem(a, 'searchapi_google_ads_transparency', reg))
      .filter(Boolean);
    const source = `SearchApi Google Ads Transparency (${usingPlatform ? 'platform_key' : 'company_byok'})`;
    await redisCacheService.set(cacheKey, { ads, advertisers, resolvedAdvertiserId, source }, CACHE_TTL.AD_LIBRARY).catch(() => {});
    return { success: true, ads, advertisers, resolvedAdvertiserId, source, cached: false };
  } catch {
    return { success: false };
  }
}

function normalizeManagedAdItem(raw, provider) {
  const id = String(raw.ad_archive_id || raw.adArchiveID || raw.id || raw.ad_id || '').trim();
  if (!id) return null;
  const snap = raw.snapshot || {};
  const title = raw.title || snap.title || (Array.isArray(raw.ad_creative_link_titles) ? raw.ad_creative_link_titles[0] : null);
  const body = raw.body?.text || snap.body?.text || raw.ad_creative_body
    || (Array.isArray(raw.ad_creative_bodies) ? raw.ad_creative_bodies[0] : '') || '';
  const startRaw = raw.start_date || raw.startDate || raw.ad_delivery_start_time || null;
  // Providers put an end date on running ads too (the last day seen), so their own active flag decides.
  const isActive = raw.is_active ?? raw.isActive;
  const stopRaw = isActive === true
    ? null
    : raw.end_date || raw.endDate || raw.ad_delivery_stop_time || (isActive === false ? new Date().toISOString() : null);
  const startIso = typeof startRaw === 'number' ? new Date(startRaw * 1000).toISOString() : startRaw;
  const stopIso = typeof stopRaw === 'number' ? new Date(stopRaw * 1000).toISOString() : stopRaw;
  return {
    id,
    ad_delivery_start_time: startIso || null,
    ad_delivery_stop_time: stopIso || null,
    ad_creative_link_titles: title ? [String(title)] : [],
    ad_creative_bodies: body ? [String(body)] : [],
    ad_snapshot_url: raw.ad_snapshot_url || raw.url || `https://www.facebook.com/ads/library/?id=${encodeURIComponent(id)}`,
    page_id: raw.page_id || raw.pageID || snap.page_id || null,
    page_name: raw.page_name || raw.pageName || snap.page_name || null,
    publisher_platforms: Array.isArray(raw.publisher_platform || raw.publisher_platforms)
      ? (raw.publisher_platform || raw.publisher_platforms)
      : ['facebook'],
    _provider: provider,
  };
}

/**
 * Fallback for non-EU commercial ads (e.g. Egypt) where Meta's official /ads_archive API returns [].
 * Supports BYOK or Platform SearchApi / Apify with 24h Redis cache and per-company platform daily quota.
 */
async function fetchCommercialAdsViaManagedProvider(companyId, { searchTerms, pageIds, countries, limit = 25, adActiveStatus = 'ALL', adLibraryWebUrl }) {
  const country = (Array.isArray(countries) && countries[0] ? countries[0] : 'EG').toUpperCase();
  const targetKey = (Array.isArray(pageIds) && pageIds[0]) ? `page:${pageIds[0]}` : `q:${String(searchTerms || '').toLowerCase().trim()}`;
  const cacheKey = `competitor:adlib:${country}:${targetKey}`;

  // Only the first page and country are asked for, so with more of them the answer is never the whole list.
  const singleTarget = (countries || []).length <= 1 && (pageIds || []).length <= 1;

  const cached = await redisCacheService.get(cacheKey).catch(() => null);
  if (cached && Array.isArray(cached.ads)) {
    return { success: true, ads: cached.ads, source: cached.source, completeAt: singleTarget ? cached.completeAt : null, cached: true };
  }

  // 1. SearchApi (BYOK -> Platform)
  const byokSearchApi = await resolveCompanySecretKey(companyId, 'searchApiKey');
  const platformSearchApi = String(process.env.SEARCHAPI_API_KEY || '').trim() || null;
  const searchApiKey = byokSearchApi || platformSearchApi;
  if (searchApiKey) {
    const usingPlatform = Boolean(!byokSearchApi && platformSearchApi);
    if (usingPlatform) {
      const qCheck = await consumePlatformQuota(companyId, 'searchapi_ad_library');
      if (!qCheck.allowed) return { success: false, quotaExceeded: qCheck };
    }
    try {
      const params = {
        engine: 'meta_ad_library',
        api_key: searchApiKey,
        country,
        active_status: String(adActiveStatus || 'all').toLowerCase(),
      };
      if (Array.isArray(pageIds) && pageIds[0]) params.page_id = pageIds[0];
      else if (searchTerms) params.q = searchTerms;

      const resp = await axios.get('https://www.searchapi.io/api/v1/search', { params, timeout: 20000 });
      const rawAds = Array.isArray(resp.data?.ads) ? resp.data.ads : [];
      const ads = rawAds.slice(0, limit).map((a) => normalizeManagedAdItem(a, 'searchapi_meta_ad_library')).filter(Boolean);
      const source = `SearchApi Meta Ad Library (${usingPlatform ? 'platform_key' : 'company_byok'})`;
      const isComplete = singleTarget && Array.isArray(resp.data?.ads) && ads.length === rawAds.length && !resp.data.pagination?.next_page_token;
      const completeAt = isComplete ? new Date().toISOString() : null;
      await redisCacheService.set(cacheKey, { ads, source, completeAt }, CACHE_TTL.AD_LIBRARY).catch(() => {});
      return { success: true, ads, source, completeAt, cached: false };
    } catch {
      // fall through to Apify
    }
  }

  // 2. Apify Facebook Ads Library Scraper (BYOK -> Platform)
  const byokApify = await resolveCompanySecretKey(companyId, 'apifyToken');
  const platformApify = String(process.env.APIFY_API_TOKEN || '').trim() || null;
  const apifyToken = byokApify || platformApify;
  if (apifyToken && adLibraryWebUrl) {
    const usingPlatform = Boolean(!byokApify && platformApify);
    if (usingPlatform) {
      const qCheck = await consumePlatformQuota(companyId, 'apify_ad_library');
      if (!qCheck.allowed) return { success: false, quotaExceeded: qCheck };
    }
    try {
      const resp = await axios.post(
        `https://api.apify.com/v2/acts/apify~facebook-ads-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}&timeout=25`,
        { startUrls: [{ url: adLibraryWebUrl }], resultsLimit: Math.min(limit, 30) },
        { timeout: 28000 }
      );
      const rows = Array.isArray(resp.data) ? resp.data : [];
      const ads = rows.slice(0, limit).map((a) => normalizeManagedAdItem(a, 'apify_meta_ad_library')).filter(Boolean);
      const source = `Apify Meta Ad Library (${usingPlatform ? 'platform_key' : 'company_byok'})`;
      // A scraper run can be cut short without saying so: its list never proves that an ad is gone.
      await redisCacheService.set(cacheKey, { ads, source }, CACHE_TTL.AD_LIBRARY).catch(() => {});
      return { success: true, ads, source, cached: false };
    } catch {
      // fall through
    }
  }

  return { success: false };
}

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

    // A sync compares the whole list with the saved one, so the caller's status filter and limit do not apply.
    const safeLimit = 50;
    const syncTarget = JSON.stringify([countries, pageIds, searchTerms.toLowerCase()]);
    const hasNonEuCountry = countries.some((c) => !EU_UK_COUNTRIES.has(c));
    let liveAds = [];
    let completeListAt = null; // when the provider answered with the whole list; null for a partial one
    let resolvedSource = 'Meta Ad Library API';
    let usedManagedFallback = false;

    const accessToken = await getCompanyAdsAccessToken(companyId);
    let metaFailure = null;

    if (accessToken) {
      const adLibraryService = new FacebookAdLibraryService(accessToken);
      const searchResult = await adLibraryService.search({
        searchTerms: searchTerms || undefined,
        pageIds: pageIds.length > 0 ? pageIds : undefined,
        countries,
        adActiveStatus: 'ALL',
        limit: safeLimit,
      });

      if (searchResult.success) {
        liveAds = Array.isArray(searchResult.data) ? searchResult.data : [];
        if (!hasNonEuCountry && !searchResult.paging?.next) completeListAt = new Date().toISOString();
      } else {
        metaFailure = searchResult;
      }
    }

    // Outside EU/UK (e.g. Egypt), Meta's official /ads_archive API filters out commercial product ads ([]).
    // Automatically try SearchApi / Apify (BYOK or Platform with 24h Redis cache & daily quota) when needed.
    if (liveAds.length === 0 && (!accessToken || metaFailure || hasNonEuCountry)) {
      const managed = await fetchCommercialAdsViaManagedProvider(companyId, {
        searchTerms,
        pageIds,
        countries,
        limit: safeLimit,
        adActiveStatus: 'ALL',
        adLibraryWebUrl,
      });
      if (managed.success) {
        liveAds = managed.ads;
        completeListAt = managed.completeAt || null;
        resolvedSource = managed.source;
        usedManagedFallback = true;
      } else if (managed.quotaExceeded && !accessToken) {
        return {
          success: false,
          statusCode: 429,
          status: 'PLATFORM_QUOTA_EXCEEDED',
          error: `تم استهلاك الحصة اليومية لمنصة MaxP (${managed.quotaExceeded.used}/${managed.quotaExceeded.limit}). أضف مفتاح SearchApi أو Apify الخاص بك (BYOK) أو استخدم إضافة كروم MaxP مجاناً.`,
          adLibraryWebUrl,
        };
      }
    }

    if (!usedManagedFallback && !accessToken) {
      return {
        success: false,
        statusCode: 401,
        status: 'META_ADS_TOKEN_REQUIRED',
        error: hasNonEuCountry
          ? 'ملاحظة: واجهة Meta الرسمية (/ads_archive) تحجب الإعلانات التجارية خارج أوروبا (بما فيها مصر). لالتقاط إعلانات مصر مجاناً استخدم إضافة كروم MaxP مع الرابط المباشر أدناه، أو فعّل SearchApi/Apify في إعدادات رادار المنافسين (منصة أو BYOK).'
          : 'حساب إعلانات فيسبوك غير مربوط حالياً. اربط حساب إعلانات فيسبوك أولاً لتفعيل فحص مكتبة إعلانات Meta.',
        adLibraryWebUrl,
      };
    }

    if (!usedManagedFallback && metaFailure) {
      const errMsg = String(metaFailure.error || 'فشل الاستعلام من مكتبة إعلانات Meta');
      const isPermErr = /permission for this action|ad library|not authorized|oauth|access denied/i.test(errMsg);
      return {
        success: false,
        statusCode: 400,
        status: isPermErr ? 'META_AD_LIBRARY_PERMISSION_REQUIRED' : 'META_AD_LIBRARY_ERROR',
        error: isPermErr
          ? 'تطبيق فيسبوك المربوط لا يملك صلاحية Meta Ad Library API (كما أنها لا تُرجع الإعلانات التجارية في مصر). استخدم إضافة كروم MaxP مجاناً على الرابط المباشر أدناه أو فعّل SearchApi/Apify.'
          : errMsg,
        metaError: errMsg,
        errorCode: metaFailure.errorCode || null,
        adLibraryWebUrl,
      };
    }

    const verifiedAt = new Date();
    const verifiedAtIso = verifiedAt.toISOString();
    const existingByAdId = new Map();
    for (const saved of competitor.ads || []) {
      if (saved.adId) existingByAdId.set(String(saved.adId), saved);
    }

    const seenIds = new Set();
    const newAds = [];
    const stoppedAds = [];
    let activeCount = 0;
    let inactiveCount = 0;

    for (const live of liveAds) {
      const externalId = live.id ? String(live.id) : null;
      if (!externalId || seenIds.has(externalId)) continue;
      seenIds.add(externalId);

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
        source: live._provider || 'meta_ad_library_api',
        lastVerifiedAt: verifiedAtIso,
        isActive,
        startedAt: live.ad_delivery_start_time || null,
        stoppedAt: live.ad_delivery_stop_time || null,
        snapshotUrl: live.ad_snapshot_url || null,
        pageId: live.page_id || null,
        pageName: live.page_name || null,
        publisherPlatforms: Array.isArray(live.publisher_platforms) ? live.publisher_platforms : [],
        syncTarget,
        missingSince: null,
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
        // An ad that ended before we first saw it is history, not news.
        if (isActive) {
          newAds.push({
            adId: externalId,
            headline: headline || copy.slice(0, 80),
            status: nextStatus,
            startedAt: live.ad_delivery_start_time || null,
            snapshotUrl: live.ad_snapshot_url || null,
          });
        }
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

    // Outside the EU/UK Meta removes a commercial ad from the library when it stops, so an ad that an
    // earlier sync of the same search found, and two complete lists in a row no longer have, is a stopped ad.
    if (completeListAt) {
      for (const [adId, saved] of existingByAdId) {
        const savedMeta = saved.metadata && typeof saved.metadata === 'object' ? saved.metadata : {};
        if (seenIds.has(adId) || saved.status !== 'active' || savedMeta.syncTarget !== syncTarget) continue;
        const { missingSince } = savedMeta;
        if (!missingSince) {
          await prisma.competitorAd.update({
            where: { id: saved.id },
            data: { metadata: { ...savedMeta, missingSince: completeListAt } },
          });
          continue;
        }
        if (missingSince >= completeListAt) continue; // the same cached answer again
        await prisma.competitorAd.update({
          where: { id: saved.id },
          data: {
            status: 'inactive',
            metadata: { ...savedMeta, lastVerifiedAt: verifiedAtIso, isActive: false, stoppedAt: missingSince },
          },
        });
        inactiveCount += 1;
        stoppedAds.push({
          adId,
          headline: saved.headline || String(saved.copy || '').slice(0, 80),
          stoppedAt: missingSince,
        });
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
    const nonEuNote = !usedManagedFallback && hasNonEuCountry && liveAds.length === 0
      ? ' (ملاحظة: واجهة Meta الرسمية تحجب الإعلانات التجارية خارج أوروبا — لالتقاط إعلانات مصر استخدم إضافة كروم MaxP على الرابط المباشر أو فعّل SearchApi/Apify).'
      : '';
    return {
      success: true,
      statusCode: 200,
      source: resolvedSource,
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
      message: `تم فحص مكتبة إعلانات Meta للمنافس ${competitor.name}: ${activeCount} إعلان نشط، ${inactiveCount} متوقف، ${newAds.length} جديد، ${stoppedAds.length} توقف.${nonEuNote}`,
      summary,
    };
  }

  /**
   * Live Meta Ad Library search with automatic SearchApi / Apify fallback for non-EU countries (e.g. EG).
   */
  async searchLiveAdLibrary(companyId, query = {}) {
    const searchTerms = String(query.searchTerms || query.search_terms || '').trim();
    const rawPageIds = query.pageIds || query.search_page_ids;
    const pageIds = Array.isArray(rawPageIds)
      ? rawPageIds.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 10)
      : String(rawPageIds || '').split(',').map((v) => v.trim()).filter(Boolean).slice(0, 10);
    if (!searchTerms && pageIds.length === 0) {
      return { success: false, statusCode: 400, error: 'searchTerms or up to 10 pageIds are required', data: [] };
    }

    const rawCountries = query.countries || query.ad_reached_countries || 'EG';
    const countries = (Array.isArray(rawCountries) ? rawCountries : String(rawCountries).split(','))
      .map((c) => String(c || '').trim().toUpperCase())
      .filter(Boolean);
    const activeStatus = String(query.adActiveStatus || query.ad_active_status || 'ACTIVE').trim().toUpperCase();
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit) || 25), 1), 100);
    const adLibraryWebUrl = buildMetaAdLibraryWebUrl({ searchTerms, pageIds, countries, activeStatus });
    const hasNonEuCountry = countries.some((c) => !EU_UK_COUNTRIES.has(c));

    const accessToken = companyId ? await getCompanyAdsAccessToken(companyId) : null;
    let liveAds = [];
    let metaFailure = null;
    let paging = null;
    let resolvedSource = 'meta_ad_library_live';

    if (accessToken) {
      const adLibraryService = new FacebookAdLibraryService(accessToken);
      const searchResult = await adLibraryService.search({
        ...query,
        searchTerms: searchTerms || undefined,
        pageIds: pageIds.length > 0 ? pageIds : undefined,
        countries,
        adActiveStatus: activeStatus,
        limit,
      });
      if (searchResult.success) {
        liveAds = Array.isArray(searchResult.data) ? searchResult.data : [];
        paging = searchResult.paging || null;
      } else {
        metaFailure = searchResult;
      }
    }

    if (companyId && liveAds.length === 0 && (!accessToken || metaFailure || hasNonEuCountry)) {
      const managed = await fetchCommercialAdsViaManagedProvider(companyId, {
        searchTerms,
        pageIds,
        countries,
        limit,
        adActiveStatus: activeStatus,
        adLibraryWebUrl,
      });
      if (managed.success) {
        return {
          success: true,
          statusCode: 200,
          source: managed.source,
          cached: Boolean(managed.cached),
          data: managed.ads,
          paging: null,
          adLibraryWebUrl,
        };
      }
      if (managed.quotaExceeded && !accessToken) {
        return {
          success: false,
          statusCode: 429,
          status: 'PLATFORM_QUOTA_EXCEEDED',
          error: `تم استهلاك الحصة اليومية لمنصة MaxP (${managed.quotaExceeded.used}/${managed.quotaExceeded.limit}). أضف مفتاح SearchApi أو Apify الخاص بك (BYOK) أو استخدم إضافة كروم MaxP مجاناً.`,
          adLibraryWebUrl,
          data: [],
        };
      }
    }

    if (!accessToken) {
      return {
        success: false,
        statusCode: 401,
        error: 'Facebook Ads Access Token غير موجود',
        adLibraryWebUrl,
        data: [],
      };
    }

    if (metaFailure) {
      return {
        success: false,
        statusCode: 400,
        error: metaFailure.error || 'فشل البحث في مكتبة الإعلانات',
        errorCode: metaFailure.errorCode || null,
        errorSubcode: metaFailure.errorSubcode || null,
        adLibraryWebUrl,
        data: [],
      };
    }

    return {
      success: true,
      statusCode: 200,
      source: resolvedSource,
      data: liveAds,
      paging,
      adLibraryWebUrl,
    };
  }

  /**
   * Shared helper: persist synced ads for TikTok or Google into CompetitorAd + Timeline + Alert notification.
   */
  async _persistSyncedPlatformAds({ companyId, competitor, platform, platformLabelAr, liveAds, providerSource, webUrl }) {
    const prisma = getPrisma();
    const verifiedAt = new Date();
    const verifiedAtIso = verifiedAt.toISOString();

    const existingByAdId = new Map();
    for (const saved of competitor.ads || []) {
      if (saved.adId) existingByAdId.set(String(saved.adId), saved);
    }

    const seenIds = new Set();
    const newAds = [];
    const stoppedAds = [];
    let activeCount = 0;
    let inactiveCount = 0;

    for (const live of liveAds) {
      const externalId = live.id ? String(live.id) : null;
      if (!externalId || seenIds.has(externalId)) continue;
      seenIds.add(externalId);

      const isActive = live.is_active !== false;
      const nextStatus = isActive ? 'active' : 'inactive';
      if (isActive) activeCount += 1;
      else inactiveCount += 1;

      const startedAtDate = live.first_shown ? new Date(live.first_shown) : verifiedAt;
      const validStart = Number.isNaN(startedAtDate.getTime()) ? verifiedAt : startedAtDate;
      const metaPayload = {
        source: live._provider || providerSource,
        lastVerifiedAt: verifiedAtIso,
        isActive,
        format: live.format || null,
        googleSurface: live.google_surface || null,
        advertiserId: live.advertiser_id || null,
        advertiserName: live.advertiser_name || null,
        snapshotUrl: live.ad_snapshot_url || webUrl || null,
        videoUrl: live.video_url || null,
        totalDaysShown: live.total_days_shown ?? null,
        impressions: live.impressions ?? null,
      };

      const existing = existingByAdId.get(externalId);
      if (!existing) {
        await prisma.competitorAd.create({
          data: {
            platform,
            adId: externalId,
            headline: live.headline || null,
            copy: live.copy || '',
            creativeUrl: live.creative_url || null,
            destinationUrl: live.destination_url || live.ad_snapshot_url || null,
            status: nextStatus,
            firstSeen: validStart,
            lastSeen: verifiedAt,
            metadata: metaPayload,
            competitorId: competitor.id,
          },
        });
        if (isActive) {
          newAds.push({
            adId: externalId,
            headline: live.headline || String(live.copy || '').slice(0, 80),
            format: live.format || null,
            status: nextStatus,
            snapshotUrl: live.ad_snapshot_url || webUrl || null,
          });
        }
      } else {
        const prevMeta = existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
        await prisma.competitorAd.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            lastSeen: verifiedAt,
            ...(live.headline && !existing.headline ? { headline: live.headline } : {}),
            ...(live.copy && !existing.copy ? { copy: live.copy } : {}),
            ...(live.creative_url && !existing.creativeUrl ? { creativeUrl: live.creative_url } : {}),
            metadata: { ...prevMeta, ...metaPayload },
          },
        });
        if (existing.status === 'active' && nextStatus === 'inactive') {
          stoppedAds.push({
            adId: externalId,
            headline: existing.headline || live.headline || String(live.copy || '').slice(0, 80),
            stoppedAt: live.last_shown || verifiedAtIso,
          });
        }
      }
    }

    const prevCompMeta = competitor.metadata && typeof competitor.metadata === 'object' ? competitor.metadata : {};
    const metaKeyPrefix = platform === 'tiktok' ? 'tiktokAds' : 'googleAds';
    await prisma.competitor.update({
      where: { id: competitor.id },
      data: {
        metadata: {
          ...prevCompMeta,
          [`${metaKeyPrefix}LastVerifiedAt`]: verifiedAtIso,
          [`${metaKeyPrefix}ActiveCount`]: activeCount,
          [`${metaKeyPrefix}InactiveCount`]: inactiveCount,
        },
      },
    });

    if (newAds.length > 0 || stoppedAds.length > 0) {
      const parts = [];
      if (newAds.length > 0) parts.push(`${newAds.length} إعلان جديد`);
      if (stoppedAds.length > 0) parts.push(`${stoppedAds.length} إعلان توقّف`);
      const alertTitle = `تحديث إعلانات ${platformLabelAr} (${competitor.name}): ${parts.join(' و')}`;
      const alertMessage = `تم فحص إعلانات ${platformLabelAr} للمنافس ${competitor.name}: ${activeCount} نشط، ${inactiveCount} متوقف (${parts.join('، ')}).`;

      try {
        const changelogService = require('./competitorChangelogService');
        await changelogService.recordChange(companyId, competitor.id, {
          type: 'AD_CHANGE',
          title: alertTitle,
          description: alertMessage,
          diff: {
            platform,
            verifiedAt: verifiedAtIso,
            newAdsCount: newAds.length,
            stoppedAdsCount: stoppedAds.length,
            newAds: newAds.slice(0, 10),
            stoppedAds: stoppedAds.slice(0, 10),
          },
          severity: 'medium',
        });
      } catch (err) {
        console.warn(`[CompetitorAdService] ${platform} changelog record failed:`, err.message);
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
                platform,
                competitorId: competitor.id,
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
        console.warn(`[CompetitorAdService] ${platform} notification create failed:`, err.message);
      }
    }

    return { verifiedAt: verifiedAtIso, activeCount, inactiveCount, newAds, stoppedAds };
  }

  /**
   * Search TikTok Ad Library / Creative Center for Egypt (or any country) using BYOK/Platform SearchApi or Apify,
   * with honest direct web URLs + saved Swipe File fallback when no provider key is configured.
   */
  async searchLiveTikTokAdLibrary(companyId, query = {}) {
    const searchTerms = String(query.searchTerms || query.search_terms || query.q || '').trim();
    const advertiserId = String(query.advertiserId || query.advertiser_id || '').trim() || null;
    const country = String(query.country || query.region || 'EG').trim().toUpperCase() || 'EG';
    const format = query.format ? String(query.format).trim().toLowerCase() : null;
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit) || 25), 1), 50);

    if (!searchTerms && !advertiserId) {
      return { success: false, statusCode: 400, error: 'searchTerms or advertiserId is required', data: [] };
    }

    const tiktokAdLibraryWebUrl = buildTikTokAdLibraryWebUrl({ searchTerms, region: country });
    const tiktokCreativeCenterUrl = buildTikTokCreativeCenterUrl({ searchTerms, region: country });
    const verifiedAt = new Date().toISOString();

    if (companyId) {
      const managed = await fetchTikTokAdsViaManagedProvider(companyId, {
        searchTerms,
        advertiserId,
        country,
        format,
        limit,
        webUrl: tiktokAdLibraryWebUrl,
      });
      if (managed.success) {
        return {
          success: true,
          statusCode: 200,
          status: 'SYNCED',
          platform: 'tiktok',
          country,
          source: managed.source,
          cached: Boolean(managed.cached),
          count: managed.ads.length,
          data: managed.ads,
          tiktokAdLibraryWebUrl,
          tiktokCreativeCenterUrl,
          verifiedAt,
        };
      }
      if (managed.quotaExceeded) {
        return {
          success: false,
          statusCode: 429,
          status: 'PLATFORM_QUOTA_EXCEEDED',
          platform: 'tiktok',
          country,
          error: `تم استهلاك الحصة اليومية لمنصة MaxP (${managed.quotaExceeded.used}/${managed.quotaExceeded.limit}). أضف مفتاح SearchApi أو Apify الخاص بك (BYOK) في ${COMPETITOR_SETTINGS_PATH} أو استخدم إضافة كروم MaxP مجاناً.`,
          tiktokAdLibraryWebUrl,
          tiktokCreativeCenterUrl,
          clipperDownloadUrl: CLIPPER_DOWNLOAD_URL,
          data: [],
        };
      }
    }

    let savedAds = [];
    if (companyId && searchTerms && getPrisma()?.competitorAd?.findMany) {
      try {
        savedAds = await getPrisma().competitorAd.findMany({
          where: {
            platform: 'tiktok',
            competitor: {
              companyId,
              name: { contains: searchTerms, mode: 'insensitive' },
            },
          },
          orderBy: { lastSeen: 'desc' },
          take: Math.min(limit, 15),
          select: { id: true, adId: true, headline: true, copy: true, creativeUrl: true, destinationUrl: true, status: true, firstSeen: true, lastSeen: true },
        });
      } catch {
        savedAds = [];
      }
    }

    return {
      success: true,
      statusCode: 200,
      status: 'TIKTOK_AD_LIBRARY_PROVIDER_REQUIRED',
      platform: 'tiktok',
      country,
      source: 'tiktok_ad_library_web_fallback',
      data: [],
      count: 0,
      savedAds,
      savedAdsCount: savedAds.length,
      tiktokAdLibraryWebUrl,
      tiktokCreativeCenterUrl,
      clipperDownloadUrl: CLIPPER_DOWNLOAD_URL,
      settingsUrl: COMPETITOR_SETTINGS_PATH,
      verifiedAt,
      message: `تغطية TikTok Ad Library و Creative Center لـ "${searchTerms || advertiserId}" (${country}) جاهزة. لجلب الإعلانات تلقائياً أضف مفتاح SearchApi أو Apify الخاص بك في إعدادات رادار المنافسين (${COMPETITOR_SETTINGS_PATH})، أو افتح الروابط المباشرة والتقط الإعلانات مجاناً بضغطة زر عبر إضافة كروم MaxP لحفظها في Swipe File.`,
    };
  }

  /**
   * Sync TikTok Ad Library ads for a tracked competitor into CompetitorAd + Timeline + Alert notification.
   */
  async syncCompetitorTikTokAds(companyId, competitorId, options = {}) {
    const prisma = getPrisma();
    const competitor = await prisma.competitor.findFirst({
      where: { id: competitorId, companyId },
      include: {
        ads: { where: { platform: 'tiktok' }, orderBy: { lastSeen: 'desc' }, take: 200 },
      },
    });
    if (!competitor) {
      return { success: false, statusCode: 404, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
    }

    const searchTerms = String(options.searchTerms || '').trim() || competitor.name;
    const country = String(options.country || options.region || 'EG').trim().toUpperCase() || 'EG';
    const result = await this.searchLiveTikTokAdLibrary(companyId, {
      searchTerms,
      advertiserId: options.advertiserId || null,
      country,
      format: options.format || null,
      limit: options.limit || 30,
    });

    if (!result.success || result.status === 'TIKTOK_AD_LIBRARY_PROVIDER_REQUIRED') {
      const saved = (competitor.ads || []).slice(0, 15).map((a) => ({
        id: a.id,
        adId: a.adId,
        headline: a.headline,
        copy: a.copy,
        status: a.status,
        lastSeen: a.lastSeen,
      }));
      return {
        ...result,
        synced: false,
        competitorId: competitor.id,
        competitorName: competitor.name,
        savedAds: saved,
        savedAdsCount: saved.length,
      };
    }

    const persisted = await this._persistSyncedPlatformAds({
      companyId,
      competitor,
      platform: 'tiktok',
      platformLabelAr: 'تيك توك',
      liveAds: result.data || [],
      providerSource: result.source,
      webUrl: result.tiktokAdLibraryWebUrl,
    });

    return {
      success: true,
      statusCode: 200,
      status: 'SYNCED',
      synced: true,
      platform: 'tiktok',
      country,
      source: result.source,
      verifiedAt: persisted.verifiedAt,
      totalFetched: (result.data || []).length,
      activeCount: persisted.activeCount,
      inactiveCount: persisted.inactiveCount,
      newAdsCount: persisted.newAds.length,
      stoppedAdsCount: persisted.stoppedAds.length,
      newAds: persisted.newAds.slice(0, 15),
      stoppedAds: persisted.stoppedAds.slice(0, 15),
      tiktokAdLibraryWebUrl: result.tiktokAdLibraryWebUrl,
      tiktokCreativeCenterUrl: result.tiktokCreativeCenterUrl,
      message: `تمت مزامنة إعلانات تيك توك للمنافس ${competitor.name}: ${persisted.activeCount} نشط، ${persisted.inactiveCount} متوقف، ${persisted.newAds.length} جديد، ${persisted.stoppedAds.length} توقف.`,
    };
  }

  /**
   * Search Google Ads Transparency Center (Search, Shopping, YouTube, Display) for Egypt (or any region).
   */
  async searchLiveGoogleAdsTransparency(companyId, query = {}) {
    const searchTerms = String(query.searchTerms || query.search_terms || query.q || '').trim();
    const domain = normalizeDomainInput(query.domain || query.url || '');
    const advertiserId = String(query.advertiserId || query.advertiser_id || '').trim() || null;
    const region = String(query.region || query.country || 'EG').trim().toUpperCase() || 'EG';
    const platform = query.platform ? String(query.platform).trim().toLowerCase() : null;
    const adFormat = query.adFormat || query.ad_format ? String(query.adFormat || query.ad_format).trim().toLowerCase() : null;
    const limit = Math.min(Math.max(Math.trunc(Number(query.limit) || 25), 1), 50);

    if (!searchTerms && !domain && !advertiserId) {
      return { success: false, statusCode: 400, error: 'searchTerms, domain, or advertiserId is required', data: [] };
    }

    const brandVariants = normalizeBrandVariants(searchTerms, domain);
    const googleAdsTransparencyUrl = buildGoogleAdsTransparencyUrl({ searchTerms, domain, advertiserId, region });
    const verifiedAt = new Date().toISOString();

    if (companyId) {
      const managed = await fetchGoogleAdsViaManagedProvider(companyId, {
        searchTerms: searchTerms || brandVariants[0] || '',
        domain,
        advertiserId,
        region,
        platform,
        adFormat,
        limit,
      });
      if (managed.success) {
        const resolvedUrl = buildGoogleAdsTransparencyUrl({
          searchTerms,
          domain,
          advertiserId: managed.resolvedAdvertiserId || advertiserId,
          region,
        });
        return {
          success: true,
          statusCode: 200,
          status: 'SYNCED',
          platform: 'google',
          region,
          source: managed.source,
          cached: Boolean(managed.cached),
          count: managed.ads.length,
          data: managed.ads,
          advertisers: managed.advertisers || [],
          resolvedAdvertiserId: managed.resolvedAdvertiserId || advertiserId || null,
          brandVariants,
          googleAdsTransparencyUrl: resolvedUrl,
          verifiedAt,
        };
      }
      if (managed.quotaExceeded) {
        return {
          success: false,
          statusCode: 429,
          status: 'PLATFORM_QUOTA_EXCEEDED',
          platform: 'google',
          region,
          error: `تم استهلاك الحصة اليومية لمنصة MaxP (${managed.quotaExceeded.used}/${managed.quotaExceeded.limit}). أضف مفتاح SearchApi الخاص بك (BYOK) في ${COMPETITOR_SETTINGS_PATH} أو استخدم إضافة كروم MaxP مجاناً.`,
          brandVariants,
          googleAdsTransparencyUrl,
          clipperDownloadUrl: CLIPPER_DOWNLOAD_URL,
          data: [],
        };
      }
    }

    let savedAds = [];
    if (companyId && (searchTerms || domain) && getPrisma()?.competitorAd?.findMany) {
      try {
        const needle = searchTerms || domain;
        savedAds = await getPrisma().competitorAd.findMany({
          where: {
            platform: 'google',
            competitor: {
              companyId,
              OR: [
                { name: { contains: needle, mode: 'insensitive' } },
                ...(domain ? [{ url: { contains: domain, mode: 'insensitive' } }] : []),
              ],
            },
          },
          orderBy: { lastSeen: 'desc' },
          take: Math.min(limit, 15),
          select: { id: true, adId: true, headline: true, copy: true, creativeUrl: true, destinationUrl: true, status: true, firstSeen: true, lastSeen: true },
        });
      } catch {
        savedAds = [];
      }
    }

    return {
      success: true,
      statusCode: 200,
      status: 'GOOGLE_ADS_TRANSPARENCY_PROVIDER_REQUIRED',
      platform: 'google',
      region,
      source: 'google_ads_transparency_web_fallback',
      data: [],
      count: 0,
      savedAds,
      savedAdsCount: savedAds.length,
      brandVariants,
      googleAdsTransparencyUrl,
      clipperDownloadUrl: CLIPPER_DOWNLOAD_URL,
      settingsUrl: COMPETITOR_SETTINGS_PATH,
      verifiedAt,
      message: `رادار Google Ads Transparency Center (بحث، Shopping، يوتيوب، Display) جاهز لـ "${domain || searchTerms || advertiserId}" (${region}). لجلب الإعلانات تلقائياً أضف مفتاح SearchApi الخاص بك (BYOK) في إعدادات رادار المنافسين (${COMPETITOR_SETTINGS_PATH})، أو افتح الرابط المباشر والتقط الإعلانات مجاناً بضغطة زر عبر إضافة كروم MaxP.`,
    };
  }

  /**
   * Sync Google Ads Transparency Center creatives for a tracked competitor into CompetitorAd + Timeline + Alert notification.
   */
  async syncCompetitorGoogleAds(companyId, competitorId, options = {}) {
    const prisma = getPrisma();
    const competitor = await prisma.competitor.findFirst({
      where: { id: competitorId, companyId },
      include: {
        ads: { where: { platform: 'google' }, orderBy: { lastSeen: 'desc' }, take: 200 },
      },
    });
    if (!competitor) {
      return { success: false, statusCode: 404, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
    }

    const searchTerms = String(options.searchTerms || '').trim() || competitor.name;
    const domain = normalizeDomainInput(options.domain || competitor.url || '');
    const region = String(options.region || options.country || 'EG').trim().toUpperCase() || 'EG';
    const result = await this.searchLiveGoogleAdsTransparency(companyId, {
      searchTerms,
      domain,
      advertiserId: options.advertiserId || null,
      region,
      platform: options.platform || null,
      adFormat: options.adFormat || null,
      limit: options.limit || 30,
    });

    if (!result.success || result.status === 'GOOGLE_ADS_TRANSPARENCY_PROVIDER_REQUIRED') {
      const saved = (competitor.ads || []).slice(0, 15).map((a) => ({
        id: a.id,
        adId: a.adId,
        headline: a.headline,
        copy: a.copy,
        status: a.status,
        lastSeen: a.lastSeen,
      }));
      return {
        ...result,
        synced: false,
        competitorId: competitor.id,
        competitorName: competitor.name,
        savedAds: saved,
        savedAdsCount: saved.length,
      };
    }

    const persisted = await this._persistSyncedPlatformAds({
      companyId,
      competitor,
      platform: 'google',
      platformLabelAr: 'جوجل ويوتيوب',
      liveAds: result.data || [],
      providerSource: result.source,
      webUrl: result.googleAdsTransparencyUrl,
    });

    return {
      success: true,
      statusCode: 200,
      status: 'SYNCED',
      synced: true,
      platform: 'google',
      region,
      source: result.source,
      verifiedAt: persisted.verifiedAt,
      totalFetched: (result.data || []).length,
      activeCount: persisted.activeCount,
      inactiveCount: persisted.inactiveCount,
      newAdsCount: persisted.newAds.length,
      stoppedAdsCount: persisted.stoppedAds.length,
      newAds: persisted.newAds.slice(0, 15),
      stoppedAds: persisted.stoppedAds.slice(0, 15),
      resolvedAdvertiserId: result.resolvedAdvertiserId || null,
      brandVariants: result.brandVariants || [],
      googleAdsTransparencyUrl: result.googleAdsTransparencyUrl,
      message: `تمت مزامنة إعلانات Google Ads Transparency للمنافس ${competitor.name}: ${persisted.activeCount} نشط، ${persisted.inactiveCount} متوقف، ${persisted.newAds.length} جديد، ${persisted.stoppedAds.length} توقف.`,
    };
  }
}

const competitorAdServiceInstance = new CompetitorAdService();
competitorAdServiceInstance.normalizeBrandVariants = normalizeBrandVariants;
competitorAdServiceInstance.buildTikTokAdLibraryWebUrl = buildTikTokAdLibraryWebUrl;
competitorAdServiceInstance.buildGoogleAdsTransparencyUrl = buildGoogleAdsTransparencyUrl;

module.exports = competitorAdServiceInstance;
