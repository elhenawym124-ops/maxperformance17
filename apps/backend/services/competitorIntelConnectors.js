const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { getMetaGraphApiBaseUrl } = require('../config/metaApi');
const { encryptField, decryptField } = require('../utils/fieldEncryption');
const instagramGraphService = require('./instagramGraphService');
const competitorSocialService = require('./competitorSocialService');
const youtubeOAuthService = require('./youtube/youtubeOAuthService');

const getPrisma = () => getSharedPrismaClient();

const DEFAULT_RADAR_SETTINGS = {
  emailAlerts: true,
  dashboardAlerts: true,
  weeklyDigest: true,
  whatsappAlerts: false,
  priceChangeThreshold: 10,
  newProductAlerts: true,
  adChangeAlerts: false,
  keyMode: 'platform', // 'platform' | 'own'
  enabledChannels: {
    website: true,
    instagram: true,
    youtube: true,
    googleMaps: true,
    telegram: true,
    metaSwipe: true,
  },
};

const SECRET_KEY_FIELDS = [
  'youtubeApiKey',
  'googlePlacesApiKey',
  'serperApiKey',
  'apifyToken',
  'egyptProxyUrl',
];

function parseCompanySettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function redactRadarSettings(radar) {
  const merged = {
    ...DEFAULT_RADAR_SETTINGS,
    ...(radar || {}),
    enabledChannels: {
      ...DEFAULT_RADAR_SETTINGS.enabledChannels,
      ...((radar && radar.enabledChannels) || {}),
    },
  };
  const secrets = (radar && radar.secrets && typeof radar.secrets === 'object') ? radar.secrets : {};
  const flags = {};
  for (const field of SECRET_KEY_FIELDS) {
    const flagName = `has${field.charAt(0).toUpperCase()}${field.slice(1)}`;
    flags[flagName] = Boolean(secrets[field]);
  }
  delete merged.secrets;
  return { ...merged, ...flags };
}

async function getRadarSettings(companyId) {
  const company = await getPrisma().company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const parsed = parseCompanySettings(company?.settings);
  return redactRadarSettings(parsed.competitorRadar);
}

async function saveRadarSettings(companyId, payload = {}) {
  const prisma = getPrisma();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  if (!company) return null;

  const parsed = parseCompanySettings(company.settings);
  const existingRadar = (parsed.competitorRadar && typeof parsed.competitorRadar === 'object')
    ? parsed.competitorRadar
    : {};
  const existingSecrets = (existingRadar.secrets && typeof existingRadar.secrets === 'object')
    ? { ...existingRadar.secrets }
    : {};

  for (const field of SECRET_KEY_FIELDS) {
    if (payload[field] !== undefined) {
      const val = String(payload[field] || '').trim();
      if (!val) {
        delete existingSecrets[field];
      } else {
        existingSecrets[field] = encryptField(val);
      }
    }
  }

  const nextRadar = {
    ...DEFAULT_RADAR_SETTINGS,
    ...existingRadar,
    emailAlerts: payload.emailAlerts !== undefined ? Boolean(payload.emailAlerts) : (existingRadar.emailAlerts ?? DEFAULT_RADAR_SETTINGS.emailAlerts),
    dashboardAlerts: payload.dashboardAlerts !== undefined ? Boolean(payload.dashboardAlerts) : (existingRadar.dashboardAlerts ?? DEFAULT_RADAR_SETTINGS.dashboardAlerts),
    weeklyDigest: payload.weeklyDigest !== undefined ? Boolean(payload.weeklyDigest) : (existingRadar.weeklyDigest ?? DEFAULT_RADAR_SETTINGS.weeklyDigest),
    whatsappAlerts: payload.whatsappAlerts !== undefined ? Boolean(payload.whatsappAlerts) : (existingRadar.whatsappAlerts ?? DEFAULT_RADAR_SETTINGS.whatsappAlerts),
    priceChangeThreshold: payload.priceChangeThreshold !== undefined
      ? Math.max(1, Math.min(90, Number(payload.priceChangeThreshold) || 10))
      : (existingRadar.priceChangeThreshold ?? DEFAULT_RADAR_SETTINGS.priceChangeThreshold),
    newProductAlerts: payload.newProductAlerts !== undefined ? Boolean(payload.newProductAlerts) : (existingRadar.newProductAlerts ?? DEFAULT_RADAR_SETTINGS.newProductAlerts),
    adChangeAlerts: payload.adChangeAlerts !== undefined ? Boolean(payload.adChangeAlerts) : (existingRadar.adChangeAlerts ?? DEFAULT_RADAR_SETTINGS.adChangeAlerts),
    keyMode: payload.keyMode === 'own' ? 'own' : (payload.keyMode === 'platform' ? 'platform' : (existingRadar.keyMode || 'platform')),
    enabledChannels: {
      ...DEFAULT_RADAR_SETTINGS.enabledChannels,
      ...(existingRadar.enabledChannels || {}),
      ...(payload.enabledChannels && typeof payload.enabledChannels === 'object' ? payload.enabledChannels : {}),
    },
    secrets: existingSecrets,
    updatedAt: new Date().toISOString(),
  };

  const nextSettings = { ...parsed, competitorRadar: nextRadar };
  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(nextSettings) },
  });

  return redactRadarSettings(nextRadar);
}

async function resolveCompanySecretKey(companyId, fieldName) {
  const company = await getPrisma().company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const parsed = parseCompanySettings(company?.settings);
  const enc = parsed?.competitorRadar?.secrets?.[fieldName];
  if (!enc) return null;
  try {
    return decryptField(enc) || null;
  } catch {
    return null;
  }
}

function normalizeHandle(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const urlMatch = s.match(/(?:instagram\.com|youtube\.com)\/(?:@)?([^/?#]+)/i);
  const candidate = urlMatch ? urlMatch[1] : s;
  return candidate.replace(/^@+/, '').replace(/\/+$/, '').trim();
}

function extractYouTubeChannelRef(raw) {
  const s = String(raw || '').trim();
  if (!s) return { channelId: null, handle: null };
  const channelIdMatch = s.match(/youtube\.com\/channel\/(UC[\w-]{10,})/i) || s.match(/^(UC[\w-]{10,})$/);
  if (channelIdMatch) {
    return { channelId: channelIdMatch[1], handle: null };
  }
  const handleMatch = s.match(/youtube\.com\/@([^/?#]+)/i);
  if (handleMatch) {
    return { channelId: null, handle: handleMatch[1] };
  }
  return { channelId: null, handle: normalizeHandle(s) };
}

/**
 * Sync a competitor's public Instagram Business/Creator account using official Meta Business Discovery API.
 */
async function syncInstagramCompetitor(companyId, { competitorId = null, username = null, limit = 12 } = {}) {
  let targetUsername = normalizeHandle(username);
  let competitor = null;

  if (competitorId) {
    competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
      include: { socialProfiles: { where: { platform: 'instagram' } } },
    });
    if (!competitor) {
      return { success: false, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
    }
    if (!targetUsername) {
      const igProfile = competitor.socialProfiles?.[0];
      targetUsername = normalizeHandle(igProfile?.username || igProfile?.profileUrl || '');
    }
  }

  if (!targetUsername) {
    return {
      success: false,
      status: 'USERNAME_REQUIRED',
      error: 'يرجى تحديد اسم مستخدم إنستجرام (username) للمنافس أو حفظ رابط حساب إنستجرام للمنافس أولاً.',
    };
  }

  let igTarget;
  try {
    igTarget = await instagramGraphService.resolveInstagramTarget(companyId);
  } catch (err) {
    return {
      success: true,
      status: 'INSTAGRAM_ACCOUNT_REQUIRED',
      source: 'instagram_business_discovery',
      username: targetUsername,
      message: 'يلزم ربط حساب إنستجرام احترافي (Business/Creator) للشركة أولاً لاستخدام Instagram Business Discovery API الرسمي لتحليل حسابات المنافسين.',
      detail: err.message,
    };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 25);
  const fields = `business_discovery.username(${targetUsername}){id,username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count,media.limit(${safeLimit}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count}}`;

  let bd;
  try {
    const resp = await axios.get(`${getMetaGraphApiBaseUrl()}/${igTarget.igId}`, {
      params: { fields, access_token: igTarget.pageAccessToken },
      timeout: 20000,
    });
    bd = resp.data?.business_discovery;
  } catch (err) {
    const metaErr = err.response?.data?.error || {};
    const code = metaErr.code;
    const msg = metaErr.message || err.message || 'Instagram Business Discovery failed';
    if (code === 190 || /error validating access token|session has expired|not a confirmed user/i.test(msg)) {
      return {
        success: true,
        status: 'INSTAGRAM_TOKEN_EXPIRED',
        source: 'instagram_business_discovery',
        username: targetUsername,
        metaError: msg,
        message: 'جلسة ربط فيسبوك/إنستجرام منتهية أو تحتاج إعادة تأكيد لحساب ميتا. أعد ربط صفحة فيسبوك وحساب إنستجرام من إعدادات الربط ثم أعد المحاولة.',
      };
    }
    if (code === 10 || /permission for this action/i.test(msg)) {
      return {
        success: true,
        status: 'INSTAGRAM_INSIGHTS_PERMISSION_REQUIRED',
        source: 'instagram_business_discovery',
        username: targetUsername,
        metaError: msg,
        message: 'تطبيق Meta يحتاج تفعيل صلاحية instagram_manage_insights (Advanced Access) بجانب instagram_basic و pages_read_engagement لتشغيل Business Discovery لكل الشركات.',
      };
    }
    if (code === 110 || /invalid user id|business discovery/i.test(msg)) {
      return {
        success: true,
        status: 'ACCOUNT_NOT_BUSINESS_OR_NOT_FOUND',
        source: 'instagram_business_discovery',
        username: targetUsername,
        metaError: msg,
        message: `تعذر العثور على @${targetUsername} كحساب Business/Creator عام على إنستجرام (قد يكون الحساب شخصياً أو خاصاً أو اسم المستخدم مختلفاً).`,
      };
    }
    return {
      success: false,
      status: 'INSTAGRAM_API_ERROR',
      error: msg,
      errorCode: code || null,
    };
  }

  if (!bd) {
    return {
      success: true,
      status: 'ACCOUNT_NOT_BUSINESS_OR_NOT_FOUND',
      source: 'instagram_business_discovery',
      username: targetUsername,
      message: `لم تُرجع Meta بيانات لحساب @${targetUsername}. تأكد أنه حساب تجاري عام.`,
    };
  }

  const mediaRows = Array.isArray(bd.media?.data) ? bd.media.data : [];
  const followers = Number(bd.followers_count || 0);
  const avgLikes = mediaRows.length
    ? Math.round(mediaRows.reduce((s, m) => s + Number(m.like_count || 0), 0) / mediaRows.length)
    : 0;
  const avgComments = mediaRows.length
    ? Math.round(mediaRows.reduce((s, m) => s + Number(m.comments_count || 0), 0) / mediaRows.length)
    : 0;
  const engagementRate = followers > 0 && mediaRows.length > 0
    ? Number((((avgLikes + avgComments) / followers) * 100).toFixed(2))
    : 0;

  const formattedPosts = mediaRows.map((m) => ({
    postId: m.id,
    postType: String(m.media_type || 'IMAGE').toLowerCase(),
    caption: String(m.caption || '').slice(0, 400),
    mediaUrl: m.media_url || m.thumbnail_url || null,
    permalink: m.permalink || null,
    likesCount: Number(m.like_count || 0),
    commentsCount: Number(m.comments_count || 0),
    publishedAt: m.timestamp || null,
  }));

  let persisted = false;
  if (competitor) {
    try {
      const profile = await competitorSocialService.updateProfile(companyId, competitor.id, 'instagram', {
        platformUserId: bd.id,
        username: bd.username || targetUsername,
        displayName: bd.name || bd.username || targetUsername,
        bio: bd.biography || null,
        profileImage: bd.profile_picture_url || null,
        profileUrl: `https://www.instagram.com/${bd.username || targetUsername}/`,
        followersCount: followers,
        followingCount: Number(bd.follows_count || 0),
        postsCount: Number(bd.media_count || 0),
        engagementRate,
        avgLikes,
        avgComments,
        isPrivate: false,
        metadata: { website: bd.website || null, syncedVia: 'business_discovery' },
      });

      const prisma = getPrisma();
      for (const p of formattedPosts) {
        if (!p.postId) continue;
        const exists = await prisma.competitorSocialPost.findFirst({
          where: { profileId: profile.id, postId: p.postId },
          select: { id: true },
        });
        if (exists) {
          await prisma.competitorSocialPost.update({
            where: { id: exists.id },
            data: {
              likesCount: p.likesCount,
              commentsCount: p.commentsCount,
              caption: p.caption,
              scrapedAt: new Date(),
            },
          });
        } else {
          await competitorSocialService.addPost(companyId, competitor.id, 'instagram', {
            ...p,
            publishedAt: p.publishedAt ? new Date(p.publishedAt) : new Date(),
          });
        }
      }

      await competitorSocialService.recordMetrics(companyId, competitor.id, 'instagram', {
        followers,
        following: Number(bd.follows_count || 0),
        postsCount: Number(bd.media_count || 0),
        engagementRate,
        totalLikes: mediaRows.reduce((s, m) => s + Number(m.like_count || 0), 0),
        totalComments: mediaRows.reduce((s, m) => s + Number(m.comments_count || 0), 0),
      });
      persisted = true;
    } catch (persistErr) {
      console.warn('[CompetitorIntel] IG persist warning:', persistErr.message);
    }
  }

  return {
    success: true,
    status: 'SYNCED',
    source: 'instagram_business_discovery',
    persisted,
    profile: {
      username: bd.username || targetUsername,
      name: bd.name || '',
      biography: bd.biography || '',
      website: bd.website || '',
      followersCount: followers,
      followsCount: Number(bd.follows_count || 0),
      mediaCount: Number(bd.media_count || 0),
      avgLikes,
      avgComments,
      engagementRate,
      profileUrl: `https://www.instagram.com/${bd.username || targetUsername}/`,
    },
    posts: formattedPosts,
    syncedAt: new Date().toISOString(),
  };
}

const PAIN_POINT_KEYWORDS = [
  'غالي', 'السعر', 'سعر', 'مشكل', 'مشكلة', 'شكوى', 'سيء', 'وحش', 'بطيء', 'تأخر',
  'مبيردش', 'رد', 'الدعم', 'دعم', 'ضمان', 'نصب', 'عيب', 'تعديل', 'الغاء', 'استرجاع',
  'expensive', 'price', 'problem', 'issue', 'slow', 'support', 'bad', 'refund', 'scam', 'delay',
];
const POSITIVE_KEYWORDS = [
  'ممتاز', 'رائع', 'جميل', 'تحفة', 'أفضل', 'افضل', 'شكر', 'محترم', 'عظيم', 'مفيد',
  'great', 'awesome', 'amazing', 'best', 'thanks', 'helpful', 'love',
];

function summarizeCommentsSentiment(comments) {
  let positive = 0;
  let negative = 0;
  let neutral = 0;
  const painSamples = [];
  const questionSamples = [];

  for (const c of comments) {
    const txt = String(c.text || '').trim();
    if (!txt) continue;
    const low = txt.toLowerCase();
    const isNeg = PAIN_POINT_KEYWORDS.some((k) => low.includes(k));
    const isPos = POSITIVE_KEYWORDS.some((k) => low.includes(k));
    if (txt.includes('؟') || txt.includes('?') || /^(بكام|كام|ازاي|إزاي|فين|هل|how|what|price)/i.test(low)) {
      if (questionSamples.length < 8) questionSamples.push(txt.slice(0, 180));
    }
    if (isNeg) {
      negative++;
      if (painSamples.length < 8) painSamples.push(txt.slice(0, 180));
    } else if (isPos) {
      positive++;
    } else {
      neutral++;
    }
  }

  const total = comments.length || 1;
  const overallScore = Number((((positive - negative) / total) * 100).toFixed(1));
  return {
    totalAnalyzed: comments.length,
    positiveCount: positive,
    negativeCount: negative,
    neutralCount: neutral,
    overallScore,
    painPointSamples: painSamples,
    audienceQuestions: questionSamples,
  };
}

async function resolveYouTubeAuth(companyId) {
  // 1. Company BYOK YouTube API key
  const byokKey = await resolveCompanySecretKey(companyId, 'youtubeApiKey');
  if (byokKey) return { type: 'apiKey', value: byokKey, source: 'company_byok' };

  // 2. Platform YouTube Data API key (no expiry, 10,000 free units/day)
  const envKey = String(process.env.YOUTUBE_API_KEY || process.env.GOOGLE_YOUTUBE_API_KEY || '').trim();
  if (envKey) return { type: 'apiKey', value: envKey, source: 'platform_key' };

  // 3. Company connected YouTube OAuth account (auto-refreshed via getValidAccessToken!)
  try {
    const account = await youtubeOAuthService.getAccount(companyId);
    if (account) {
      const freshToken = typeof youtubeOAuthService.getValidAccessToken === 'function'
        ? await youtubeOAuthService.getValidAccessToken(account, companyId)
        : account.accessToken;
      if (freshToken) {
        return { type: 'oauth', value: freshToken, source: 'company_youtube_oauth' };
      }
    }
  } catch {
    // fall through
  }

  return null;
}

/**
 * Sync & analyze a competitor's public YouTube channel, recent videos, and audience comments via official YouTube Data API v3.
 * Uses only ~4-6 quota units per run (10,000 free units/day).
 */
async function syncYouTubeCompetitor(companyId, { competitorId = null, channel = null, maxVideos = 10, includeComments = true } = {}) {
  let competitor = null;
  let ref = extractYouTubeChannelRef(channel);

  if (competitorId) {
    competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
      include: { socialProfiles: { where: { platform: 'youtube' } } },
    });
    if (!competitor) {
      return { success: false, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
    }
    if (!ref.channelId && !ref.handle) {
      const ytProfile = competitor.socialProfiles?.[0];
      ref = extractYouTubeChannelRef(ytProfile?.platformUserId || ytProfile?.profileUrl || ytProfile?.username || '');
    }
  }

  if (!ref.channelId && !ref.handle) {
    return {
      success: false,
      status: 'CHANNEL_REQUIRED',
      error: 'يرجى تمرير رابط قناة يوتيوب المنافس أو المعرّف (@handle أو UC...) أولاً.',
    };
  }

  const auth = await resolveYouTubeAuth(companyId);
  if (!auth) {
    return {
      success: true,
      status: 'YOUTUBE_API_KEY_REQUIRED',
      source: 'youtube_data_api_v3',
      channelRef: ref.channelId || `@${ref.handle}`,
      message: 'لتحليل قنوات وتعليقات يوتيوب المنافسين عبر YouTube Data API v3 الرسمي (10,000 وحدة مجانية يومياً)، اربط حساب يوتيوب أو أضف مفتاح YouTube API في إعدادات رادار المنافسين (وضع BYOK) أو إعدادات السيرفر.',
    };
  }

  const ytGet = async (endpoint, params = {}) => {
    const reqParams = { ...params };
    const headers = {};
    if (auth.type === 'apiKey') {
      reqParams.key = auth.value;
    } else {
      headers.Authorization = `Bearer ${auth.value}`;
    }
    const resp = await axios.get(`https://www.googleapis.com/youtube/v3/${endpoint}`, {
      params: reqParams,
      headers,
      timeout: 15000,
    });
    return resp.data || {};
  };

  try {
    // 1. Channel info (1 unit)
    const chParams = { part: 'snippet,statistics,contentDetails' };
    if (ref.channelId) chParams.id = ref.channelId;
    else chParams.forHandle = ref.handle;

    let chData = await ytGet('channels', chParams);
    let chItem = (chData.items || [])[0];
    if (!chItem && ref.handle) {
      // Fallback for legacy usernames
      chData = await ytGet('channels', { part: 'snippet,statistics,contentDetails', forUsername: ref.handle });
      chItem = (chData.items || [])[0];
    }
    if (!chItem) {
      return {
        success: true,
        status: 'CHANNEL_NOT_FOUND',
        source: 'youtube_data_api_v3',
        channelRef: ref.channelId || `@${ref.handle}`,
        message: 'لم يتم العثور على قناة يوتيوب بهذا المعرّف. تأكد من كتابة @handle أو رابط القناة الصحيح.',
      };
    }

    const uploadsId = chItem.contentDetails?.relatedPlaylists?.uploads;
    const videoLimit = Math.min(Math.max(Number(maxVideos) || 10, 1), 20);
    let videos = [];

    if (uploadsId) {
      // 2. Uploads playlist items (1 unit)
      const plData = await ytGet('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: uploadsId,
        maxResults: videoLimit,
      });
      const videoIds = (plData.items || [])
        .map((it) => it.contentDetails?.videoId)
        .filter(Boolean);

      if (videoIds.length > 0) {
        // 3. Batch video statistics (1 unit for all videos!)
        const vData = await ytGet('videos', {
          part: 'snippet,statistics',
          id: videoIds.join(','),
        });
        videos = (vData.items || []).map((v) => {
          const views = Number(v.statistics?.viewCount || 0);
          const likes = Number(v.statistics?.likeCount || 0);
          const cmts = Number(v.statistics?.commentCount || 0);
          return {
            videoId: v.id,
            title: String(v.snippet?.title || ''),
            description: String(v.snippet?.description || '').slice(0, 300),
            publishedAt: v.snippet?.publishedAt || null,
            thumbnailUrl: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || null,
            permalink: `https://www.youtube.com/watch?v=${v.id}`,
            viewsCount: views,
            likesCount: likes,
            commentsCount: cmts,
            engagementRate: views > 0 ? Number((((likes + cmts) / views) * 100).toFixed(2)) : 0,
          };
        });
      }
    }

    // 4. Audience comments on top 3 recent videos with comments (1 unit each)
    const audienceComments = [];
    if (includeComments && videos.length > 0) {
      const commentTargets = videos.filter((v) => v.commentsCount > 0).slice(0, 3);
      for (const v of commentTargets) {
        try {
          const cData = await ytGet('commentThreads', {
            part: 'snippet',
            videoId: v.videoId,
            order: 'relevance',
            maxResults: 20,
            textFormat: 'plainText',
          });
          for (const item of cData.items || []) {
            const top = item.snippet?.topLevelComment?.snippet;
            if (!top?.textDisplay) continue;
            audienceComments.push({
              videoId: v.videoId,
              videoTitle: v.title,
              author: top.authorDisplayName || '',
              text: String(top.textDisplay).replace(/\s+/g, ' ').trim().slice(0, 260),
              likes: Number(top.likeCount || 0),
              publishedAt: top.publishedAt || null,
            });
          }
        } catch {
          // Comments may be disabled on a specific video
        }
      }
    }

    const sentiment = summarizeCommentsSentiment(audienceComments);
    const subscribers = Number(chItem.statistics?.subscriberCount || 0);
    const totalViews = Number(chItem.statistics?.viewCount || 0);
    const videoCount = Number(chItem.statistics?.videoCount || 0);
    const avgViews = videos.length ? Math.round(videos.reduce((s, v) => s + v.viewsCount, 0) / videos.length) : 0;
    const avgLikes = videos.length ? Math.round(videos.reduce((s, v) => s + v.likesCount, 0) / videos.length) : 0;
    const avgComments = videos.length ? Math.round(videos.reduce((s, v) => s + v.commentsCount, 0) / videos.length) : 0;
    const handleClean = String(chItem.snippet?.customUrl || ref.handle || chItem.id).replace(/^@/, '');

    let persisted = false;
    if (competitor) {
      try {
        const profile = await competitorSocialService.updateProfile(companyId, competitor.id, 'youtube', {
          platformUserId: chItem.id,
          username: handleClean,
          displayName: chItem.snippet?.title || handleClean,
          bio: String(chItem.snippet?.description || '').slice(0, 500),
          profileImage: chItem.snippet?.thumbnails?.default?.url || null,
          profileUrl: `https://www.youtube.com/channel/${chItem.id}`,
          followersCount: subscribers,
          postsCount: videoCount,
          avgLikes,
          avgComments,
          engagementRate: avgViews > 0 ? Number((((avgLikes + avgComments) / avgViews) * 100).toFixed(2)) : 0,
          metadata: { totalViews, avgViews, syncedVia: auth.source },
        });

        const prisma = getPrisma();
        for (const v of videos) {
          const exists = await prisma.competitorSocialPost.findFirst({
            where: { profileId: profile.id, postId: v.videoId },
            select: { id: true },
          });
          if (exists) {
            await prisma.competitorSocialPost.update({
              where: { id: exists.id },
              data: {
                viewsCount: v.viewsCount,
                likesCount: v.likesCount,
                commentsCount: v.commentsCount,
                engagementRate: v.engagementRate,
                scrapedAt: new Date(),
              },
            });
          } else {
            await competitorSocialService.addPost(companyId, competitor.id, 'youtube', {
              postId: v.videoId,
              postType: 'video',
              content: v.title,
              caption: v.description,
              thumbnailUrl: v.thumbnailUrl,
              permalink: v.permalink,
              viewsCount: v.viewsCount,
              likesCount: v.likesCount,
              commentsCount: v.commentsCount,
              engagementRate: v.engagementRate,
              publishedAt: v.publishedAt ? new Date(v.publishedAt) : new Date(),
            });
          }
        }

        if (audienceComments.length > 0) {
          await prisma.competitorSentiment.create({
            data: {
              platform: 'youtube',
              periodStart: new Date(Date.now() - 30 * 86400000),
              periodEnd: new Date(),
              totalMentions: sentiment.totalAnalyzed,
              positiveCount: sentiment.positiveCount,
              negativeCount: sentiment.negativeCount,
              neutralCount: sentiment.neutralCount,
              overallScore: sentiment.overallScore,
              sentimentLabel: sentiment.overallScore > 15 ? 'positive' : (sentiment.overallScore < -15 ? 'negative' : 'neutral'),
              topPositiveKeywords: sentiment.audienceQuestions.slice(0, 5),
              topNegativeKeywords: sentiment.painPointSamples.slice(0, 5),
              profileId: profile.id,
              competitorId: competitor.id,
              companyId,
            },
          });
        }
        persisted = true;
      } catch (persistErr) {
        console.warn('[CompetitorIntel] YT persist warning:', persistErr.message);
      }
    }

    return {
      success: true,
      status: 'SYNCED',
      source: `youtube_data_api_v3 (${auth.source})`,
      persisted,
      channel: {
        channelId: chItem.id,
        title: chItem.snippet?.title || '',
        handle: `@${handleClean}`,
        description: String(chItem.snippet?.description || '').slice(0, 300),
        subscribersCount: subscribers,
        totalViews,
        videoCount,
        avgViewsPerRecentVideo: avgViews,
        channelUrl: `https://www.youtube.com/channel/${chItem.id}`,
      },
      videos,
      commentInsights: sentiment,
      sampleComments: audienceComments.slice(0, 15),
      syncedAt: new Date().toISOString(),
    };
  } catch (err) {
    const gErr = err.response?.data?.error;
    const statusCode = gErr?.code || err.response?.status || null;
    const errMsg = gErr?.message || err.message || 'فشل الاستعلام من YouTube Data API v3';
    if (statusCode === 401 || /invalid authentication credentials|invalid_grant|unauthenticated/i.test(errMsg)) {
      return {
        success: true,
        status: 'YOUTUBE_REAUTH_REQUIRED',
        source: `youtube_data_api_v3 (${auth.source})`,
        channelRef: ref.channelId || `@${ref.handle}`,
        metaError: errMsg,
        message: 'جلسة ربط يوتيوب منتهية الصلاحية وتحتاج إعادة ربط من صفحة يوتيوب، أو يمكنك إضافة مفتاح YouTube Data API v3 مجاني في صفحة إعدادات رادار المنافسين (BYOK).',
      };
    }
    return {
      success: false,
      status: 'YOUTUBE_API_ERROR',
      error: errMsg,
      errorCode: statusCode,
    };
  }
}

/**
 * Unified Panoramata-style timeline for one competitor: page/price diffs + ads + social posts + reports.
 */
async function getCompetitorTimeline(companyId, competitorId, { limit = 40 } = {}) {
  const prisma = getPrisma();
  const competitor = await prisma.competitor.findFirst({
    where: { id: competitorId, companyId },
    include: {
      ads: { orderBy: { lastSeen: 'desc' }, take: 15 },
      reports: { orderBy: { generatedAt: 'desc' }, take: 5 },
      socialProfiles: {
        include: {
          socialPosts: { orderBy: { publishedAt: 'desc' }, take: 10 },
        },
      },
    },
  });
  if (!competitor) return null;

  const events = [];
  const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
  const changes = Array.isArray(meta.changes) ? meta.changes : [];

  for (const chg of changes.slice(0, 30)) {
    events.push({
      id: chg.id || `chg-${events.length}`,
      category: chg.type === 'PRICE_CHANGE' ? 'price' : 'page_change',
      type: chg.type || 'PAGE_CHANGE',
      channel: 'website',
      title: chg.title || 'تغيير في صفحة المنافس',
      description: chg.description || '',
      severity: chg.severity || 'medium',
      diff: chg.diff || null,
      occurredAt: chg.detectedAt || competitor.updatedAt,
    });
  }

  for (const ad of competitor.ads || []) {
    events.push({
      id: `ad-${ad.id}`,
      category: 'ad',
      type: 'AD_SEEN',
      channel: ad.platform || 'facebook',
      title: ad.headline || `إعلان على ${ad.platform || 'Meta'}`,
      description: String(ad.copy || '').slice(0, 220),
      severity: 'info',
      url: ad.destinationUrl || ad.creativeUrl || null,
      occurredAt: ad.lastSeen || ad.createdAt,
    });
  }

  for (const prof of competitor.socialProfiles || []) {
    for (const post of prof.socialPosts || []) {
      events.push({
        id: `post-${post.id}`,
        category: 'social',
        type: `${String(prof.platform || 'social').toUpperCase()}_POST`,
        channel: prof.platform,
        title: String(post.content || post.caption || `منشور على ${prof.platform}`).slice(0, 120),
        description: `إعجابات: ${post.likesCount || 0} · تعليقات: ${post.commentsCount || 0}${post.viewsCount ? ` · مشاهدات: ${post.viewsCount}` : ''}`,
        severity: 'info',
        url: post.permalink || null,
        occurredAt: post.publishedAt || post.scrapedAt,
      });
    }
  }

  for (const rep of competitor.reports || []) {
    events.push({
      id: `rep-${rep.id}`,
      category: 'report',
      type: 'REPORT_GENERATED',
      channel: 'maxp',
      title: rep.title || 'تقرير تحليل منافس',
      description: String(rep.summary || '').slice(0, 200),
      severity: 'info',
      occurredAt: rep.generatedAt,
    });
  }

  events.sort((a, b) => new Date(b.occurredAt || 0).getTime() - new Date(a.occurredAt || 0).getTime());

  return {
    competitorId: competitor.id,
    competitorName: competitor.name,
    url: competitor.url,
    lastSnapshotAt: meta.pageSnapshot?.lastCheckedAt || meta.pageSnapshot?.capturedAt || null,
    techStack: Array.isArray(meta.tech) ? meta.tech : [],
    totalEvents: events.length,
    events: events.slice(0, Math.min(Math.max(Number(limit) || 40, 1), 100)),
  };
}

/**
 * Unwrap Meta tracking redirects (l.facebook.com/l.php?u=...) to reveal the real landing page URL.
 */
function unwrapTrackingUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const parsed = new URL(s);
    const host = parsed.hostname.toLowerCase();
    if (host === 'l.facebook.com' || host === 'lm.facebook.com' || host === 'l.instagram.com') {
      const target = parsed.searchParams.get('u');
      if (target && /^https?:\/\//i.test(target)) {
        return target;
      }
    }
    return s;
  } catch {
    return s;
  }
}

function classifyAdAngle(text) {
  const low = String(text || '').toLowerCase();
  if (/خصم|تخفيض|عرض|وفر|وفّر|مجانا|مجاناً|free|off|%|discount|sale|offer|bundle/.test(low)) return 'offer_discount';
  if (/حصة تجريبية|تجربة مجانية|احجز|سجل|trial|demo|book now|free session/.test(low)) return 'free_trial_lead';
  if (/شهادة|معتمد|iso|stem|خريج|طالب|تقييم|ثقة|certified|accredited|reviews|trusted/.test(low)) return 'social_proof_authority';
  if (/مشكلة|تعب|ضاع|خسارة|ملل|موبايل|ألعاب|بدل|مقارنة|struggling|tired|stop/.test(low)) return 'pain_point';
  if (/قبل ما|لفترة محدودة|آخر|مقاعد محدودة|limited|hurry|last chance/.test(low)) return 'urgency_scarcity';
  return 'value_proposition';
}

function extractHookLine(headline, copy) {
  const firstCopyLine = String(copy || '')
    .split(/\r?\n|(?<=[\.!\؟\?])\s+/)
    .map((l) => l.trim())
    .find((l) => l.length >= 6);
  const candidate = String(headline || firstCopyLine || '').trim();
  return candidate.slice(0, 140);
}

function computeDaysActive(firstSeen, lastSeen, startedAt) {
  const start = startedAt ? new Date(startedAt) : (firstSeen ? new Date(firstSeen) : new Date());
  const end = lastSeen ? new Date(lastSeen) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
}

/**
 * Foreplay-style Swipe File ingest: saves captured ad from UI / Chrome Extension / Agent Desktop,
 * mirrors creative media locally before CDN links expire, unwraps destination URLs, and tracks longevity.
 */
async function ingestSwipeAd(companyId, payload = {}) {
  const prisma = getPrisma();
  const CompetitorCreativeService = require('./competitorCreativeService');

  let competitor = null;
  if (payload.competitorId) {
    competitor = await prisma.competitor.findFirst({
      where: { id: payload.competitorId, companyId },
    });
  }
  const compName = String(payload.competitorName || payload.pageName || '').trim();
  if (!competitor && compName) {
    competitor = await prisma.competitor.findFirst({
      where: { companyId, name: { equals: compName, mode: 'insensitive' } },
    });
    if (!competitor) {
      const slugBase = compName.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '') || 'competitor';
      const slug = `${slugBase.slice(0, 40)}-${Date.now().toString(36)}`;
      competitor = await prisma.competitor.create({
        data: {
          companyId,
          name: compName.slice(0, 120),
          slug,
          url: unwrapTrackingUrl(payload.destinationUrl || payload.landingUrl || null),
          platform: String(payload.platform || 'facebook').toLowerCase(),
          status: 'FOLLOWING',
        },
      });
    }
  }
  if (!competitor) {
    return { success: false, error: 'يرجى تحديد competitorId أو اسم المنافس (competitorName / pageName).' };
  }

  const platform = String(payload.platform || 'facebook').toLowerCase();
  const headline = String(payload.headline || '').trim().slice(0, 240) || null;
  const copy = String(payload.copy || payload.body || '').trim().slice(0, 2000) || null;
  const cta = String(payload.cta || '').trim().slice(0, 80) || null;
  const adId = String(payload.adId || payload.libraryId || '').trim().slice(0, 120) || null;
  const destinationUrl = unwrapTrackingUrl(payload.destinationUrl || payload.landingUrl || payload.snapshotUrl || null);
  const rawCreativeUrl = String(payload.creativeUrl || payload.imageUrl || payload.thumbnailUrl || '').trim() || null;
  const format = String(payload.format || (payload.videoUrl ? 'video' : 'image')).toLowerCase();
  const status = String(payload.status || 'active').toLowerCase();
  const startedAt = payload.startedAt ? new Date(payload.startedAt) : null;
  const validStart = startedAt && !Number.isNaN(startedAt.getTime()) ? startedAt : new Date();

  if (!headline && !copy && !rawCreativeUrl && !destinationUrl) {
    return { success: false, error: 'أدخل على الأقل نص الإعلان أو العنوان أو رابط الإعلان/الصورة.' };
  }

  // Deduplicate by adId or exact copy for this competitor
  let existing = null;
  if (adId) {
    existing = await prisma.competitorAd.findFirst({
      where: { competitorId: competitor.id, adId },
    });
  }
  if (!existing && copy) {
    existing = await prisma.competitorAd.findFirst({
      where: { competitorId: competitor.id, copy },
    });
  }

  const hook = extractHookLine(headline, copy);
  const angle = payload.angle || classifyAdAngle(`${headline || ''} ${copy || ''}`);
  const now = new Date();

  let mirroredUrl = rawCreativeUrl;
  try {
    mirroredUrl = await CompetitorCreativeService.processAdCreative(
      {
        id: existing?.id || adId || `swipe-${Date.now()}`,
        adId: adId || `SWIPE-${Date.now().toString(36).toUpperCase()}`,
        platform,
        headline: headline || hook || competitor.name,
        copy: copy || '',
        cta: cta || 'عرض التفاصيل',
        status,
        creativeUrl: rawCreativeUrl,
      },
      competitor.name
    );
  } catch {
    // keep raw url or null if mirror fails
  }

  const prevMeta = (existing?.metadata && typeof existing.metadata === 'object') ? existing.metadata : {};
  const firstSeenDate = existing?.firstSeen || validStart;
  const daysActive = computeDaysActive(firstSeenDate, now, validStart);

  const mergedMeta = {
    ...prevMeta,
    source: payload.source || 'swipe_ingest',
    hook,
    angle,
    format,
    originalCreativeUrl: rawCreativeUrl || prevMeta.originalCreativeUrl || null,
    videoUrl: payload.videoUrl || prevMeta.videoUrl || null,
    snapshotUrl: payload.snapshotUrl || prevMeta.snapshotUrl || null,
    startedAt: validStart.toISOString(),
    daysActive,
    tags: Array.isArray(payload.tags) ? payload.tags.slice(0, 10) : (prevMeta.tags || []),
    notes: payload.notes ? String(payload.notes).slice(0, 500) : (prevMeta.notes || null),
  };

  let savedAd;
  if (existing) {
    savedAd = await prisma.competitorAd.update({
      where: { id: existing.id },
      data: {
        headline: headline || existing.headline,
        copy: copy || existing.copy,
        cta: cta || existing.cta,
        destinationUrl: destinationUrl || existing.destinationUrl,
        creativeUrl: mirroredUrl || existing.creativeUrl,
        status,
        lastSeen: now,
        metadata: mergedMeta,
      },
    });
  } else {
    savedAd = await prisma.competitorAd.create({
      data: {
        competitorId: competitor.id,
        platform,
        adId,
        headline,
        copy,
        cta,
        destinationUrl,
        creativeUrl: mirroredUrl,
        status,
        firstSeen: firstSeenDate,
        lastSeen: now,
        metadata: mergedMeta,
      },
    });
  }

  return {
    success: true,
    created: !existing,
    competitorId: competitor.id,
    competitorName: competitor.name,
    ad: {
      ...savedAd,
      daysActive,
      isWinningCandidate: daysActive >= 14,
      hook,
      angle,
      format,
    },
  };
}

/**
 * List Swipe File ads for a company or specific competitor, enriched with longevity (daysActive) and Hooks.
 */
async function listSwipeFile(companyId, { competitorId = null, platform = null, winningOnly = false, limit = 50 } = {}) {
  const prisma = getPrisma();
  const where = {
    competitor: { companyId },
  };
  if (competitorId) where.competitorId = competitorId;
  if (platform) where.platform = String(platform).toLowerCase();

  const rows = await prisma.competitorAd.findMany({
    where,
    include: { competitor: { select: { id: true, name: true, url: true } } },
    orderBy: { lastSeen: 'desc' },
    take: Math.min(Math.max(Number(limit) || 50, 1), 100),
  });

  // Count active variants sharing same normalized hook
  const hookCounts = {};
  for (const r of rows) {
    const meta = (r.metadata && typeof r.metadata === 'object') ? r.metadata : {};
    const hk = (meta.hook || extractHookLine(r.headline, r.copy)).toLowerCase().slice(0, 60);
    if (hk) hookCounts[hk] = (hookCounts[hk] || 0) + 1;
  }

  const enriched = rows.map((r) => {
    const meta = (r.metadata && typeof r.metadata === 'object') ? r.metadata : {};
    const daysActive = computeDaysActive(r.firstSeen, r.lastSeen, meta.startedAt);
    const hook = meta.hook || extractHookLine(r.headline, r.copy);
    const angle = meta.angle || classifyAdAngle(`${r.headline || ''} ${r.copy || ''}`);
    const variantCount = hook ? (hookCounts[hook.toLowerCase().slice(0, 60)] || 1) : 1;
    const isWinningCandidate = daysActive >= 14 || variantCount >= 2;
    return {
      id: r.id,
      competitorId: r.competitorId,
      competitorName: r.competitor?.name || '',
      platform: r.platform || 'facebook',
      adId: r.adId,
      headline: r.headline,
      copy: r.copy,
      cta: r.cta,
      creativeUrl: r.creativeUrl,
      destinationUrl: r.destinationUrl,
      status: r.status || 'active',
      firstSeen: r.firstSeen,
      lastSeen: r.lastSeen,
      daysActive,
      variantCount,
      isWinningCandidate,
      hook,
      angle,
      format: meta.format || 'image',
      snapshotUrl: meta.snapshotUrl || null,
      videoUrl: meta.videoUrl || null,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
    };
  });

  return winningOnly ? enriched.filter((a) => a.isWinningCandidate) : enriched;
}

/**
 * Analyze all saved/swiped creatives for a competitor to surface winning patterns, Hooks, Angles, and a Counter-Ad Brief.
 */
async function analyzeCompetitorAds(companyId, competitorId) {
  const prisma = getPrisma();
  const competitor = await prisma.competitor.findFirst({
    where: { id: competitorId, companyId },
    select: { id: true, name: true, url: true },
  });
  if (!competitor) return null;

  const ads = await listSwipeFile(companyId, { competitorId, limit: 60 });
  const angleCounts = {};
  const ctaCounts = {};
  const platformCounts = {};
  const landingPages = new Set();

  for (const ad of ads) {
    angleCounts[ad.angle] = (angleCounts[ad.angle] || 0) + 1;
    if (ad.cta) ctaCounts[ad.cta] = (ctaCounts[ad.cta] || 0) + 1;
    platformCounts[ad.platform] = (platformCounts[ad.platform] || 0) + 1;
    if (ad.destinationUrl) landingPages.add(ad.destinationUrl);
  }

  const winningAds = ads
    .filter((a) => a.isWinningCandidate)
    .sort((a, b) => b.daysActive - a.daysActive)
    .slice(0, 8);

  const topHooks = ads
    .filter((a) => a.hook)
    .sort((a, b) => b.daysActive - a.daysActive)
    .slice(0, 8)
    .map((a) => ({
      hook: a.hook,
      angle: a.angle,
      platform: a.platform,
      daysActive: a.daysActive,
      isWinningCandidate: a.isWinningCandidate,
    }));

  const dominantAngle = Object.entries(angleCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const metaAdLibraryUrl = `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=EG&q=${encodeURIComponent(competitor.name)}`;

  return {
    competitorId: competitor.id,
    competitorName: competitor.name,
    totalAds: ads.length,
    activeAdsCount: ads.filter((a) => a.status === 'active').length,
    winningCandidatesCount: winningAds.length,
    dominantAngle,
    angleBreakdown: angleCounts,
    ctaBreakdown: ctaCounts,
    platformBreakdown: platformCounts,
    landingPages: Array.from(landingPages).slice(0, 10),
    topHooks,
    winningAds: winningAds.map((a) => ({
      id: a.id,
      platform: a.platform,
      headline: a.headline,
      hook: a.hook,
      angle: a.angle,
      cta: a.cta,
      daysActive: a.daysActive,
      variantCount: a.variantCount,
      creativeUrl: a.creativeUrl,
      destinationUrl: a.destinationUrl,
    })),
    metaAdLibraryUrl,
    message: ads.length === 0
      ? 'لا توجد إعلانات مؤرشفة لهذا المنافس في Swipe File بعد. التقط إعلاناته بنقرة من إضافة MaxP أو من تبويب تحليل الإعلانات لتفعيل تحليل الـ Hooks والإعلانات الرابحة.'
      : null,
  };
}

/**
 * Ingest rendered page text captured directly from the merchant's browser (Egyptian IP) to bypass Geo-IP restrictions.
 */
async function ingestCapturedPage(companyId, competitorId, { url = null, title = '', text = '', source = 'browser_extension' } = {}) {
  const prisma = getPrisma();
  const competitor = await prisma.competitor.findFirst({
    where: { id: competitorId, companyId },
  });
  if (!competitor) return null;

  const cleanText = String(text || '').trim();
  if (cleanText.length < 40) {
    return { success: false, error: 'نص الصفحة الملتقط قصير جداً.' };
  }

  const crypto = require('crypto');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 12 && l.length <= 260)
    .slice(0, 120);
  const hash = crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
  const nowIso = new Date().toISOString();

  const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? { ...competitor.metadata } : {};
  const prevSnap = (meta.pageSnapshot && typeof meta.pageSnapshot === 'object') ? meta.pageSnapshot : null;
  const existingChanges = Array.isArray(meta.changes) ? meta.changes : [];

  const nextSnap = {
    url: url || competitor.url || '',
    hash,
    title: String(title || '').slice(0, 160),
    capturedAt: nowIso,
    lastCheckedAt: nowIso,
    capturedVia: source,
    lines,
  };

  let changed = false;
  if (prevSnap && prevSnap.hash && prevSnap.hash !== hash) {
    const prevSet = new Set(Array.isArray(prevSnap.lines) ? prevSnap.lines : []);
    const addedLines = lines.filter((l) => !prevSet.has(l)).slice(0, 10);
    if (addedLines.length > 0) {
      changed = true;
      meta.changes = [
        {
          id: `chg-${Date.now()}-${hash.slice(0, 5)}`,
          type: 'PAGE_CHANGE',
          title: `تحديث ملتقط من متصفح التاجر لصفحة ${competitor.name}`,
          description: addedLines.slice(0, 3).join(' | ').slice(0, 260),
          diff: { url: nextSnap.url, previousHash: prevSnap.hash, currentHash: hash, addedLines },
          severity: 'medium',
          detectedAt: nowIso,
        },
        ...existingChanges,
      ].slice(0, 100);
      meta.last_change_detected = nowIso;
    }
  }

  meta.pageSnapshot = nextSnap;
  await prisma.competitor.update({
    where: { id: competitor.id },
    data: { metadata: meta },
  });

  return {
    success: true,
    competitorId: competitor.id,
    competitorName: competitor.name,
    status: prevSnap ? (changed ? 'CHANGED' : 'UNCHANGED') : 'BASELINE_SAVED',
    changed,
    linesCaptured: lines.length,
    capturedAt: nowIso,
  };
}

/**
 * Check a competitor's Google Maps rating, review count, and customer pain points.
 * Pluggable chain: Google Places API (New) [BYOK/Platform] -> Serper Maps [BYOK/Platform] -> direct Maps link.
 * Strictly complies with Google Maps ToS: raw review texts are analyzed on the fly and NEVER persisted in DB.
 */
async function checkGoogleMapsCompetitor(companyId, { competitorId = null, query = null, location = null } = {}) {
  const prisma = getPrisma();
  let competitor = null;
  if (competitorId) {
    competitor = await prisma.competitor.findFirst({
      where: { id: competitorId, companyId },
      select: { id: true, name: true, city: true, country: true, location: true, url: true },
    });
    if (!competitor) return { success: false, status: 'COMPETITOR_NOT_FOUND', error: 'المنافس غير موجود' };
  }

  const stripBidi = (v) => String(v || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const searchName = stripBidi(query || competitor?.name || '');
  const locText = stripBidi(location || competitor?.location || competitor?.city || 'مصر');
  if (!searchName) {
    return { success: false, status: 'QUERY_REQUIRED', error: 'يرجى تحديد اسم المنافس أو competitorId.' };
  }

  const fullQuery = locText && !searchName.toLowerCase().includes(locText.toLowerCase())
    ? `${searchName} ${locText}`
    : searchName;
  const googleMapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullQuery)}`;

  // 1. Official Google Places API (New) — BYOK or Platform key
  const placesKey = (await resolveCompanySecretKey(companyId, 'googlePlacesApiKey'))
    || String(process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim()
    || null;

  if (placesKey) {
    try {
      const resp = await axios.post(
        'https://places.googleapis.com/v1/places:searchText',
        { textQuery: fullQuery, languageCode: 'ar', maxResultCount: 1 },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': placesKey,
            'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.websiteUri,places.googleMapsUri,places.nationalPhoneNumber,places.reviews',
          },
          timeout: 15000,
        }
      );
      const place = (resp.data?.places || [])[0];
      if (!place) {
        return {
          success: true,
          status: 'PLACE_NOT_FOUND',
          source: 'google_places_api_new',
          query: fullQuery,
          googleMapsSearchUrl,
          message: `لم يتم العثور على نشاط مطابق لـ "${fullQuery}" على خرائط جوجل.`,
        };
      }

      // Analyze reviews ephemerally (no raw text persisted in DB per Google Places ToS)
      const rawReviews = Array.isArray(place.reviews) ? place.reviews : [];
      const reviewTexts = rawReviews.map((rv) => ({
        text: rv.text?.text || rv.originalText?.text || '',
        rating: rv.rating,
      }));
      const reviewInsights = summarizeCommentsSentiment(reviewTexts);

      let persisted = false;
      if (competitor && place.id && prisma.competitorGoogleBusiness?.upsert) {
        try {
          await prisma.competitorGoogleBusiness.upsert({
            where: { competitorId_placeId: { competitorId: competitor.id, placeId: place.id } },
            create: {
              companyId,
              competitorId: competitor.id,
              placeId: place.id,
              googleMapsUrl: place.googleMapsUri || googleMapsSearchUrl,
              address: place.formattedAddress || null,
              phone: place.nationalPhoneNumber || null,
              website: place.websiteUri || null,
              rating: place.rating != null ? Number(place.rating) : null,
              reviewsCount: Number(place.userRatingCount || 0),
              lastScrapedAt: new Date(),
              metadata: { source: 'google_places_api_new', aggregateScore: reviewInsights.overallScore },
            },
            update: {
              googleMapsUrl: place.googleMapsUri || googleMapsSearchUrl,
              address: place.formattedAddress || null,
              phone: place.nationalPhoneNumber || null,
              website: place.websiteUri || null,
              rating: place.rating != null ? Number(place.rating) : null,
              reviewsCount: Number(place.userRatingCount || 0),
              lastScrapedAt: new Date(),
              metadata: { source: 'google_places_api_new', aggregateScore: reviewInsights.overallScore },
            },
          });
          persisted = true;
        } catch {
          // non-blocking
        }
      }

      return {
        success: true,
        status: 'SYNCED',
        source: 'google_places_api_new',
        persisted,
        place: {
          placeId: place.id,
          name: place.displayName?.text || searchName,
          address: place.formattedAddress || null,
          phone: place.nationalPhoneNumber || null,
          website: place.websiteUri || null,
          rating: place.rating ?? null,
          reviewsCount: Number(place.userRatingCount || 0),
          googleMapsUrl: place.googleMapsUri || googleMapsSearchUrl,
        },
        reviewInsights,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      const gMsg = err.response?.data?.error?.message || err.message;
      return {
        success: false,
        status: 'GOOGLE_PLACES_ERROR',
        error: gMsg,
        googleMapsSearchUrl,
      };
    }
  }

  // 2. Fallback: Serper Maps (BYOK or Platform env)
  const serperKey = (await resolveCompanySecretKey(companyId, 'serperApiKey'))
    || String(process.env.SERPER_API_KEY || '').trim()
    || null;
  if (serperKey) {
    try {
      const resp = await axios.post(
        'https://google.serper.dev/maps',
        { q: fullQuery, gl: 'eg', hl: 'ar' },
        { headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' }, timeout: 10000 }
      );
      const p = (resp.data?.places || [])[0];
      if (p) {
        return {
          success: true,
          status: 'SYNCED',
          source: 'serper_maps',
          place: {
            placeId: p.cid || null,
            name: p.title || searchName,
            address: p.address || null,
            phone: p.phoneNumber || null,
            website: p.website || null,
            rating: p.rating ?? null,
            reviewsCount: Number(p.ratingCount || 0),
            category: p.category || null,
            googleMapsUrl: p.cid ? `https://www.google.com/maps?cid=${p.cid}` : googleMapsSearchUrl,
          },
          checkedAt: new Date().toISOString(),
        };
      }
    } catch {
      // fall through
    }
  }

  // 3. Honest key-required fallback with direct Maps link
  return {
    success: true,
    status: 'GOOGLE_MAPS_KEY_REQUIRED',
    source: 'google_maps_direct_link',
    query: fullQuery,
    googleMapsSearchUrl,
    message: 'لفحص تقييمات ومراجعات خرائط جوجل تلقائياً، أضف مفتاح Google Places API (1,000 طلب مجاني شهرياً) أو Serper API في صفحة إعدادات رادار المنافسين (BYOK)، أو افتح الرابط المباشر أدناه.',
  };
}

module.exports = {
  DEFAULT_RADAR_SETTINGS,
  getRadarSettings,
  saveRadarSettings,
  resolveCompanySecretKey,
  syncInstagramCompetitor,
  syncYouTubeCompetitor,
  getCompetitorTimeline,
  summarizeCommentsSentiment,
  unwrapTrackingUrl,
  ingestSwipeAd,
  listSwipeFile,
  analyzeCompetitorAds,
  ingestCapturedPage,
  checkGoogleMapsCompetitor,
};
