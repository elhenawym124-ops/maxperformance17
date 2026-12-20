jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

jest.mock('../../services/facebookSystemUserTokenService', () => ({
  resolveSystemUserPageToken: jest.fn(async () => 'sys_tok'),
}));

jest.mock('../../services/instagramGraphService', () => ({
  NO_ACCOUNT_MESSAGE: 'No Instagram account',
  resolveInstagramTarget: jest.fn(async () => ({
    igId: 'ig_1',
    igUsername: 'sofy.eg',
    page: { pageName: 'Sofy' },
    pageAccessToken: 'tok',
  })),
  listMedia: jest.fn(async () => ({
    data: [
      {
        id: 'ig_m1',
        caption: 'عرض الصيف',
        media_type: 'IMAGE',
        permalink: 'https://instagram.com/p/1',
        timestamp: '2026-12-10T10:00:00Z',
        like_count: 50,
        comments_count: 10,
      },
    ],
  })),
  getMediaInsights: jest.fn(async () => ({
    impressions: 900,
    reach: 700,
    engagement: 65,
    saved: 5,
  })),
  listComments: jest.fn(async () => ({ comments: [] })),
}));

jest.mock('../../services/youtube/youtubePublishService', () => ({
  getChannelAndVideoAnalytics: jest.fn(async () => ({
    connected: true,
    channel: { channelId: 'UC1', channelTitle: 'Sofy YT', subscriberCount: 1000, totalViewCount: 5000, videoCount: 4 },
    summary: { trackedVideos: 1, totalViews: 500, totalLikes: 40, totalComments: 5, avgEngagementRatePct: 9 },
    videos: [
      {
        videoId: 'yt_v1',
        postId: 'p1',
        title: 'فيديو يوتيوب',
        publishedAt: '2026-12-11T10:00:00Z',
        permalink: 'https://youtu.be/yt_v1',
        viewCount: 500,
        likeCount: 40,
        commentCount: 5,
        engagementTotal: 45,
        engagementRatePct: 9,
      },
    ],
  })),
}));

jest.mock('../../services/tiktok/tiktokDisplayService', () => ({
  getVideoAnalytics: jest.fn(async () => ({
    connected: true,
    metricsAvailable: true,
    account: { openId: 'tt1', displayName: 'sofy_tt' },
    summary: { trackedVideos: 1, totalViews: 2000, totalLikes: 120, totalComments: 8, totalShares: 12, totalEngagement: 140, avgEngagementRatePct: 7 },
    videos: [
      {
        id: 'tt_v1',
        title: 'فيديو تيك توك',
        createTime: 1765447200,
        shareUrl: 'https://tiktok.com/@sofy/video/1',
        viewCount: 2000,
        likeCount: 120,
        commentCount: 8,
        shareCount: 12,
        engagementTotal: 140,
        engagementRatePct: 7,
      },
    ],
  })),
}));

jest.mock('axios', () => ({
  get: jest.fn(async () => ({ data: { data: [] } })),
}));

const service = require('../../services/social/socialContentAnalyticsService');

describe('socialContentAnalyticsService', () => {
  beforeEach(() => {
    const publishedAt = new Date('2026-12-10T12:00:00Z');
    global.__mockDb = {
      facebookPage: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) },
      socialPost: {
        findMany: jest.fn(async () => [
          {
            id: 'p1',
            companyId: 'c1',
            body: 'تجربة',
            mediaUrls: ['/uploads/vid.mp4'],
            linkUrl: null,
            status: 'PUBLISHED',
            publishedAt,
            createdAt: publishedAt,
            targets: [{ platform: 'YOUTUBE', status: 'PUBLISHED', externalId: 'yt_v1', permalink: 'https://youtu.be/yt_v1' }],
          },
        ]),
        findFirst: jest.fn(async () => null),
      },
      socialPostTarget: {
        findMany: jest.fn(async () => [
          {
            postId: 'p1',
            platform: 'YOUTUBE',
            externalId: 'yt_v1',
            permalink: 'https://youtu.be/yt_v1',
            post: { id: 'p1', body: 'تجربة', mediaUrls: ['/uploads/vid.mp4'], linkUrl: null, publishedAt },
          },
        ]),
      },
      socialAutomation: {
        findMany: jest.fn(async () => [{ id: 'a1', name: 'رد السعر', isActive: true, matchType: 'contains' }]),
      },
      socialAutomationRun: {
        findMany: jest.fn(async () => [
          { automationId: 'a1', status: 'SENT', matchedKeyword: 'السعر', reason: null },
          { automationId: 'a1', status: 'FAILED', matchedKeyword: 'تفاصيل', reason: 'token expired' },
        ]),
      },
      socialAutomationOptOut: { count: jest.fn(async () => 1) },
    };
  });

  it('aggregates overview across publishing ops, platforms, and automations', async () => {
    const res = await service.getOverview({ companyId: 'c1', days: 30 });
    expect(res.publishingOperations.total).toBe(1);
    expect(res.platforms.INSTAGRAM.totalSaves).toBe(5);
    expect(res.platforms.YOUTUBE.totalViews).toBe(500);
    expect(res.platforms.TIKTOK.totalEngagement).toBe(140);
    expect(res.automations.sentRuns).toBe(1);
    expect(res.automations.optOutsCount).toBe(1);
  });

  it('sorts top content by engagement descending', async () => {
    const res = await service.getTopContent({ companyId: 'c1', sortBy: 'engagement' });
    expect(res.posts[0].platform).toBe('TIKTOK');
    expect(res.posts[1].platform).toBe('INSTAGRAM');
    expect(res.posts[2].platform).toBe('YOUTUBE');
  });

  it('computes automation rule breakdown and keywords', async () => {
    const res = await service.getAutomationAnalytics({ companyId: 'c1', days: 30 });
    expect(res.summary.deliveryRatePct).toBe(50);
    expect(res.topKeywords[0].keyword).toBe('السعر');
    expect(res.topSkipOrFailReasons[0].reason).toBe('token expired');
  });
});
