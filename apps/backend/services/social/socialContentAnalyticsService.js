/**
 * Unified Content Results Analytics Service (/publishing).
 *
 * Combines:
 *  1) Local publishing operational telemetry (social_posts, social_post_targets, youtube_videos, tiktok_posts)
 *  2) Live organic content insights across Facebook, Instagram, YouTube, and TikTok
 *  3) Content format & posting-time performance aggregation
 *  4) Social interaction automation telemetry (comment-to-reply / DM runs)
 *
 * All external platform calls are isolated with per-platform timeouts and
 * graceful fallbacks so one disconnected/limited platform never breaks the report.
 */

const axios = require('axios');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { getMetaGraphApiVersion } = require('../../config/metaApi');
const { resolveSystemUserPageToken } = require('../facebookSystemUserTokenService');
const instagramGraphService = require('../instagramGraphService');
const youtubePublishService = require('../youtube/youtubePublishService');
const tiktokDisplayService = require('../tiktok/tiktokDisplayService');
const socialPublishService = require('./socialPublishService');
const { isVideoUrl, normalizeMediaList } = require('./utils');

const GRAPH_TIMEOUT_MS = 12000;
const FB_PAGE_METRICS = [
  'page_media_view',
  'page_impressions_unique',
  'page_post_engagements',
  'page_views_total',
  'page_video_views',
  'page_follows',
];
const FB_POST_METRICS = [
  'post_impressions',
  'post_impressions_unique',
  'post_engaged_users',
  'post_clicks',
];

function clampInt(raw, fallback, min, max) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

function toNum(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'object') {
    const candidate = val.value ?? val.total ?? val.count;
    const parsed = Number(candidate);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function classifyPostFormat(post) {
  const media = normalizeMediaList(post?.mediaUrls);
  if (media.length > 1) return 'CAROUSEL';
  if (media.length === 1) return isVideoUrl(media[0]) ? 'VIDEO' : 'IMAGE';
  if (post?.linkUrl) return 'LINK';
  return 'TEXT';
}

function safeRate(numerator, denominator) {
  if (!denominator || denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(2));
}

async function resolveFacebookToken(page) {
  if (!page) return null;
  const sysToken = await resolveSystemUserPageToken(page).catch(() => null);
  return sysToken || page.pageAccessToken || null;
}

async function fetchFacebookPageMetrics(page, accessToken, days) {
  const api = getMetaGraphApiVersion();
  const base = `https://graph.facebook.com/${api}`;
  const until = Math.floor(Date.now() / 1000);
  const since = until - clampInt(days, 30, 1, 90) * 86400;

  const [headerRes, insightsRes] = await Promise.allSettled([
    axios.get(`${base}/${page.pageId}`, {
      params: { access_token: accessToken, fields: 'id,name,fan_count,followers_count' },
      timeout: GRAPH_TIMEOUT_MS,
    }),
    axios.get(`${base}/${page.pageId}/insights`, {
      params: {
        access_token: accessToken,
        metric: FB_PAGE_METRICS.join(','),
        period: 'day',
        since,
        until,
      },
      timeout: GRAPH_TIMEOUT_MS,
    }),
  ]);

  const header = headerRes.status === 'fulfilled' ? headerRes.value?.data || {} : {};
  const totals = {
    impressions: 0,
    reach: 0,
    postEngagements: 0,
    pageViews: 0,
    videoViews: 0,
    followers: typeof header.followers_count === 'number' ? header.followers_count : (header.fan_count ?? null),
  };

  if (insightsRes.status === 'fulfilled') {
    const rows = Array.isArray(insightsRes.value?.data?.data) ? insightsRes.value.data.data : [];
    for (const metric of rows) {
      const values = Array.isArray(metric.values) ? metric.values : [];
      const sum = values.reduce((acc, entry) => acc + toNum(entry?.value), 0);
      const last = values.length ? toNum(values[values.length - 1]?.value) : null;
      if (metric.name === 'page_media_view') totals.impressions = sum;
      if (metric.name === 'page_impressions_unique') totals.reach = sum;
      if (metric.name === 'page_post_engagements') totals.postEngagements = sum;
      if (metric.name === 'page_views_total') totals.pageViews = sum;
      if (metric.name === 'page_video_views') totals.videoViews = sum;
      if (metric.name === 'page_follows' && last !== null) totals.followers = last;
    }
  }

  return {
    pageId: page.pageId,
    pageName: header.name || page.pageName || page.pageId,
    totals,
  };
}

async function fetchFacebookPostInsightsSingle(postId, accessToken) {
  const api = getMetaGraphApiVersion();
  try {
    const res = await axios.get(`https://graph.facebook.com/${api}/${postId}/insights`, {
      params: { access_token: accessToken, metric: FB_POST_METRICS.join(',') },
      timeout: GRAPH_TIMEOUT_MS,
    });
    const out = { impressions: 0, reach: 0, engagedUsers: 0, clicks: 0 };
    for (const row of res?.data?.data || []) {
      const val = toNum(row?.values?.[0]?.value);
      if (row.name === 'post_impressions') out.impressions = val;
      if (row.name === 'post_impressions_unique') out.reach = val;
      if (row.name === 'post_engaged_users') out.engagedUsers = val;
      if (row.name === 'post_clicks') out.clicks = val;
    }
    return out;
  } catch (_) {
    return null;
  }
}

async function fetchFacebookPostsWithMetrics(companyId, { days = 30, limit = 15, includeInsights = true } = {}) {
  const db = getSharedPrismaClient();
  const pages = await db.facebookPage.findMany({
    where: { companyId, status: 'connected' },
    orderBy: { connectedAt: 'asc' },
    take: 5,
  });

  if (!pages.length) {
    return { connected: false, reason: 'لا توجد صفحات فيسبوك متصلة', pages: [], posts: [] };
  }

  const api = getMetaGraphApiVersion();
  const since = Math.floor((Date.now() - clampInt(days, 30, 1, 90) * 86400000) / 1000);
  const perPageLimit = Math.min(Math.max(limit, 5), 25);
  const pageSummaries = [];
  const allPosts = [];
  const warnings = [];

  for (const page of pages) {
    const token = await resolveFacebookToken(page);
    if (!token) {
      warnings.push(`صفحة ${page.pageName || page.pageId} بدون توكن صالح`);
      continue;
    }

    const pageMetricsPromise = fetchFacebookPageMetrics(page, token, days).catch((err) => {
      warnings.push(`تعذر جلب إحصائيات صفحة ${page.pageName || page.pageId}: ${err?.message || ''}`);
      return null;
    });

    const postsPromise = axios
      .get(`https://graph.facebook.com/${api}/${page.pageId}/posts`, {
        params: {
          access_token: token,
          fields: 'id,message,created_time,permalink_url,full_picture,likes.summary(true),comments.summary(true),shares,reactions.summary(true)',
          limit: perPageLimit,
          since,
        },
        timeout: GRAPH_TIMEOUT_MS,
      })
      .catch((err) => {
        warnings.push(`تعذر جلب منشورات صفحة ${page.pageName || page.pageId}: ${err?.response?.data?.error?.message || err?.message}`);
        return null;
      });

    const [pageSummary, postsRes] = await Promise.all([pageMetricsPromise, postsPromise]);
    if (pageSummary) pageSummaries.push(pageSummary);

    const rawPosts = Array.isArray(postsRes?.data?.data) ? postsRes.data.data : [];
    const insightsResults = includeInsights
      ? await Promise.allSettled(
          rawPosts.slice(0, 12).map((p) => fetchFacebookPostInsightsSingle(p.id, token))
        )
      : [];

    rawPosts.forEach((p, idx) => {
      const likes = toNum(p.likes?.summary?.total_count);
      const reactions = toNum(p.reactions?.summary?.total_count);
      const comments = toNum(p.comments?.summary?.total_count);
      const shares = toNum(p.shares?.count);
      const insight = insightsResults[idx]?.status === 'fulfilled' ? insightsResults[idx].value : null;
      const impressions = insight?.impressions ?? 0;
      const reach = insight?.reach ?? 0;
      const clicks = insight?.clicks ?? 0;
      const engagementTotal = Math.max(likes, reactions) + comments + shares;

      allPosts.push({
        platform: 'FACEBOOK',
        externalId: p.id,
        accountName: page.pageName || page.pageId,
        titleOrBody: p.message || '(منشور بدون نص)',
        mediaType: p.full_picture ? 'MEDIA' : 'TEXT',
        permalink: p.permalink_url || `https://www.facebook.com/${p.id}`,
        publishedAt: p.created_time || null,
        metrics: {
          impressions,
          reach,
          views: impressions,
          likes: Math.max(likes, reactions),
          comments,
          shares,
          saves: 0,
          clicks,
          engagementTotal,
          engagementRatePct: safeRate(engagementTotal, reach || impressions),
        },
      });
    });
  }

  return {
    connected: true,
    pages: pageSummaries,
    posts: allPosts,
    ...(warnings.length ? { warnings } : {}),
  };
}

async function fetchInstagramPostsWithMetrics(companyId, { limit = 15, includeInsights = true } = {}) {
  let target;
  try {
    target = await instagramGraphService.resolveInstagramTarget(companyId);
  } catch (err) {
    return {
      connected: false,
      reason: err?.message || instagramGraphService.NO_ACCOUNT_MESSAGE,
      account: null,
      posts: [],
    };
  }

  try {
    const mediaRes = await instagramGraphService.listMedia(target, { limit: Math.min(limit, 25) });
    const items = Array.isArray(mediaRes?.data) ? mediaRes.data : [];
    const insightChecks = includeInsights
      ? await Promise.allSettled(
          items.slice(0, 12).map((item) => instagramGraphService.getMediaInsights(target, item.id))
        )
      : [];

    const posts = items.map((item, idx) => {
      const likes = toNum(item.like_count);
      const comments = toNum(item.comments_count);
      const ins = insightChecks[idx]?.status === 'fulfilled' ? insightChecks[idx].value || {} : {};
      const impressions = toNum(ins.impressions);
      const reach = toNum(ins.reach);
      const saved = toNum(ins.saved);
      const engagementRaw = toNum(ins.engagement);
      const engagementTotal = Math.max(engagementRaw, likes + comments + saved);

      return {
        platform: 'INSTAGRAM',
        externalId: item.id,
        accountName: target.igUsername || target.page?.pageName || target.igId,
        titleOrBody: item.caption || '(منشور إنستجرام)',
        mediaType: item.media_type || 'IMAGE',
        permalink: item.permalink || null,
        publishedAt: item.timestamp || null,
        metrics: {
          impressions,
          reach,
          views: impressions,
          likes,
          comments,
          shares: 0,
          saves: saved,
          clicks: 0,
          engagementTotal,
          engagementRatePct: safeRate(engagementTotal, reach || impressions),
        },
      };
    });

    return {
      connected: true,
      account: {
        igId: target.igId,
        igUsername: target.igUsername || null,
        pageName: target.page?.pageName || null,
      },
      posts,
    };
  } catch (err) {
    return {
      connected: true,
      account: { igId: target.igId, igUsername: target.igUsername || null },
      posts: [],
      warning: err?.message || 'تعذر جلب منشورات Instagram',
    };
  }
}

async function getLocalTargetsLookup(companyId) {
  const db = getSharedPrismaClient();
  const targets = await db.socialPostTarget.findMany({
    where: { companyId, status: 'PUBLISHED' },
    orderBy: { publishedAt: 'desc' },
    take: 500,
    include: {
      post: {
        select: { id: true, body: true, mediaUrls: true, linkUrl: true, publishedAt: true },
      },
    },
  });

  const byExternalId = new Map();
  const byPermalink = new Map();
  for (const t of targets || []) {
    if (t.externalId) byExternalId.set(`${t.platform}:${t.externalId}`, t);
    if (t.permalink) byPermalink.set(t.permalink, t);
  }
  return { byExternalId, byPermalink, targets: targets || [] };
}

function attachLocalPostMeta(item, lookup) {
  const match =
    (item.externalId && lookup.byExternalId.get(`${item.platform}:${item.externalId}`)) ||
    (item.permalink && lookup.byPermalink.get(item.permalink)) ||
    null;
  return {
    ...item,
    socialPostId: match?.postId || item.socialPostId || null,
    publishedFromHub: Boolean(match),
    format: match?.post ? classifyPostFormat(match.post) : item.mediaType,
  };
}

/**
 * 1) Unified Overview: publishing ops + organic metrics across platforms + formats + timing + automations.
 */
async function getOverview({ companyId, days = 30 } = {}) {
  const db = getSharedPrismaClient();
  const safeDays = clampInt(days, 30, 1, 90);
  const since = new Date(Date.now() - safeDays * 86400000);

  const [
    publishAnalytics,
    postsForFormat,
    fbResult,
    igResult,
    ytResult,
    ttResult,
    automationSummary,
  ] = await Promise.all([
    socialPublishService.analytics({ companyId, days: safeDays }),
    db.socialPost.findMany({
      where: {
        companyId,
        status: { in: ['PUBLISHED', 'PARTIAL'] },
        publishedAt: { gte: since },
      },
      include: { targets: true },
      orderBy: { publishedAt: 'desc' },
      take: 500,
    }),
    fetchFacebookPostsWithMetrics(companyId, { days: safeDays, limit: 15, includeInsights: true }),
    fetchInstagramPostsWithMetrics(companyId, { limit: 15, includeInsights: true }),
    youtubePublishService.getChannelAndVideoAnalytics({ companyId, limit: 20 }),
    tiktokDisplayService.getVideoAnalytics({ companyId, limit: 20 }),
    getAutomationAnalytics({ companyId, days: safeDays }),
  ]);

  const lookup = await getLocalTargetsLookup(companyId);
  const mergedLivePosts = [
    ...(fbResult.posts || []),
    ...(igResult.posts || []),
    ...(ytResult.videos || []).map((v) => ({
      platform: 'YOUTUBE',
      externalId: v.videoId,
      socialPostId: v.postId || null,
      accountName: ytResult.channel?.channelTitle || 'YouTube',
      titleOrBody: v.title,
      mediaType: 'VIDEO',
      permalink: v.permalink,
      publishedAt: v.publishedAt,
      metrics: {
        impressions: v.viewCount,
        reach: v.viewCount,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        shares: 0,
        saves: 0,
        clicks: 0,
        engagementTotal: v.engagementTotal,
        engagementRatePct: v.engagementRatePct,
      },
    })),
    ...(ttResult.videos || []).map((v) => ({
      platform: 'TIKTOK',
      externalId: v.id,
      accountName: ttResult.account?.displayName || 'TikTok',
      titleOrBody: v.title || '(فيديو تيك توك)',
      mediaType: 'VIDEO',
      permalink: v.shareUrl,
      publishedAt: v.createTime ? new Date(Number(v.createTime) * 1000).toISOString() : null,
      metrics: {
        impressions: v.viewCount || 0,
        reach: v.viewCount || 0,
        views: v.viewCount || 0,
        likes: v.likeCount || 0,
        comments: v.commentCount || 0,
        shares: v.shareCount || 0,
        saves: 0,
        clicks: 0,
        engagementTotal: v.engagementTotal || 0,
        engagementRatePct: v.engagementRatePct || 0,
      },
    })),
  ].map((p) => attachLocalPostMeta(p, lookup));

  const liveByPostId = new Map();
  for (const p of mergedLivePosts) {
    if (!p.socialPostId) continue;
    const prev = liveByPostId.get(p.socialPostId) || { views: 0, engagement: 0, likes: 0, comments: 0 };
    prev.views += p.metrics.views || 0;
    prev.engagement += p.metrics.engagementTotal || 0;
    prev.likes += p.metrics.likes || 0;
    prev.comments += p.metrics.comments || 0;
    liveByPostId.set(p.socialPostId, prev);
  }

  const formatMap = new Map();
  const weekdayMap = new Map();
  const hourMap = new Map();

  for (const post of postsForFormat || []) {
    const fmt = classifyPostFormat(post);
    const live = liveByPostId.get(post.id) || { views: 0, engagement: 0, likes: 0, comments: 0 };

    const fmtEntry = formatMap.get(fmt) || { format: fmt, postsCount: 0, totalViews: 0, totalEngagement: 0 };
    fmtEntry.postsCount += 1;
    fmtEntry.totalViews += live.views;
    fmtEntry.totalEngagement += live.engagement;
    formatMap.set(fmt, fmtEntry);

    if (post.publishedAt) {
      const d = new Date(post.publishedAt);
      if (!Number.isNaN(d.getTime())) {
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const dayName = dayNames[d.getUTCDay()];
        const wd = weekdayMap.get(dayName) || { day: dayName, postsCount: 0, totalEngagement: 0 };
        wd.postsCount += 1;
        wd.totalEngagement += live.engagement;
        weekdayMap.set(dayName, wd);

        const hour = d.getUTCHours();
        const hr = hourMap.get(hour) || { hourUtc: hour, postsCount: 0, totalEngagement: 0 };
        hr.postsCount += 1;
        hr.totalEngagement += live.engagement;
        hourMap.set(hour, hr);
      }
    }
  }

  const formatBreakdown = Array.from(formatMap.values()).map((row) => ({
    ...row,
    avgEngagementPerPost: row.postsCount ? Number((row.totalEngagement / row.postsCount).toFixed(2)) : 0,
  }));

  const bestDays = Array.from(weekdayMap.values())
    .map((d) => ({
      ...d,
      avgEngagement: d.postsCount ? Number((d.totalEngagement / d.postsCount).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.avgEngagement - a.avgEngagement);

  const bestHoursUtc = Array.from(hourMap.values())
    .map((h) => ({
      ...h,
      avgEngagement: h.postsCount ? Number((h.totalEngagement / h.postsCount).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.avgEngagement - a.avgEngagement)
    .slice(0, 5);

  const sumPlatformPosts = (posts) => ({
    postsAnalyzed: posts.length,
    totalImpressions: posts.reduce((s, p) => s + (p.metrics.impressions || 0), 0),
    totalReach: posts.reduce((s, p) => s + (p.metrics.reach || 0), 0),
    totalViews: posts.reduce((s, p) => s + (p.metrics.views || 0), 0),
    totalLikes: posts.reduce((s, p) => s + (p.metrics.likes || 0), 0),
    totalComments: posts.reduce((s, p) => s + (p.metrics.comments || 0), 0),
    totalShares: posts.reduce((s, p) => s + (p.metrics.shares || 0), 0),
    totalSaves: posts.reduce((s, p) => s + (p.metrics.saves || 0), 0),
    totalClicks: posts.reduce((s, p) => s + (p.metrics.clicks || 0), 0),
    totalEngagement: posts.reduce((s, p) => s + (p.metrics.engagementTotal || 0), 0),
  });

  const fbTotals = sumPlatformPosts(fbResult.posts || []);
  const igTotals = sumPlatformPosts(igResult.posts || []);

  const totalAttempted =
    publishAnalytics.totals.published + publishAnalytics.totals.partial + publishAnalytics.totals.failed;

  return {
    range: publishAnalytics.range,
    publishingOperations: {
      ...publishAnalytics.totals,
      publishSuccessRatePct: safeRate(
        publishAnalytics.totals.published + publishAnalytics.totals.partial,
        totalAttempted
      ),
      byPlatform: publishAnalytics.byPlatform,
    },
    platforms: {
      FACEBOOK: {
        connected: fbResult.connected,
        pages: fbResult.pages || [],
        ...fbTotals,
        ...(fbResult.reason ? { reason: fbResult.reason } : {}),
        ...(fbResult.warnings ? { warnings: fbResult.warnings } : {}),
      },
      INSTAGRAM: {
        connected: igResult.connected,
        account: igResult.account || null,
        ...igTotals,
        ...(igResult.reason ? { reason: igResult.reason } : {}),
        ...(igResult.warning ? { warning: igResult.warning } : {}),
      },
      YOUTUBE: {
        connected: ytResult.connected,
        channel: ytResult.channel || null,
        ...(ytResult.summary || {}),
        ...(ytResult.reason ? { reason: ytResult.reason } : {}),
        ...(ytResult.warning ? { warning: ytResult.warning } : {}),
      },
      TIKTOK: {
        connected: ttResult.connected,
        metricsAvailable: Boolean(ttResult.metricsAvailable),
        account: ttResult.account || null,
        ...(ttResult.summary || {}),
        ...(ttResult.reason ? { reason: ttResult.reason } : {}),
        ...(ttResult.warning ? { warning: ttResult.warning } : {}),
      },
    },
    contentInsights: {
      totalLivePostsAnalyzed: mergedLivePosts.length,
      totalOrganicEngagement: mergedLivePosts.reduce((s, p) => s + (p.metrics.engagementTotal || 0), 0),
      totalOrganicViews: mergedLivePosts.reduce((s, p) => s + (p.metrics.views || 0), 0),
      byFormat: formatBreakdown,
      bestDays,
      bestHoursUtc,
    },
    automations: automationSummary.summary,
  };
}

/**
 * 2) Top & Bottom Performing Content across platforms, sorted by engagement/views/reach/likes/comments/recent.
 */
async function getTopContent({
  companyId,
  days = 30,
  platform = 'ALL',
  sortBy = 'engagement',
  limit = 15,
} = {}) {
  const safeDays = clampInt(days, 30, 1, 90);
  const safeLimit = clampInt(limit, 15, 1, 50);
  const targetPlatform = String(platform || 'ALL').toUpperCase();

  const tasks = {
    FACEBOOK:
      targetPlatform === 'ALL' || targetPlatform === 'FACEBOOK'
        ? fetchFacebookPostsWithMetrics(companyId, { days: safeDays, limit: safeLimit, includeInsights: true })
        : Promise.resolve(null),
    INSTAGRAM:
      targetPlatform === 'ALL' || targetPlatform === 'INSTAGRAM'
        ? fetchInstagramPostsWithMetrics(companyId, { limit: safeLimit, includeInsights: true })
        : Promise.resolve(null),
    YOUTUBE:
      targetPlatform === 'ALL' || targetPlatform === 'YOUTUBE'
        ? youtubePublishService.getChannelAndVideoAnalytics({ companyId, limit: safeLimit })
        : Promise.resolve(null),
    TIKTOK:
      targetPlatform === 'ALL' || targetPlatform === 'TIKTOK'
        ? tiktokDisplayService.getVideoAnalytics({ companyId, limit: safeLimit })
        : Promise.resolve(null),
  };

  const [fb, ig, yt, tt, lookup] = await Promise.all([
    tasks.FACEBOOK,
    tasks.INSTAGRAM,
    tasks.YOUTUBE,
    tasks.TIKTOK,
    getLocalTargetsLookup(companyId),
  ]);

  const rawPosts = [
    ...(fb?.posts || []),
    ...(ig?.posts || []),
    ...(yt?.videos || []).map((v) => ({
      platform: 'YOUTUBE',
      externalId: v.videoId,
      socialPostId: v.postId || null,
      accountName: yt?.channel?.channelTitle || 'YouTube',
      titleOrBody: v.title,
      mediaType: 'VIDEO',
      permalink: v.permalink,
      publishedAt: v.publishedAt,
      metrics: {
        impressions: v.viewCount,
        reach: v.viewCount,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        shares: 0,
        saves: 0,
        clicks: 0,
        engagementTotal: v.engagementTotal,
        engagementRatePct: v.engagementRatePct,
      },
    })),
    ...(tt?.videos || []).map((v) => ({
      platform: 'TIKTOK',
      externalId: v.id,
      accountName: tt?.account?.displayName || 'TikTok',
      titleOrBody: v.title || '(فيديو تيك توك)',
      mediaType: 'VIDEO',
      permalink: v.shareUrl,
      publishedAt: v.createTime ? new Date(Number(v.createTime) * 1000).toISOString() : null,
      metrics: {
        impressions: v.viewCount || 0,
        reach: v.viewCount || 0,
        views: v.viewCount || 0,
        likes: v.likeCount || 0,
        comments: v.commentCount || 0,
        shares: v.shareCount || 0,
        saves: 0,
        clicks: 0,
        engagementTotal: v.engagementTotal || 0,
        engagementRatePct: v.engagementRatePct || 0,
      },
    })),
  ].map((p) => attachLocalPostMeta(p, lookup));

  const metricKey = String(sortBy || 'engagement').toLowerCase();
  const scoreOf = (item) => {
    const m = item.metrics || {};
    if (metricKey === 'views' || metricKey === 'impressions') return m.views || m.impressions || 0;
    if (metricKey === 'reach') return m.reach || 0;
    if (metricKey === 'likes') return m.likes || 0;
    if (metricKey === 'comments') return m.comments || 0;
    if (metricKey === 'recent') return item.publishedAt ? new Date(item.publishedAt).getTime() : 0;
    return m.engagementTotal || 0;
  };

  const sorted = [...rawPosts].sort((a, b) => scoreOf(b) - scoreOf(a));
  const posts = sorted.slice(0, safeLimit);
  const bottomPosts =
    sorted.length > 3 ? [...sorted].reverse().slice(0, Math.min(3, sorted.length)) : [];

  return {
    filter: { days: safeDays, platform: targetPlatform, sortBy: metricKey, limit: safeLimit },
    totalFound: sorted.length,
    posts,
    bottomPosts,
    platformStatus: {
      FACEBOOK: fb ? { connected: fb.connected, count: (fb.posts || []).length, reason: fb.reason || null } : null,
      INSTAGRAM: ig ? { connected: ig.connected, count: (ig.posts || []).length, reason: ig.reason || null } : null,
      YOUTUBE: yt ? { connected: yt.connected, count: (yt.videos || []).length, reason: yt.reason || null } : null,
      TIKTOK: tt ? { connected: tt.connected, metricsAvailable: Boolean(tt.metricsAvailable), count: (tt.videos || []).length, reason: tt.reason || null } : null,
    },
  };
}

/**
 * 3) Deep Post Performance (single /publishing SocialPost or specific platform externalId + comments sample).
 */
async function getPostPerformance({ companyId, postId = null, platform = null, externalId = null } = {}) {
  const db = getSharedPrismaClient();
  let localPost = null;

  if (postId) {
    localPost = await db.socialPost.findFirst({
      where: { id: postId, companyId },
      include: { targets: true },
    });
    if (!localPost) {
      const err = new Error('المنشور غير موجود');
      err.code = 'NOT_FOUND';
      throw err;
    }
  }

  const targetList = [];
  if (localPost) {
    for (const t of localPost.targets || []) {
      targetList.push({
        platform: t.platform,
        targetRef: t.targetRef,
        targetName: t.targetName,
        status: t.status,
        externalId: t.externalId,
        permalink: t.permalink,
        errorMessage: t.errorMessage,
        publishedAt: t.publishedAt,
      });
    }
  } else if (platform && externalId) {
    targetList.push({
      platform: String(platform).toUpperCase(),
      targetRef: null,
      targetName: null,
      status: 'PUBLISHED',
      externalId: String(externalId),
      permalink: null,
      publishedAt: null,
    });
  } else {
    const err = new Error('حدد postId أو (platform و externalId)');
    err.code = 'VALIDATION';
    throw err;
  }

  const enrichedTargets = [];
  for (const target of targetList) {
    const entry = { ...target, liveMetrics: null, recentComments: [] };
    if (target.status !== 'PUBLISHED' || !target.externalId) {
      enrichedTargets.push(entry);
      continue;
    }

    if (target.platform === 'FACEBOOK') {
      const page = target.targetRef
        ? await db.facebookPage.findFirst({ where: { companyId, pageId: target.targetRef } })
        : await db.facebookPage.findFirst({ where: { companyId, status: 'connected' } });
      const token = await resolveFacebookToken(page);
      if (token) {
        const api = getMetaGraphApiVersion();
        const [postRes, insights, commentsRes] = await Promise.allSettled([
          axios.get(`https://graph.facebook.com/${api}/${target.externalId}`, {
            params: {
              access_token: token,
              fields: 'id,message,created_time,permalink_url,likes.summary(true),comments.summary(true),shares,reactions.summary(true)',
            },
            timeout: GRAPH_TIMEOUT_MS,
          }),
          fetchFacebookPostInsightsSingle(target.externalId, token),
          axios.get(`https://graph.facebook.com/${api}/${target.externalId}/comments`, {
            params: { access_token: token, fields: 'id,message,from,created_time,like_count', limit: 15 },
            timeout: GRAPH_TIMEOUT_MS,
          }),
        ]);
        const pData = postRes.status === 'fulfilled' ? postRes.value?.data || {} : {};
        const ins = insights.status === 'fulfilled' ? insights.value : null;
        const likes = Math.max(
          toNum(pData.likes?.summary?.total_count),
          toNum(pData.reactions?.summary?.total_count)
        );
        const commentsCount = toNum(pData.comments?.summary?.total_count);
        const shares = toNum(pData.shares?.count);
        const engagementTotal = likes + commentsCount + shares;
        entry.liveMetrics = {
          impressions: ins?.impressions ?? 0,
          reach: ins?.reach ?? 0,
          engagedUsers: ins?.engagedUsers ?? 0,
          clicks: ins?.clicks ?? 0,
          likes,
          comments: commentsCount,
          shares,
          engagementTotal,
          engagementRatePct: safeRate(engagementTotal, ins?.reach || ins?.impressions || 0),
        };
        if (commentsRes.status === 'fulfilled') {
          entry.recentComments = (commentsRes.value?.data?.data || []).slice(0, 15).map((c) => ({
            id: c.id,
            author: c.from?.name || 'مستخدم',
            text: c.message || '',
            likes: toNum(c.like_count),
            createdAt: c.created_time || null,
          }));
        }
      }
    } else if (target.platform === 'INSTAGRAM') {
      try {
        const igTarget = await instagramGraphService.resolveInstagramTarget(companyId, {
          igAccountId: target.targetRef || null,
        });
        const [ins, commentsRes] = await Promise.allSettled([
          instagramGraphService.getMediaInsights(igTarget, target.externalId),
          instagramGraphService.listComments(igTarget, target.externalId),
        ]);
        const metrics = ins.status === 'fulfilled' ? ins.value || {} : {};
        entry.liveMetrics = {
          impressions: toNum(metrics.impressions),
          reach: toNum(metrics.reach),
          engagement: toNum(metrics.engagement),
          saved: toNum(metrics.saved),
        };
        if (commentsRes.status === 'fulfilled') {
          entry.recentComments = (commentsRes.value?.comments || []).slice(0, 15).map((c) => ({
            id: c.id,
            author: c.username || 'مستخدم',
            text: c.text || '',
            likes: toNum(c.like_count),
            createdAt: c.timestamp || null,
          }));
        }
      } catch (_) {}
    } else if (target.platform === 'YOUTUBE') {
      const yt = await youtubePublishService.getChannelAndVideoAnalytics({ companyId, limit: 25 });
      const found = (yt.videos || []).find((v) => v.videoId === target.externalId);
      if (found) {
        entry.liveMetrics = {
          views: found.viewCount,
          likes: found.likeCount,
          comments: found.commentCount,
          engagementTotal: found.engagementTotal,
          engagementRatePct: found.engagementRatePct,
        };
      }
    } else if (target.platform === 'TIKTOK') {
      const tt = await tiktokDisplayService.getVideoAnalytics({ companyId, limit: 20 });
      const found = (tt.videos || []).find((v) => v.id === target.externalId);
      if (found) {
        entry.liveMetrics = {
          views: found.viewCount,
          likes: found.likeCount,
          comments: found.commentCount,
          shares: found.shareCount,
          engagementTotal: found.engagementTotal,
          engagementRatePct: found.engagementRatePct,
        };
      }
    }

    enrichedTargets.push(entry);
  }

  return {
    post: localPost
      ? {
          id: localPost.id,
          body: localPost.body,
          status: localPost.status,
          format: classifyPostFormat(localPost),
          scheduledAt: localPost.scheduledAt,
          publishedAt: localPost.publishedAt,
        }
      : null,
    targets: enrichedTargets,
  };
}

/**
 * 4) Social Interactions Automation Analytics (/publishing/interactions).
 */
async function getAutomationAnalytics({ companyId, days = 30 } = {}) {
  const db = getSharedPrismaClient();
  const safeDays = clampInt(days, 30, 1, 90);
  const since = new Date(Date.now() - safeDays * 86400000);

  const [rules, runs, optOutsCount] = await Promise.all([
    db.socialAutomation.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    }),
    db.socialAutomationRun.findMany({
      where: { companyId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    }),
    db.socialAutomationOptOut.count({ where: { companyId } }),
  ]);

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const keywordCounts = new Map();
  const reasonCounts = new Map();
  const ruleStatsMap = new Map();

  for (const r of rules || []) {
    ruleStatsMap.set(r.id, {
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      matchType: r.matchType,
      sent: 0,
      skipped: 0,
      failed: 0,
      totalRuns: 0,
    });
  }

  for (const run of runs || []) {
    const entry = ruleStatsMap.get(run.automationId);
    if (entry) entry.totalRuns += 1;

    if (run.status === 'SENT') {
      sent += 1;
      if (entry) entry.sent += 1;
    } else if (run.status === 'SKIPPED') {
      skipped += 1;
      if (entry) entry.skipped += 1;
    } else if (run.status === 'FAILED') {
      failed += 1;
      if (entry) entry.failed += 1;
    }

    if (run.matchedKeyword) {
      keywordCounts.set(run.matchedKeyword, (keywordCounts.get(run.matchedKeyword) || 0) + 1);
    }
    if (run.reason) {
      reasonCounts.set(run.reason, (reasonCounts.get(run.reason) || 0) + 1);
    }
  }

  const topKeywords = Array.from(keywordCounts.entries())
    .map(([keyword, count]) => ({ keyword, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const topReasons = Array.from(reasonCounts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    range: { days: safeDays, from: since.toISOString() },
    summary: {
      totalRules: (rules || []).length,
      activeRules: (rules || []).filter((r) => r.isActive).length,
      totalRuns: (runs || []).length,
      sentRuns: sent,
      skippedRuns: skipped,
      failedRuns: failed,
      deliveryRatePct: safeRate(sent, (runs || []).length),
      optOutsCount,
    },
    rules: Array.from(ruleStatsMap.values()).sort((a, b) => b.sent - a.sent),
    topKeywords,
    topSkipOrFailReasons: topReasons,
  };
}

module.exports = {
  getOverview,
  getTopContent,
  getPostPerformance,
  getAutomationAnalytics,
  classifyPostFormat,
};
