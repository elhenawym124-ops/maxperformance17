jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

const service = require('../../services/social/socialPublishService');

const { describe, it, beforeEach } = global;

function post(overrides) {
  return {
    id: 'p1',
    body: 'منشور',
    status: 'PUBLISHED',
    scheduledAt: null,
    publishedAt: new Date(),
    createdAt: new Date(),
    targets: [],
    ...overrides,
  };
}

describe('socialPublishService.analytics', () => {
  beforeEach(() => {
    global.__mockDb = {
      socialPost: {
        findMany: jest.fn(async () => [
          post({
            id: 'p1',
            targets: [
              { platform: 'FACEBOOK', status: 'PUBLISHED', permalink: 'https://fb/1' },
              { platform: 'INSTAGRAM', status: 'FAILED', permalink: null },
            ],
          }),
          post({
            id: 'p2',
            status: 'SCHEDULED',
            publishedAt: null,
            scheduledAt: new Date(Date.now() + 3600_000),
            targets: [{ platform: 'FACEBOOK', status: 'PENDING', permalink: null }],
          }),
          post({
            id: 'p3',
            status: 'DRAFT',
            publishedAt: null,
            targets: [],
          }),
        ]),
      },
    };
  });

  it('totals posts by status', async () => {
    const data = await service.analytics({ companyId: 'company-1', days: 30 });
    expect(data.totals.total).toBe(3);
    expect(data.totals.published).toBe(1);
    expect(data.totals.scheduled).toBe(1);
    expect(data.totals.draft).toBe(1);
  });

  it('aggregates targets per platform', async () => {
    const data = await service.analytics({ companyId: 'company-1', days: 30 });
    const facebook = data.byPlatform.find((row) => row.platform === 'FACEBOOK');
    const instagram = data.byPlatform.find((row) => row.platform === 'INSTAGRAM');
    expect(facebook).toMatchObject({ count: 2, published: 1, pending: 1, failed: 0 });
    expect(instagram).toMatchObject({ count: 1, published: 0, pending: 0, failed: 1 });
  });

  it('returns only published posts in topPosts', async () => {
    const data = await service.analytics({ companyId: 'company-1', days: 30 });
    expect(data.topPosts.map((item) => item.id)).toEqual(['p1']);
    expect(data.topPosts[0].targets[0].permalink).toBe('https://fb/1');
  });

  it('clamps the range to 365 days', async () => {
    const data = await service.analytics({ companyId: 'company-1', days: 9999 });
    expect(data.range.days).toBe(365);
    expect(data.daily).toHaveLength(365);
  });
});
