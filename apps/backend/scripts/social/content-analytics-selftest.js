/**
 * Content Results Analytics — self-test without a database or external network.
 * Run: node scripts/social/content-analytics-selftest.js
 */

const assert = require('assert');
const path = require('path');
const Module = require('module');

process.env.YOUTUBE_MOCK = '1';

const BACKEND = path.join(__dirname, '..', '..');

let passed = 0;
let failed = 0;

function check(label, cond) {
  if (cond) {
    console.log(`  PASS  ${label}`);
    passed += 1;
  } else {
    console.error(`  FAIL  ${label}`);
    failed += 1;
  }
}

const now = new Date();
const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000);
const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);

const mockStore = {
  facebookPage: [
    {
      id: 'fb_row_1',
      companyId: 'comp_1',
      pageId: 'pg_100',
      pageName: 'Sofy Official',
      pageAccessToken: 'fb_page_tok',
      instagramAccountId: 'ig_200',
      instagramAccountName: 'sofy.eg',
      status: 'connected',
      connectedAt: yesterday,
    },
  ],
  youTubeAccount: [
    {
      id: 'yt_acc_1',
      companyId: 'comp_1',
      channelId: 'UC_MOCK_1',
      channelTitle: 'Sofy Channel',
      accessToken: 'yt_tok_1',
      tokenExpiresAt: new Date(Date.now() + 3600 * 1000),
      status: 'connected',
    },
  ],
  youTubeVideo: [
    {
      id: 'yt_vid_row_1',
      companyId: 'comp_1',
      accountId: 'yt_acc_1',
      youtubeVideoId: 'mockVid_1',
      title: 'مراجعة الكوتشي الجديد',
      description: 'فيديو مراجعة',
      status: 'PUBLISHED',
      publishedAt: yesterday,
    },
  ],
  tikTokAccount: [
    {
      id: 'tt_acc_1',
      companyId: 'comp_1',
      openId: 'tt_open_1',
      displayName: 'sofy_tiktok',
      accessToken: 'tt_tok_1',
      tokenExpiresAt: new Date(Date.now() + 3600 * 1000),
      status: 'connected',
    },
  ],
  socialPost: [
    {
      id: 'sp_1',
      companyId: 'comp_1',
      body: 'إطلاق كولكشن الصيف 🔥',
      linkUrl: null,
      mediaUrls: ['/uploads/summer.jpg'],
      status: 'PUBLISHED',
      scheduledAt: null,
      publishedAt: twoHoursAgo,
      createdAt: twoHoursAgo,
    },
    {
      id: 'sp_2',
      companyId: 'comp_1',
      body: 'فيديو التجربة العملية',
      linkUrl: null,
      mediaUrls: ['/uploads/demo.mp4'],
      status: 'PUBLISHED',
      scheduledAt: null,
      publishedAt: yesterday,
      createdAt: yesterday,
    },
    {
      id: 'sp_3',
      companyId: 'comp_1',
      body: 'منشور فاشل',
      linkUrl: null,
      mediaUrls: [],
      status: 'FAILED',
      scheduledAt: null,
      publishedAt: null,
      createdAt: yesterday,
    },
  ],
  socialPostTarget: [
    {
      id: 'spt_1',
      postId: 'sp_1',
      companyId: 'comp_1',
      platform: 'FACEBOOK',
      targetRef: 'pg_100',
      targetName: 'Sofy Official',
      status: 'PUBLISHED',
      externalId: 'fb_post_1',
      permalink: 'https://www.facebook.com/fb_post_1',
      publishedAt: twoHoursAgo,
      createdAt: twoHoursAgo,
    },
    {
      id: 'spt_2',
      postId: 'sp_1',
      companyId: 'comp_1',
      platform: 'INSTAGRAM',
      targetRef: 'ig_200',
      targetName: 'sofy.eg',
      status: 'PUBLISHED',
      externalId: 'ig_media_1',
      permalink: 'https://www.instagram.com/p/ig_media_1',
      publishedAt: twoHoursAgo,
      createdAt: twoHoursAgo,
    },
    {
      id: 'spt_3',
      postId: 'sp_2',
      companyId: 'comp_1',
      platform: 'YOUTUBE',
      targetRef: 'UC_MOCK_1',
      targetName: 'Sofy Channel',
      status: 'PUBLISHED',
      externalId: 'mockVid_1',
      permalink: 'https://youtu.be/mockVid_1',
      publishedAt: yesterday,
      createdAt: yesterday,
    },
  ],
  socialAutomation: [
    { id: 'auto_1', companyId: 'comp_1', name: 'رد السعر', isActive: true, matchType: 'contains', createdAt: yesterday },
  ],
  socialAutomationRun: [
    { id: 'run_1', automationId: 'auto_1', companyId: 'comp_1', status: 'SENT', matchedKeyword: 'السعر', reason: null, createdAt: twoHoursAgo },
    { id: 'run_2', automationId: 'auto_1', companyId: 'comp_1', status: 'SENT', matchedKeyword: 'بكام', reason: null, createdAt: twoHoursAgo },
    { id: 'run_3', automationId: 'auto_1', companyId: 'comp_1', status: 'SKIPPED', matchedKeyword: 'السعر', reason: 'تم الرد على نفس الشخص خلال 24 ساعة', createdAt: twoHoursAgo },
  ],
  socialAutomationOptOutCount: 2,
};

const mockPrisma = {
  facebookPage: {
    findMany: async ({ where }) => mockStore.facebookPage.filter((r) => r.companyId === where.companyId && (!where.status || r.status === where.status)),
    findFirst: async ({ where }) => mockStore.facebookPage.find((r) => r.companyId === where.companyId && (!where.pageId || r.pageId === where.pageId)) || null,
  },
  youTubeAccount: {
    findFirst: async ({ where }) => mockStore.youTubeAccount.find((r) => r.companyId === where.companyId) || null,
    findMany: async ({ where }) => mockStore.youTubeAccount.filter((r) => r.companyId === where.companyId),
  },
  youTubeVideo: {
    findMany: async ({ where }) => mockStore.youTubeVideo.filter((r) => r.companyId === where.companyId && r.status === where.status),
  },
  tikTokAccount: {
    findFirst: async ({ where }) => mockStore.tikTokAccount.find((r) => r.companyId === where.companyId) || null,
    findMany: async ({ where }) => mockStore.tikTokAccount.filter((r) => r.companyId === where.companyId),
  },
  socialPost: {
    findMany: async ({ where }) => {
      return mockStore.socialPost
        .filter((p) => p.companyId === where.companyId && (!where.status?.in || where.status.in.includes(p.status)))
        .map((p) => ({
          ...p,
          targets: mockStore.socialPostTarget.filter((t) => t.postId === p.id),
        }));
    },
    findFirst: async ({ where }) => {
      const p = mockStore.socialPost.find((x) => x.id === where.id && x.companyId === where.companyId);
      if (!p) return null;
      return { ...p, targets: mockStore.socialPostTarget.filter((t) => t.postId === p.id) };
    },
  },
  socialPostTarget: {
    findMany: async ({ where }) => {
      return mockStore.socialPostTarget
        .filter((t) => t.companyId === where.companyId && (!where.status || t.status === where.status) && (!where.platform || t.platform === where.platform))
        .map((t) => ({
          ...t,
          post: mockStore.socialPost.find((p) => p.id === t.postId) || null,
        }));
    },
  },
  socialAutomation: {
    findMany: async ({ where }) => mockStore.socialAutomation.filter((r) => r.companyId === where.companyId),
  },
  socialAutomationRun: {
    findMany: async ({ where }) => mockStore.socialAutomationRun.filter((r) => r.companyId === where.companyId),
  },
  socialAutomationOptOut: {
    count: async () => mockStore.socialAutomationOptOutCount,
  },
};

let tiktokFailAnalytics = false;

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  const resolved = request.startsWith('.') ? path.resolve(path.dirname(parent.filename), request) : request;
  if (resolved.endsWith(path.join('services', 'sharedDatabase'))) {
    return { getSharedPrismaClient: () => mockPrisma };
  }
  if (resolved.endsWith(path.join('services', 'social', 'adapters')) || resolved.endsWith(path.join('services', 'social', 'adapters', 'index'))) {
    return { getAdapter: () => null };
  }
  if (resolved.endsWith(path.join('services', 'facebookSystemUserTokenService'))) {
    return { resolveSystemUserPageToken: async () => 'sys_fb_tok' };
  }
  if (resolved.endsWith(path.join('services', 'instagramGraphService'))) {
    return {
      NO_ACCOUNT_MESSAGE: 'لا يوجد حساب إنستجرام',
      resolveInstagramTarget: async () => ({
        igId: 'ig_200',
        igUsername: 'sofy.eg',
        page: { pageName: 'Sofy Official' },
        pageAccessToken: 'fb_page_tok',
      }),
      listMedia: async () => ({
        data: [
          {
            id: 'ig_media_1',
            caption: 'ريلز العرض الجديد 🔥',
            media_type: 'REELS',
            permalink: 'https://www.instagram.com/p/ig_media_1',
            timestamp: twoHoursAgo.toISOString(),
            like_count: 180,
            comments_count: 24,
          },
        ],
      }),
      getMediaInsights: async () => ({ impressions: 2400, reach: 1900, engagement: 220, saved: 16 }),
      listComments: async () => ({
        comments: [{ id: 'ig_c1', username: 'ahmed', text: 'السعر كام؟', like_count: 2, timestamp: twoHoursAgo.toISOString() }],
      }),
    };
  }
  if (resolved.endsWith(path.join('services', 'tiktok', 'tiktokOAuthService'))) {
    return {
      getAccount: async (cid) => mockStore.tikTokAccount.find((a) => a.companyId === cid) || null,
      getValidAccessToken: async () => 'tt_tok_1',
      getSettings: async () => null,
      extractApiError: (p, fallback) => ({ code: p?.error?.code || 'ERR', message: p?.error?.message || fallback }),
      tiktokApi: async ({ url, params }) => {
        if (url === '/v2/user/info/') {
          return {
            data: {
              user: {
                open_id: 'tt_open_1',
                display_name: 'sofy_tiktok',
                follower_count: 5200,
                likes_count: 19400,
                video_count: 14,
              },
            },
          };
        }
        if (url === '/v2/video/list/') {
          if (tiktokFailAnalytics && String(params?.fields || '').includes('view_count')) {
            const err = new Error('scope missing');
            err.message = 'scope video.list unauthorized';
            throw err;
          }
          return {
            data: {
              videos: [
                {
                  id: 'tt_vid_1',
                  title: 'ترند الكوتشي',
                  duration: 28,
                  create_time: Math.floor(twoHoursAgo.getTime() / 1000),
                  share_url: 'https://www.tiktok.com/@sofy/video/tt_vid_1',
                  view_count: 8500,
                  like_count: 420,
                  comment_count: 35,
                  share_count: 25,
                },
              ],
            },
          };
        }
        return { data: {} };
      },
    };
  }
  if (request === 'luxon') {
    return {
      DateTime: {
        now: () => ({ setZone: () => ({ startOf: () => ({ toJSDate: () => new Date() }) }) }),
      },
    };
  }
  if (resolved.endsWith(path.join('services', 'youtube', 'youtubeQuota'))) {
    return {
      getPtDayStart: () => new Date(),
      getNextPtReset: () => new Date(Date.now() + 86400000),
      getPlatformUploadUsage: async () => ({ remaining: 100 }),
      isQuotaExceededError: () => false,
    };
  }
  if (request === 'axios') {
    return {
      get: async (url) => {
        if (url.includes('/pg_100/insights')) {
          return {
            data: {
              data: [
                { name: 'page_media_view', values: [{ value: 5000 }] },
                { name: 'page_impressions_unique', values: [{ value: 3800 }] },
                { name: 'page_post_engagements', values: [{ value: 310 }] },
                { name: 'page_follows', values: [{ value: 9400 }] },
              ],
            },
          };
        }
        if (url.includes('/pg_100/posts')) {
          return {
            data: {
              data: [
                {
                  id: 'fb_post_1',
                  message: 'إطلاق كولكشن الصيف 🔥',
                  created_time: twoHoursAgo.toISOString(),
                  permalink_url: 'https://www.facebook.com/fb_post_1',
                  full_picture: 'https://cdn.example.com/1.jpg',
                  likes: { summary: { total_count: 95 } },
                  comments: { summary: { total_count: 18 } },
                  shares: { count: 12 },
                  reactions: { summary: { total_count: 105 } },
                },
              ],
            },
          };
        }
        if (url.includes('/fb_post_1/insights')) {
          return {
            data: {
              data: [
                { name: 'post_impressions', values: [{ value: 1600 }] },
                { name: 'post_impressions_unique', values: [{ value: 1200 }] },
                { name: 'post_engaged_users', values: [{ value: 135 }] },
                { name: 'post_clicks', values: [{ value: 44 }] },
              ],
            },
          };
        }
        if (url.includes('/fb_post_1/comments')) {
          return {
            data: {
              data: [{ id: 'fb_c1', from: { name: 'سارة' }, message: 'متاح مقاس 42؟', like_count: 1, created_time: twoHoursAgo.toISOString() }],
            },
          };
        }
        if (url.includes('/fb_post_1')) {
          return {
            data: {
              id: 'fb_post_1',
              likes: { summary: { total_count: 95 } },
              comments: { summary: { total_count: 18 } },
              shares: { count: 12 },
              reactions: { summary: { total_count: 105 } },
            },
          };
        }
        return { data: { id: 'pg_100', name: 'Sofy Official', followers_count: 9400 } };
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function run() {
  const youtubePublishService = require(path.join(BACKEND, 'services', 'youtube', 'youtubePublishService'));
  const tiktokDisplayService = require(path.join(BACKEND, 'services', 'tiktok', 'tiktokDisplayService'));
  const contentAnalytics = require(path.join(BACKEND, 'services', 'social', 'socialContentAnalyticsService'));

  console.log('\n=== Content Analytics Self-Test ===\n');

  console.log('[1] YouTube channel & video statistics (mock transport)');
  const yt = await youtubePublishService.getChannelAndVideoAnalytics({ companyId: 'comp_1' });
  check('YouTube connected = true', yt.connected === true);
  check('Channel subscribers parsed', yt.channel.subscriberCount === 1420);
  check('Video views = 450', yt.videos[0]?.viewCount === 450);
  check('Video likes = 32', yt.videos[0]?.likeCount === 32);
  check('Engagement rate > 0', yt.videos[0]?.engagementRatePct > 0);

  console.log('\n[2] TikTok video analytics + graceful scope fallback');
  const ttOk = await tiktokDisplayService.getVideoAnalytics({ companyId: 'comp_1' });
  check('TikTok connected & metricsAvailable', ttOk.connected === true && ttOk.metricsAvailable === true);
  check('TikTok views = 8500', ttOk.videos[0]?.viewCount === 8500);
  check('TikTok engagementTotal = 480', ttOk.videos[0]?.engagementTotal === 480);

  tiktokFailAnalytics = true;
  const ttFallback = await tiktokDisplayService.getVideoAnalytics({ companyId: 'comp_1' });
  check('TikTok fallback sets metricsAvailable = false', ttFallback.connected === true && ttFallback.metricsAvailable === false);
  check('TikTok fallback includes warning', Boolean(ttFallback.warning));
  tiktokFailAnalytics = false;

  console.log('\n[3] Unified Content Overview across all 4 platforms');
  const overview = await contentAnalytics.getOverview({ companyId: 'comp_1', days: 30 });
  check('Publishing ops totals present', overview.publishingOperations.total === 3);
  check('Facebook totalImpressions = 1600', overview.platforms.FACEBOOK.totalImpressions === 1600);
  check('Instagram totalSaves = 16', overview.platforms.INSTAGRAM.totalSaves === 16);
  check('YouTube connected in overview', overview.platforms.YOUTUBE.connected === true);
  check('TikTok connected in overview', overview.platforms.TIKTOK.connected === true);
  check('Format breakdown computed', Array.isArray(overview.contentInsights.byFormat) && overview.contentInsights.byFormat.length >= 2);
  check('Automations summary included', overview.automations.sentRuns === 2 && overview.automations.optOutsCount === 2);

  console.log('\n[4] Top Content ranking & filtering');
  const topByEngagement = await contentAnalytics.getTopContent({ companyId: 'comp_1', sortBy: 'engagement', limit: 10 });
  check('Top post #1 is TikTok (480 engagement)', topByEngagement.posts[0]?.platform === 'TIKTOK');
  check('Top post #2 is Instagram (220 engagement)', topByEngagement.posts[1]?.platform === 'INSTAGRAM');
  check('Linked local socialPostId on Facebook post', topByEngagement.posts.find((p) => p.platform === 'FACEBOOK')?.socialPostId === 'sp_1');

  const igOnly = await contentAnalytics.getTopContent({ companyId: 'comp_1', platform: 'INSTAGRAM' });
  check('Platform filter INSTAGRAM returns only IG', igOnly.posts.length === 1 && igOnly.posts[0].platform === 'INSTAGRAM');

  console.log('\n[5] Deep Post Performance + comments');
  const detail = await contentAnalytics.getPostPerformance({ companyId: 'comp_1', postId: 'sp_1' });
  check('Post detail returns 2 targets', detail.targets.length === 2);
  check('Facebook target includes comments', detail.targets[0].recentComments.length === 1);
  check('Instagram target includes saved metric', detail.targets[1].liveMetrics?.saved === 16);

  console.log('\n[6] Automation Analytics');
  const autoStats = await contentAnalytics.getAutomationAnalytics({ companyId: 'comp_1', days: 30 });
  check('Delivery rate = 66.67%', autoStats.summary.deliveryRatePct === 66.67);
  check('Top keyword is السعر', autoStats.topKeywords[0]?.keyword === 'السعر' && autoStats.topKeywords[0]?.count === 2);

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  assert.strictEqual(failed, 0, `${failed} check(s) failed`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
