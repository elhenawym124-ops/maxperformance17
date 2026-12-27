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

const { sanitizePublishOptions } = require('../../services/tiktok/tiktokPublishOptions');
const tiktokOAuthService = require('../../services/tiktok/tiktokOAuthService');
const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');

const account = {
  id: 'tt-acc-1',
  companyId: 'cmp',
  openId: 'open_1',
  displayName: 'MaxP',
  status: 'connected',
};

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

describe('publishOptions sanitizer', () => {
  it('keeps exactly five booleans and strips anything else', () => {
    expect(
      sanitizePublishOptions({
        allowComment: 'yes',
        allowDuet: 1,
        allowStitch: true,
        brandOrganic: false,
        brandContent: 'true',
        brandedContent: true,
        extra: 'x',
      })
    ).toEqual({
      allowComment: false,
      allowDuet: false,
      allowStitch: true,
      brandOrganic: false,
      brandContent: false,
      mode: 'DIRECT',
    });
    expect(sanitizePublishOptions({ mode: 'DRAFT', allowComment: true })).toMatchObject({ mode: 'DRAFT' });
    expect(sanitizePublishOptions(undefined)).toBeNull();
    expect(sanitizePublishOptions('bad')).toBeNull();
  });
});

describe('initPublish post_info options', () => {
  it('sends disable_* and brand_* flags when publishOptions is stored', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_1' },
    });

    await tiktokPublishService.initPublish({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
      caption: 'إعلان',
      privacyLevel: 'PUBLIC_TO_EVERYONE',
      publishOptions: {
        allowComment: true,
        allowDuet: false,
        allowStitch: true,
        brandOrganic: true,
        brandContent: false,
      },
    });

    const sent = tiktokOAuthService.tiktokApi.mock.calls[0][0];
    expect(sent.data.post_info).toEqual({
      title: 'إعلان',
      privacy_level: 'PUBLIC_TO_EVERYONE',
      disable_comment: false,
      disable_duet: true,
      disable_stitch: false,
      brand_organic_toggle: true,
      brand_content_toggle: false,
    });
  });

  it('keeps the legacy post_info shape when publishOptions is missing', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_legacy' },
    });

    await tiktokPublishService.initPublish({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
      caption: 'قديم',
      privacyLevel: 'SELF_ONLY',
    });

    const sent = tiktokOAuthService.tiktokApi.mock.calls[0][0];
    expect(sent.data.post_info).toEqual({
      title: 'قديم',
      privacy_level: 'SELF_ONLY',
    });
    expect(Object.keys(sent.data.post_info)).toHaveLength(2);
  });

  it('maps TikTok publish errors to Arabic and marks permanent failures', async () => {
    tiktokOAuthService.tiktokApi.mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'unaudited_client_can_only_post_to_private_accounts',
            message: 'generic english',
          },
        },
      },
    });

    await expect(
      tiktokPublishService.initPublish({
        companyId: 'cmp',
        account,
        videoUrl: 'https://maxp.online/uploads/a.mp4',
        privacyLevel: 'PUBLIC_TO_EVERYONE',
      })
    ).rejects.toMatchObject({
      code: 'unaudited_client_can_only_post_to_private_accounts',
      message: expect.stringContaining('للحسابات الخاصة'),
      permanent: true,
    });
  });
});

describe('TikTok error and fail_reason translation', () => {
  const expectedSubstrings = {
    unaudited_client_can_only_post_to_private_accounts: 'للحسابات الخاصة',
    spam_risk_too_many_posts: 'كثرة المنشورات',
    spam_risk_user_banned_from_posting: 'موقوف',
    reached_active_user_cap: 'الحد اليومي',
    privacy_level_option_mismatch: 'الخصوصية',
    url_ownership_unverified: 'غير موثق',
    access_token_invalid: 'أعد ربط الحساب',
    scope_not_authorized: 'صلاحيات',
    rate_limit_exceeded: 'حد الطلبات',
    spam_risk_too_many_pending_share: 'مسودات كتير مستنية',
    file_format_check_failed: 'صيغة الفيديو',
    duration_check_failed: 'مدة الفيديو',
    frame_rate_check_failed: 'معدل إطارات',
    picture_size_check_failed: 'أبعاد الفيديو',
    video_pull_failed: 'تحميل الفيديو',
  };

  it('maps every documented code to an Arabic message', () => {
    for (const [code, substring] of Object.entries(expectedSubstrings)) {
      expect(tiktokPublishService.translateTikTokError(code)).toContain(substring);
    }
  });

  it('includes the raw code in the generic Arabic message for unknown codes', () => {
    expect(tiktokPublishService.translateTikTokError('some_new_code')).toBe(
      'تعذر إتمام العملية على TikTok — الكود: some_new_code'
    );
  });

  it('classifies non-retryable codes separately from transient ones', () => {
    expect(
      tiktokPublishService.isPermanentTikTokError(
        'unaudited_client_can_only_post_to_private_accounts'
      )
    ).toBe(true);
    expect(
      tiktokPublishService.isPermanentTikTokError('access_token_invalid')
    ).toBe(true);
    expect(
      tiktokPublishService.isPermanentTikTokError('privacy_level_option_mismatch')
    ).toBe(true);
    expect(
      tiktokPublishService.isPermanentTikTokError('spam_risk_too_many_posts')
    ).toBe(false);
    expect(tiktokPublishService.isPermanentTikTokError('rate_limit_exceeded')).toBe(false);
    expect(
      tiktokPublishService.isPermanentTikTokError('spam_risk_too_many_pending_share')
    ).toBe(true);
  });

  it('stores the mapped fail_reason when TikTok status is FAILED', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { status: 'FAILED', fail_reason: 'duration_check_failed' },
      error: { code: 'ok' },
    });

    await tiktokPublishService.pollStatus(global.__mockDb, {
      id: 'tt-1',
      companyId: 'cmp',
      publishId: 'pub_1',
    });

    expect(global.__mockDb.tikTokPost.update).toHaveBeenCalledWith({
      where: { id: 'tt-1' },
      data: expect.objectContaining({
        status: 'FAILED',
        errorMessage: 'مدة الفيديو غير مسموحة على TikTok',
      }),
    });
  });

  it('includes unknown fail_reason codes in the generic Arabic message', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { status: 'FAILED', fail_reason: 'brand_new_reason' },
      error: { code: 'ok' },
    });

    await tiktokPublishService.pollStatus(global.__mockDb, {
      id: 'tt-1',
      companyId: 'cmp',
      publishId: 'pub_1',
    });

    expect(global.__mockDb.tikTokPost.update).toHaveBeenCalledWith({
      where: { id: 'tt-1' },
      data: expect.objectContaining({
        status: 'FAILED',
        errorMessage: 'تعذر إتمام العملية على TikTok — الكود: brand_new_reason',
      }),
    });
  });

  it('maps a status-fetch API error to Arabic without losing the code', async () => {
    tiktokOAuthService.tiktokApi.mockRejectedValue({
      response: { data: { error: { code: 'access_token_invalid' } } },
    });

    await expect(
      tiktokPublishService.pollStatus(global.__mockDb, {
        id: 'tt-1',
        companyId: 'cmp',
        publishId: 'pub_1',
      })
    ).rejects.toMatchObject({
      code: 'access_token_invalid',
      message: 'انتهت صلاحية ربط حساب TikTok؛ أعد ربط الحساب',
      permanent: true,
    });
  });
});

describe('server validation of TikTok publishOptions', () => {
  const mockCreatorInfo = (overrides = {}) => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: {
        privacy_level_options: ['SELF_ONLY', 'FOLLOWERS'],
        comment_disabled: false,
        duet_disabled: false,
        stitch_disabled: false,
        ...overrides,
      },
      error: { code: 'ok' },
    });
  };

  const baseOptions = {
    allowComment: false,
    allowDuet: false,
    allowStitch: false,
    brandOrganic: false,
    brandContent: false,
  };

  it('rejects paid content with SELF_ONLY', async () => {
    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [
          {
            platform: 'TIKTOK',
            ref: 'open_1',
            privacyLevel: 'SELF_ONLY',
            brandedContent: true,
            publishOptions: { ...baseOptions, brandContent: true },
          },
        ],
      })
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      message: expect.stringContaining('المحتوى المدفوع'),
    });
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
  });

  it('allows paid content with a non-SELF_ONLY privacy option', async () => {
    mockCreatorInfo();
    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [
          {
            platform: 'TIKTOK',
            ref: 'open_1',
            privacyLevel: 'FOLLOWERS',
            brandedContent: true,
            publishOptions: { ...baseOptions, brandContent: true },
          },
        ],
      })
    ).resolves.toBeUndefined();
  });

  it('rejects advertising content without choosing a type', async () => {
    for (const brandedContent of [
      { brandedContent: true },
      { publishOptions: { ...baseOptions, brandedContent: true } },
    ]) {
      await expect(
        tiktokPublishService.validateTargetsPrivacy({
          companyId: 'cmp',
          targets: [
            {
              platform: 'TIKTOK',
              ref: 'open_1',
              privacyLevel: 'FOLLOWERS',
              ...brandedContent,
              publishOptions: {
                ...baseOptions,
                ...(brandedContent.publishOptions || {}),
              },
            },
          ],
        })
      ).rejects.toMatchObject({
        code: 'VALIDATION',
        message: 'اختر نوع المحتوى الإعلاني',
      });
    }
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
  });

  it.each([
    ['allowComment', { comment_disabled: true }, 'التعليقات'],
    ['allowDuet', { duet_disabled: true }, 'Duet'],
    ['allowStitch', { stitch_disabled: true }, 'Stitch'],
  ])('rejects %s when the account disabled it', async (key, flags, label) => {
    mockCreatorInfo(flags);
    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [
          {
            platform: 'TIKTOK',
            ref: 'open_1',
            privacyLevel: 'FOLLOWERS',
            publishOptions: { ...baseOptions, [key]: true },
          },
        ],
      })
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      message: expect.stringContaining(label),
    });
  });
});
