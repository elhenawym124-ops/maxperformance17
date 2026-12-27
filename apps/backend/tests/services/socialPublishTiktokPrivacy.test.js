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

describe('socialPublishService TikTok privacy storage', () => {
  it('stores each TikTok target privacyLevel on the target row', async () => {
    global.__mockDb = {
      socialPost: {
        create: jest.fn(async ({ data }) => ({ id: 'post_1', ...data })),
      },
    };

    await socialPublishService.createPost({
      companyId: 'cmp',
      userId: 'user_1',
      body: 'فيديو',
      mediaUrls: ['https://maxp.online/uploads/a.mp4'],
      targets: [
        { platform: 'tiktok', ref: 'open_1', name: 'MaxP', privacyLevel: ' FOLLOWERS ' },
        { platform: 'tiktok', ref: 'open_2', name: 'Second' },
      ],
      status: 'DRAFT',
    });

    expect(global.__mockDb.socialPost.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          targets: {
            create: [
              {
                companyId: 'cmp',
                platform: 'TIKTOK',
                targetRef: 'open_1',
                targetName: 'MaxP',
                privacyLevel: 'FOLLOWERS',
              },
              {
                companyId: 'cmp',
                platform: 'TIKTOK',
                targetRef: 'open_2',
                targetName: 'Second',
                privacyLevel: null,
              },
            ],
          },
        }),
      })
    );
  });

  it('passes the stored privacyLevel to the platform adapter on dispatch', async () => {
    const adapter = { publish: jest.fn(async () => ({ externalId: 'pub_1', permalink: null })) };
    getAdapter.mockReturnValue(adapter);

    const post = {
      id: 'post_1',
      companyId: 'cmp',
      body: 'فيديو',
      mediaUrls: [],
      status: 'PUBLISHING',
      targets: [
        {
          id: 'target_1',
          status: 'PENDING',
          platform: 'TIKTOK',
          targetRef: 'open_1',
          targetName: 'MaxP',
          privacyLevel: 'FOLLOWERS',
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

    expect(adapter.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'cmp',
        target: expect.objectContaining({
          platform: 'TIKTOK',
          targetRef: 'open_1',
          privacyLevel: 'FOLLOWERS',
        }),
      })
    );
    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'target_1' },
        data: expect.objectContaining({
          status: 'PUBLISHED',
          externalId: 'pub_1',
        }),
      })
    );
  });
});
