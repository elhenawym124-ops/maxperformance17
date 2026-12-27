jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));
jest.mock('../../services/tiktok/tiktokOAuthService', () => ({
  getAccount: jest.fn(),
  getValidAccessToken: jest.fn(),
  tiktokApi: jest.fn(),
  extractApiError: jest.fn((res, fallback) => ({
    code: res?.error?.code ?? res?.error_code ?? res?.code ?? 'UNKNOWN',
    message: res?.error?.message ?? res?.message ?? fallback,
  })),
}));

const account = {
  id: 'tt-acc-1',
  companyId: 'cmp',
  openId: 'open_1',
  displayName: 'MaxP',
  status: 'connected',
};

const tiktokOAuthService = require('../../services/tiktok/tiktokOAuthService');
const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');
const tiktokPublishController = require('../../controller/tiktokPublishController');

const makeRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const makeReq = (overrides = {}) => ({
  user: { id: 'user_1', companyId: 'cmp' },
  body: {},
  query: {},
  params: {},
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  global.__mockDb = {
    tikTokAccount: { findFirst: jest.fn(async () => account) },
    tikTokPost: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }) => ({ id: 'tt-post-1', ...data })),
      update: jest.fn(async ({ data }) => ({ id: 'tt-post-1', ...data })),
    },
  };
  tiktokOAuthService.getAccount.mockResolvedValue(account);
  tiktokOAuthService.getValidAccessToken.mockResolvedValue('access_tok');
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('tiktokPublishService creator_info + privacy validation', () => {
  it('queries creator_info for the selected account and returns TikTok options', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: {
        creator_username: 'maxp',
        creator_nickname: 'MaxP',
        profile_image_url: 'https://cdn/avatar.jpg',
        privacy_level_options: ['SELF_ONLY', 'FOLLOWERS', 'SELF_ONLY'],
        comment_disabled: false,
      },
      error: { code: 'ok' },
    });

    const info = await tiktokPublishService.getCreatorInfo({
      companyId: 'cmp',
      accountRef: 'open_1',
    });

    expect(global.__mockDb.tikTokAccount.findFirst).toHaveBeenCalledWith({
      where: { companyId: 'cmp', openId: 'open_1' },
    });
    expect(tiktokOAuthService.tiktokApi).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: '/v2/post/publish/creator_info/query/',
        headers: {
          Authorization: 'Bearer access_tok',
          'Content-Type': 'application/json',
        },
      })
    );
    expect(info).toMatchObject({
      accountRef: 'open_1',
      displayName: 'MaxP',
      username: 'maxp',
      privacyLevelOptions: ['SELF_ONLY', 'FOLLOWERS'],
    });
  });

  it('uses the connected account when no accountRef is provided', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY'] },
      error: { code: 'ok' },
    });

    const info = await tiktokPublishService.getCreatorInfo({ companyId: 'cmp' });

    expect(tiktokOAuthService.getAccount).toHaveBeenCalledWith('cmp');
    expect(info.accountRef).toBe('open_1');
    expect(info.privacyLevelOptions).toEqual(['SELF_ONLY']);
  });

  it('rejects when the company has no TikTok account', async () => {
    global.__mockDb.tikTokAccount.findFirst.mockResolvedValue(null);
    await expect(
      tiktokPublishService.getCreatorInfo({ companyId: 'cmp', accountRef: 'unknown' })
    ).rejects.toMatchObject({ code: 'NO_ACCOUNT' });
  });

  it('rejects when there is no valid token', async () => {
    tiktokOAuthService.getValidAccessToken.mockResolvedValue(null);
    await expect(
      tiktokPublishService.getCreatorInfo({ companyId: 'cmp', accountRef: 'open_1' })
    ).rejects.toMatchObject({ code: 'NO_ACCESS_TOKEN' });
  });

  it('rejects when TikTok returns no privacy options', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: [] },
      error: { code: 'ok' },
    });
    await expect(
      tiktokPublishService.getCreatorInfo({ companyId: 'cmp', accountRef: 'open_1' })
    ).rejects.toMatchObject({ code: 'NO_PRIVACY_OPTIONS' });
  });

  it('surfaces non-ok TikTok error codes', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: {},
      error: { code: 'access_token_invalid', message: 'invalid token' },
    });
    await expect(
      tiktokPublishService.getCreatorInfo({ companyId: 'cmp', accountRef: 'open_1' })
    ).rejects.toMatchObject({
      code: 'access_token_invalid',
      message: 'انتهت صلاحية ربط حساب TikTok؛ أعد ربط الحساب',
    });
  });

  it('allows a privacy value only when creator_info lists it', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY', 'FOLLOWERS'] },
      error: { code: 'ok' },
    });

    await expect(
      tiktokPublishService.assertPrivacyLevelAllowed({
        companyId: 'cmp',
        account,
        accessToken: 'access_tok',
        privacyLevel: 'FOLLOWERS',
      })
    ).resolves.toMatchObject({ privacyLevelOptions: ['SELF_ONLY', 'FOLLOWERS'] });

    await expect(
      tiktokPublishService.assertPrivacyLevelAllowed({
        companyId: 'cmp',
        account,
        accessToken: 'access_tok',
        privacyLevel: 'PUBLIC_TO_EVERYONE',
      })
    ).rejects.toMatchObject({ code: 'INVALID_PRIVACY_LEVEL' });
  });

  it('does nothing when privacyLevel is missing', async () => {
    await expect(
      tiktokPublishService.assertPrivacyLevelAllowed({
        companyId: 'cmp',
        account,
        accessToken: 'access_tok',
        privacyLevel: '',
      })
    ).resolves.toBeNull();
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
  });

  it('validateTargetsPrivacy rejects a value outside the account options', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY'] },
      error: { code: 'ok' },
    });

    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [
          { platform: 'TIKTOK', ref: 'open_1', privacyLevel: 'PUBLIC_TO_EVERYONE' },
        ],
      })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('validateTargetsPrivacy checks once per account and skips legacy targets', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY', 'FOLLOWERS'] },
      error: { code: 'ok' },
    });

    await tiktokPublishService.validateTargetsPrivacy({
      companyId: 'cmp',
      targets: [
        { platform: 'TIKTOK', ref: 'open_1', privacyLevel: 'SELF_ONLY' },
        { platform: 'tiktok', ref: 'open_1', privacyLevel: 'FOLLOWERS' },
      ],
    });
    expect(tiktokOAuthService.tiktokApi).toHaveBeenCalledTimes(1);

    tiktokOAuthService.tiktokApi.mockClear();
    global.__mockDb.tikTokAccount.findFirst.mockClear();
    await tiktokPublishService.validateTargetsPrivacy({
      companyId: 'cmp',
      targets: [
        { platform: 'FACEBOOK', ref: 'page_1', privacyLevel: 'PUBLIC_TO_EVERYONE' },
        { platform: 'TIKTOK', ref: 'open_1' },
      ],
    });
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
    expect(global.__mockDb.tikTokAccount.findFirst).not.toHaveBeenCalled();
  });

  it('validateTargetsPrivacy maps creator_info failures to validation errors', async () => {
    global.__mockDb.tikTokAccount.findFirst.mockResolvedValue(null);
    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [{ platform: 'TIKTOK', ref: 'missing', privacyLevel: 'SELF_ONLY' }],
      })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('initPublish sends the selected privacy_level and stores it in metadata', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_1' },
    });

    const post = await tiktokPublishService.initPublish({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
      caption: 'تجربة',
      privacyLevel: 'FOLLOWERS',
    });

    expect(tiktokOAuthService.tiktokApi).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          post_info: expect.objectContaining({ privacy_level: 'FOLLOWERS' }),
        }),
      })
    );
    expect(JSON.parse(post.metadata)).toEqual({ privacyLevel: 'FOLLOWERS' });
  });

  it('initPublish keeps SELF_ONLY when no privacyLevel is passed', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_2' },
    });

    const post = await tiktokPublishService.initPublish({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
      caption: 'قديم',
    });

    expect(tiktokOAuthService.tiktokApi).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          post_info: expect.objectContaining({ privacy_level: 'SELF_ONLY' }),
        }),
      })
    );
    expect(JSON.parse(post.metadata).privacyLevel).toBe('SELF_ONLY');
  });
});

describe('tiktokPublishController privacy endpoints', () => {
  it('GET /creator-info returns creator options', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY', 'FOLLOWERS'] },
      error: { code: 'ok' },
    });
    const res = makeRes();

    await tiktokPublishController.getCreatorInfo(
      makeReq({ query: { accountRef: 'open_1' } }),
      res
    );

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({
        accountRef: 'open_1',
        privacyLevelOptions: ['SELF_ONLY', 'FOLLOWERS'],
      }),
    });
  });

  it('GET /creator-info rejects unauthenticated requests', async () => {
    const res = makeRes();
    await tiktokPublishController.getCreatorInfo(makeReq({ user: {} }), res);
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('POST / rejects a privacyLevel not offered by creator_info before publishing', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['SELF_ONLY'] },
      error: { code: 'ok' },
    });
    const initSpy = jest.spyOn(tiktokPublishService, 'initPublish');
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          caption: 'نشر',
          privacyLevel: 'PUBLIC_TO_EVERYONE',
        },
      }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: expect.stringContaining('الخصوصية'),
    });
    expect(initSpy).not.toHaveBeenCalled();
  });

  it('POST / passes a valid privacyLevel through to initPublish', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { privacy_level_options: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'] },
      error: { code: 'ok' },
    });
    const initSpy = jest
      .spyOn(tiktokPublishService, 'initPublish')
      .mockResolvedValue({ id: 'post_1' });
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          caption: 'نشر',
          privacyLevel: 'PUBLIC_TO_EVERYONE',
        },
      }),
      res
    );

    expect(initSpy).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: 'PUBLIC_TO_EVERYONE' })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 'post_1' },
    });
  });

  it('POST / keeps the old flow when privacyLevel is omitted', async () => {
    const initSpy = jest
      .spyOn(tiktokPublishService, 'initPublish')
      .mockResolvedValue({ id: 'post_legacy' });
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          caption: 'قديم',
        },
      }),
      res
    );

    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
    expect(initSpy).toHaveBeenCalledWith(
      expect.objectContaining({ privacyLevel: undefined })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 'post_legacy' },
    });
  });

  it('POST / rejects branded content without an advertising choice', async () => {
    const initSpy = jest.spyOn(tiktokPublishService, 'initPublish');
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          privacyLevel: 'PUBLIC_TO_EVERYONE',
          brandedContent: true,
          publishOptions: {
            allowComment: false,
            allowDuet: false,
            allowStitch: false,
            brandOrganic: false,
            brandContent: false,
          },
        },
      }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'اختر نوع المحتوى الإعلاني',
    });
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
    expect(initSpy).not.toHaveBeenCalled();
  });

  it('POST / rejects paid content with SELF_ONLY', async () => {
    const initSpy = jest.spyOn(tiktokPublishService, 'initPublish');
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          privacyLevel: 'SELF_ONLY',
          brandedContent: true,
          publishOptions: {
            allowComment: false,
            allowDuet: false,
            allowStitch: false,
            brandOrganic: false,
            brandContent: true,
          },
        },
      }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: expect.stringContaining('المحتوى المدفوع'),
    });
    expect(initSpy).not.toHaveBeenCalled();
  });

  it('POST / rejects enabling a feature the account disabled on TikTok', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: {
        privacy_level_options: ['PUBLIC_TO_EVERYONE'],
        comment_disabled: true,
        duet_disabled: false,
        stitch_disabled: true,
      },
      error: { code: 'ok' },
    });
    const initSpy = jest.spyOn(tiktokPublishService, 'initPublish');
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          privacyLevel: 'PUBLIC_TO_EVERYONE',
          publishOptions: {
            allowComment: true,
            allowDuet: false,
            allowStitch: false,
            brandOrganic: false,
            brandContent: false,
          },
        },
      }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: expect.stringContaining('التعليقات'),
    });
    expect(initSpy).not.toHaveBeenCalled();
  });

  it('POST / routes DRAFT mode to initDraft without creator_info validation', async () => {
    const draftSpy = jest
      .spyOn(tiktokPublishService, 'initDraft')
      .mockResolvedValue({ id: 'draft_post' });
    const initSpy = jest.spyOn(tiktokPublishService, 'initPublish');
    const res = makeRes();

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          caption: 'مسودة',
          publishOptions: { mode: 'DRAFT' },
        },
      }),
      res
    );

    expect(draftSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'cmp',
        account,
        videoUrl: 'https://maxp.online/uploads/a.mp4',
      })
    );
    expect(initSpy).not.toHaveBeenCalled();
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 'draft_post' },
    });
  });

  it('POST / passes valid publishOptions through to initPublish', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: {
        privacy_level_options: ['PUBLIC_TO_EVERYONE'],
        comment_disabled: false,
        duet_disabled: false,
        stitch_disabled: false,
      },
      error: { code: 'ok' },
    });
    const initSpy = jest
      .spyOn(tiktokPublishService, 'initPublish')
      .mockResolvedValue({ id: 'post_2' });
    const res = makeRes();
    const publishOptions = {
      allowComment: true,
      allowDuet: false,
      allowStitch: true,
      brandOrganic: true,
      brandContent: false,
    };

    await tiktokPublishController.createPublish(
      makeReq({
        body: {
          videoUrl: 'https://maxp.online/uploads/a.mp4',
          caption: 'نشر',
          privacyLevel: 'PUBLIC_TO_EVERYONE',
          brandedContent: true,
          publishOptions,
        },
      }),
      res
    );

    expect(initSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        privacyLevel: 'PUBLIC_TO_EVERYONE',
        publishOptions,
      })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 'post_2' },
    });
  });
});
