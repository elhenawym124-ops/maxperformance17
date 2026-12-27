process.env.PUBLIC_APP_URL = 'https://maxp.online';

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    tikTokAccount: { findFirst: jest.fn(async () => null) },
  }),
}));
jest.mock('../../services/tiktok/tiktokOAuthService', () => ({
  getAccount: jest.fn(),
}));
jest.mock('../../services/tiktok/tiktokPublishService', () => ({
  initPublish: jest.fn(),
}));

const tiktokOAuthService = require('../../services/tiktok/tiktokOAuthService');
const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');
const tiktokAdapter = require('../../services/social/adapters/tiktokAdapter');

const account = { id: 'tt-1', openId: 'open_1', displayName: 'maxp' };
const videoPost = {
  body: 'فيديو جديد',
  mediaUrls: ['https://maxp.online/uploads/a.mp4'],
};

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.TIKTOK_PRIVACY_LEVEL;
  tiktokOAuthService.getAccount.mockResolvedValue(account);
  tiktokPublishService.initPublish.mockResolvedValue({
    id: 'tt-post-1',
    publishId: 'pub_1',
  });
});

afterAll(() => {
  delete process.env.TIKTOK_PRIVACY_LEVEL;
});

describe('tiktokAdapter per-post privacy', () => {
  it('uses the privacyLevel stored on the target', async () => {
    await tiktokAdapter.publish({
      companyId: 'cmp',
      target: { targetRef: 'open_1', privacyLevel: 'FOLLOWERS' },
      post: videoPost,
    });

    expect(tiktokPublishService.initPublish).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: 'FOLLOWERS' })
    );
  });

  it('keeps SELF_ONLY for legacy posts without a stored value', async () => {
    await tiktokAdapter.publish({
      companyId: 'cmp',
      target: { targetRef: 'open_1' },
      post: videoPost,
    });

    expect(tiktokPublishService.initPublish).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: 'SELF_ONLY' })
    );
  });

  it('keeps the legacy env fallback when the target has no value', async () => {
    process.env.TIKTOK_PRIVACY_LEVEL = 'MUTUAL_FOLLOW_FRIENDS';

    await tiktokAdapter.publish({
      companyId: 'cmp',
      target: { targetRef: 'open_1', privacyLevel: null },
      post: videoPost,
    });

    expect(tiktokPublishService.initPublish).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: 'MUTUAL_FOLLOW_FRIENDS' })
    );
  });
});
