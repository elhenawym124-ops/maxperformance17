jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));
jest.mock('../../services/tiktok/tiktokPublishService', () => ({
  pollStatus: jest.fn(),
}));
jest.mock('../../services/social/socialPublishService', () => ({
  rollup: jest.fn(async () => null),
}));

const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');
const socialPublishService = require('../../services/social/socialPublishService');
const { tick } = require('../../cron/tiktokStatusCron');

const { describe, it, beforeEach } = global;

describe('tiktokStatusCron', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.__mockDb = {
      tikTokPost: {
        findMany: jest.fn(async () => [
          { id: 'tt-1', publishId: 'publish-1', status: 'PROCESSING' },
        ]),
      },
      socialPostTarget: {
        findMany: jest.fn(async () => [{ id: 'target-1', postId: 'post-1' }]),
        update: jest.fn(async () => null),
      },
    };
  });

  it('marks the unified target published when TikTok confirms', async () => {
    tiktokPublishService.pollStatus.mockResolvedValue({
      id: 'tt-1',
      status: 'PUBLISHED',
      errorMessage: null,
    });

    const count = await tick();

    expect(count).toBe(1);
    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'target-1' },
        data: expect.objectContaining({ status: 'PUBLISHED' }),
      })
    );
    expect(socialPublishService.rollup).toHaveBeenCalledWith('post-1');
  });

  it('marks the target failed with the TikTok reason', async () => {
    tiktokPublishService.pollStatus.mockResolvedValue({
      id: 'tt-1',
      status: 'FAILED',
      errorMessage: 'spam_risk',
    });

    await tick();

    expect(global.__mockDb.socialPostTarget.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          errorMessage: 'spam_risk',
        }),
      })
    );
  });

  it('does nothing while TikTok is still processing', async () => {
    tiktokPublishService.pollStatus.mockResolvedValue({
      id: 'tt-1',
      status: 'PROCESSING',
    });

    const count = await tick();

    expect(count).toBe(0);
    expect(global.__mockDb.socialPostTarget.update).not.toHaveBeenCalled();
  });

  it('keeps the target PUBLISHING and never re-sends when the status check fails', async () => {
    tiktokPublishService.pollStatus.mockRejectedValue({
      code: 'unknown_network',
      message: 'تعذر الاتصال بـ TikTok أثناء جلب الحالة',
    });

    const count = await tick();

    expect(count).toBe(0);
    expect(global.__mockDb.tikTokPost.findMany).toHaveBeenCalledTimes(1);
    expect(global.__mockDb.socialPostTarget.findMany).not.toHaveBeenCalled();
    expect(global.__mockDb.socialPostTarget.update).not.toHaveBeenCalled();
    expect(socialPublishService.rollup).not.toHaveBeenCalled();
  });
});
