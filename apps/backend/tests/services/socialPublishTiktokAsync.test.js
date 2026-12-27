jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));
jest.mock('../../services/social/adapters', () => ({
  getAdapter: jest.fn(),
}));

const socialPublishService = require('../../services/social/socialPublishService');
const { getAdapter } = require('../../services/social/adapters');

beforeEach(() => {
  jest.clearAllMocks();
});

const basePost = {
  id: 'post_1',
  companyId: 'cmp',
  body: 'فيديو',
  mediaUrls: [],
  status: 'PUBLISHING',
};

describe('TikTok async publishing state', () => {
  it('keeps TikTok target PUBLISHING with externalId while other platforms still publish immediately', async () => {
    const ttAdapter = {
      publish: jest.fn(async () => ({
        externalId: 'pub_tt_1',
        permalink: 'https://www.tiktok.com/@maxp',
        pending: true,
      })),
    };
    const fbAdapter = {
      publish: jest.fn(async () => ({
        externalId: 'fb_post_1',
        permalink: 'https://facebook.com/1',
      })),
    };
    getAdapter.mockImplementation((platform) =>
      platform === 'TIKTOK' ? ttAdapter : fbAdapter
    );

    const post = {
      ...basePost,
      targets: [
        { id: 't_tt', status: 'PENDING', platform: 'TIKTOK', targetRef: 'open_1' },
        { id: 't_fb', status: 'PENDING', platform: 'FACEBOOK', targetRef: 'page_1' },
      ],
    };
    const targetUpdates = [];
    global.__mockDb = {
      socialPost: {
        findUnique: jest.fn(async () => post),
        update: jest.fn(async ({ data }) => ({ ...post, ...data })),
      },
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async (args) => {
          targetUpdates.push(args);
          return {};
        }),
        findMany: jest.fn(async () => []),
      },
    };

    await socialPublishService.dispatchPost('post_1');

    expect(ttAdapter.publish).toHaveBeenCalledTimes(1);
    expect(fbAdapter.publish).toHaveBeenCalledTimes(1);

    const ttUpdate = targetUpdates.find((call) => call.where.id === 't_tt').data;
    expect(ttUpdate).toMatchObject({
      status: 'PUBLISHING',
      externalId: 'pub_tt_1',
      errorMessage: null,
    });
    expect(ttUpdate).not.toHaveProperty('publishedAt');

    const fbUpdate = targetUpdates.find((call) => call.where.id === 't_fb').data;
    expect(fbUpdate).toMatchObject({
      status: 'PUBLISHED',
      externalId: 'fb_post_1',
      errorMessage: null,
    });
    expect(fbUpdate.publishedAt).toBeInstanceOf(Date);
  });

  it('never re-sends a TikTok target that already has an externalId', async () => {
    const adapter = { publish: jest.fn(async () => ({ externalId: 'new' })) };
    getAdapter.mockReturnValue(adapter);
    const post = {
      ...basePost,
      targets: [
        {
          id: 't_tt',
          status: 'PENDING',
          platform: 'TIKTOK',
          targetRef: 'open_1',
          externalId: 'pub_existing',
        },
      ],
    };
    global.__mockDb = {
      socialPost: {
        findUnique: jest.fn(async () => post),
        update: jest.fn(async ({ data }) => ({ ...post, ...data })),
      },
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async () => ({})),
        findMany: jest.fn(async () => []),
      },
    };

    await socialPublishService.dispatchPost('post_1');

    expect(adapter.publish).not.toHaveBeenCalled();
    expect(global.__mockDb.socialPostTarget.updateMany).not.toHaveBeenCalled();
    expect(global.__mockDb.socialPostTarget.update).not.toHaveBeenCalled();
  });

  it('stops auto-retry for permanent TikTok errors but leaves transient ones retryable', async () => {
    const post = {
      ...basePost,
      targets: [
        { id: 't_tt', status: 'PENDING', platform: 'TIKTOK', targetRef: 'open_1' },
      ],
    };
    const makeDb = () => ({
      socialPost: {
        findUnique: jest.fn(async () => post),
        update: jest.fn(async ({ data }) => ({ ...post, ...data })),
      },
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async () => ({})),
        findMany: jest.fn(async () => []),
      },
    });

    const permanent = Object.assign(new Error('التطبيق لم يجتز مراجعة النشر المباشر'), {
      code: 'unaudited_client_can_only_post_to_private_accounts',
      permanent: true,
    });
    getAdapter.mockReturnValue({ publish: jest.fn().mockRejectedValue(permanent) });
    global.__mockDb = makeDb();
    await socialPublishService.dispatchPost('post_1');
    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', attempts: 3 }),
      })
    );

    const transient = Object.assign(new Error('تم تجاوز حد الطلبات'), {
      code: 'rate_limit_exceeded',
      permanent: false,
    });
    getAdapter.mockReturnValue({ publish: jest.fn().mockRejectedValue(transient) });
    global.__mockDb = makeDb();
    await socialPublishService.dispatchPost('post_1');
    const data = global.__mockDb.socialPostTarget.update.mock.calls[0][0].data;
    expect(data.status).toBe('FAILED');
    expect(data).not.toHaveProperty('attempts');
  });
});

describe('TikTok reconcile / retry guards', () => {
  it('uses a 30 minute timeout for TikTok and a 10 minute timeout for other platforms', async () => {
    const stuck = [{ id: 't_stuck', postId: 'post_stuck' }];
    global.__mockDb = {
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        findMany: jest
          .fn()
          .mockResolvedValueOnce(stuck) // stuck TikTok rows
          .mockResolvedValueOnce([]) // retry candidates
          .mockResolvedValueOnce([]), // rollup targets
      },
      socialPost: { update: jest.fn() },
    };

    const before = Date.now();
    const count = await socialPublishService.reconcile();

    expect(count).toBe(0);
    expect(global.__mockDb.socialPostTarget.updateMany).toHaveBeenCalledTimes(2);

    const firstUpdate = global.__mockDb.socialPostTarget.updateMany.mock.calls[0][0];
    expect(firstUpdate.where.platform).toEqual({ not: 'TIKTOK' });
    const nonTikTokAge = before - firstUpdate.where.updatedAt.lt.getTime();
    expect(nonTikTokAge).toBeGreaterThanOrEqual(10 * 60 * 1000);
    expect(nonTikTokAge).toBeLessThan(11 * 60 * 1000);

    const stuckQuery = global.__mockDb.socialPostTarget.findMany.mock.calls[0][0];
    expect(stuckQuery.where.platform).toBe('TIKTOK');
    const tikTokAge = before - stuckQuery.where.updatedAt.lt.getTime();
    expect(tikTokAge).toBeGreaterThanOrEqual(30 * 60 * 1000);
    expect(tikTokAge).toBeLessThan(31 * 60 * 1000);

    const secondUpdate = global.__mockDb.socialPostTarget.updateMany.mock.calls[1][0];
    expect(secondUpdate.where).toEqual({ id: { in: ['t_stuck'] } });
    expect(secondUpdate.data).toMatchObject({
      status: 'FAILED',
      attempts: 3,
      errorMessage: expect.stringContaining('TikTok'),
    });
  });

  it('reads a finished TikTopPost result before timing out a stuck TikTok target', async () => {
    global.__mockDb = {
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async () => ({})),
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            { id: 't_stuck', postId: 'post_1', externalId: 'pub_finished' },
          ])
          .mockResolvedValueOnce([]) // rollup targets
          .mockResolvedValueOnce([]), // retry candidates
      },
      tikTokPost: {
        findFirst: jest.fn(async () => ({
          status: 'PUBLISHED',
          publishedAt: new Date('2026-12-27T00:00:00Z'),
        })),
      },
      socialPost: { update: jest.fn() },
    };

    const count = await socialPublishService.reconcile();

    expect(count).toBe(0);
    expect(global.__mockDb.tikTokPost.findFirst).toHaveBeenCalledWith({
      where: { publishId: 'pub_finished' },
    });
    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith({
      where: { id: 't_stuck' },
      data: expect.objectContaining({
        status: 'PUBLISHED',
        errorMessage: null,
      }),
    });
    const timeoutCall = global.__mockDb.socialPostTarget.updateMany.mock.calls.find(
      (call) => call[0].data?.errorMessage?.includes('TikTok')
    );
    expect(timeoutCall).toBeUndefined();
    expect(
      global.__mockDb.socialPostTarget.findMany.mock.calls.some(
        (call) => call[0]?.where?.postId === 'post_1'
      )
    ).toBe(true);
  });

  it('uses the stored failure reason when the finished TikTopPost failed', async () => {
    global.__mockDb = {
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async () => ({})),
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            { id: 't_stuck', postId: 'post_1', externalId: 'pub_failed' },
          ])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([]),
      },
      tikTokPost: {
        findFirst: jest.fn(async () => ({
          status: 'FAILED',
          errorMessage: 'مدة الفيديو غير مسموحة على TikTok',
        })),
      },
      socialPost: { update: jest.fn() },
    };

    await socialPublishService.reconcile();

    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith({
      where: { id: 't_stuck' },
      data: expect.objectContaining({
        status: 'FAILED',
        errorMessage: 'مدة الفيديو غير مسموحة على TikTok',
        attempts: 3,
      }),
    });
  });

  it('excludes TikTok targets with externalId from auto-retry candidates', async () => {
    global.__mockDb = {
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        findMany: jest
          .fn()
          .mockResolvedValueOnce([]) // stuck TikTok rows
          .mockResolvedValueOnce([{ id: 't_fb', postId: 'post_1' }]), // candidates
      },
      socialPost: {
        findUnique: jest.fn(async () => null),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };

    const count = await socialPublishService.reconcile();

    const candidatesQuery = global.__mockDb.socialPostTarget.findMany.mock.calls[1][0];
    expect(candidatesQuery.where.NOT).toEqual({
      platform: 'TIKTOK',
      externalId: { not: null },
    });
    expect(count).toBe(1);
    expect(global.__mockDb.socialPostTarget.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: { in: ['t_fb'] } },
        data: { status: 'PENDING', errorMessage: null },
      })
    );
    expect(global.__mockDb.socialPost.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'post_1' } })
    );
  });

  it('blocks manual retry for TikTok targets that already have an externalId', async () => {
    global.__mockDb = {
      socialPost: {
        findFirst: jest.fn(async () => ({ id: 'post_1', companyId: 'cmp' })),
      },
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
    };

    await expect(
      socialPublishService.retry({ companyId: 'cmp', id: 'post_1' })
    ).rejects.toMatchObject({ code: 'VALIDATION' });

    expect(global.__mockDb.socialPostTarget.updateMany).toHaveBeenCalledWith({
      where: {
        postId: 'post_1',
        status: 'FAILED',
        NOT: { platform: 'TIKTOK', externalId: { not: null } },
      },
      data: { status: 'PENDING', errorMessage: null, attempts: 0 },
    });
  });

  it('publishNow does not reset TikTok targets that already have an externalId', async () => {
    const post = {
      id: 'post_1',
      companyId: 'cmp',
      body: 'نص',
      mediaUrls: ['https://maxp.online/uploads/a.mp4'],
      status: 'FAILED',
      scheduledAt: null,
      targets: [
        {
          id: 't_tt',
          platform: 'TIKTOK',
          targetRef: 'open_1',
          status: 'FAILED',
          externalId: 'pub_existing',
        },
      ],
    };
    global.__mockDb = {
      socialPost: {
        findFirst: jest.fn(async () => post),
        findUnique: jest.fn(async () => null),
        update: jest.fn(async ({ data }) => ({ ...post, ...data })),
      },
      socialPostTarget: {
        updateMany: jest.fn(async () => ({ count: 0 })),
        findMany: jest.fn(async () => []),
      },
    };

    await socialPublishService.publishNow({ companyId: 'cmp', id: 'post_1' });

    const resetCall = global.__mockDb.socialPostTarget.updateMany.mock.calls.find(
      (call) => call[0].where.status && call[0].where.status.in
    );
    expect(resetCall[0].where.NOT).toEqual({
      platform: 'TIKTOK',
      externalId: { not: null },
    });
  });
});

describe('publishOptions storage', () => {
  it('sanitizes and stores publishOptions only on TikTok targets', async () => {
    global.__mockDb = {
      socialPost: {
        create: jest.fn(async ({ data }) => ({ id: 'post_1', ...data })),
      },
    };

    await socialPublishService.createPost({
      companyId: 'cmp',
      body: 'فيديو',
      mediaUrls: ['https://maxp.online/uploads/a.mp4'],
      status: 'DRAFT',
      targets: [
        {
          platform: 'TIKTOK',
          ref: 'open_1',
          name: 'MaxP',
          privacyLevel: 'FOLLOWERS',
          brandedContent: true,
          publishOptions: {
            allowComment: true,
            allowDuet: 'true',
            allowStitch: false,
            brandOrganic: true,
            brandContent: false,
            brandedContent: true,
            extra: 'drop me',
          },
        },
        {
          platform: 'FACEBOOK',
          ref: 'page_1',
          name: 'Page',
          publishOptions: { allowComment: true },
        },
      ],
    });

    const targetsCreate =
      global.__mockDb.socialPost.create.mock.calls[0][0].data.targets.create;
    expect(targetsCreate[0]).toMatchObject({
      platform: 'TIKTOK',
      publishOptions: {
        allowComment: true,
        allowDuet: false,
        allowStitch: false,
        brandOrganic: true,
        brandContent: false,
        mode: 'DIRECT',
      },
    });
    expect(Object.keys(targetsCreate[0].publishOptions)).toHaveLength(6);
    expect(targetsCreate[1]).not.toHaveProperty('publishOptions');
  });
});
