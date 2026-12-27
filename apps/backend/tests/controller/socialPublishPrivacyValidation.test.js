jest.mock('../../services/social/socialPublishService', () => ({
  createPost: jest.fn(),
}));
jest.mock('../../services/social/socialTargetsService', () => ({}));
jest.mock('../../services/social/socialPlatformReadiness', () => ({}));
jest.mock('../../services/social/socialContentAnalyticsService', () => ({}));
jest.mock('../../services/tiktok/tiktokPublishService', () => ({
  validateTargetsPrivacy: jest.fn(),
}));

const socialPublishService = require('../../services/social/socialPublishService');
const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');
const controller = require('../../controller/socialPublishController');

const makeRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const makeReq = (body) => ({
  user: { id: 'user_1', companyId: 'cmp' },
  body,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('socialPublishController TikTok privacy validation', () => {
  const targets = [{ platform: 'TIKTOK', ref: 'open_1', privacyLevel: 'PUBLIC_TO_EVERYONE' }];

  it('returns 400 and does not create the post when validation fails', async () => {
    const error = new Error('مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok');
    error.code = 'VALIDATION';
    tiktokPublishService.validateTargetsPrivacy.mockRejectedValue(error);
    const res = makeRes();

    await controller.createPost(
      makeReq({ body: 'فيديو', mediaUrls: ['https://maxp.online/a.mp4'], targets }),
      res
    );

    expect(tiktokPublishService.validateTargetsPrivacy).toHaveBeenCalledWith({
      companyId: 'cmp',
      targets,
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'مستوى الخصوصية المختار غير متاح لهذا الحساب على TikTok',
    });
    expect(socialPublishService.createPost).not.toHaveBeenCalled();
  });

  it('creates the post after validation succeeds', async () => {
    tiktokPublishService.validateTargetsPrivacy.mockResolvedValue();
    socialPublishService.createPost.mockResolvedValue({ id: 'post_1' });
    const res = makeRes();

    await controller.createPost(
      makeReq({ body: 'فيديو', mediaUrls: ['https://maxp.online/a.mp4'], targets }),
      res
    );

    expect(socialPublishService.createPost).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'cmp',
        body: 'فيديو',
        targets,
      })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 'post_1' },
    });
  });
});
