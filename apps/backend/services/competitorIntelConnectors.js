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

  // 2. Company connected YouTube OAuth account (already has youtube.readonly!)
  try {
    const account = await youtubeOAuthService.getAccount(companyId);
    if (account?.accessToken) {
      return { type: 'oauth', value: account.accessToken, source: 'company_youtube_oauth' };
    }
  } catch {
    // continue to platform key
  }

  // 3. Platform YouTube / Google Data API key
  const envKey = String(process.env.YOUTUBE_API_KEY || process.env.GOOGLE_YOUTUBE_API_KEY || '').trim();
  if (envKey) return { type: 'apiKey', value: envKey, source: 'platform_key' };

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
    return {
      success: false,
      status: 'YOUTUBE_API_ERROR',
      error: gErr?.message || err.message || 'فشل الاستعلام من YouTube Data API v3',
      errorCode: gErr?.code || err.response?.status || null,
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

module.exports = {
  DEFAULT_RADAR_SETTINGS,
  getRadarSettings,
  saveRadarSettings,
  resolveCompanySecretKey,
  syncInstagramCompetitor,
  syncYouTubeCompetitor,
  getCompetitorTimeline,
  summarizeCommentsSentiment,
};
