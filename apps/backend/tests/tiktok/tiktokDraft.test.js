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

const tiktokOAuthService = require('../../services/tiktok/tiktokOAuthService');
const tiktokPublishService = require('../../services/tiktok/tiktokPublishService');

const account = {
  id: 'acc-a',
  companyId: 'cmp',
  openId: 'open_a',
  displayName: 'Account A',
  status: 'connected',
};

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.TIKTOK_DIRECT_POST_AUDITED;
  global.__mockDb = {
    tikTokAccount: {
      findUnique: jest.fn(async ({ where }) => (where.id === 'acc-a' ? account : null)),
      findFirst: jest.fn(async () => account),
    },
    tikTokPost: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }) => ({ id: 'tt-post-1', ...data })),
      update: jest.fn(async ({ data }) => ({ id: 'tt-post-1', ...data })),
    },
  };
  tiktokOAuthService.getAccount.mockResolvedValue(account);
  tiktokOAuthService.getValidAccessToken.mockResolvedValue('access_tok');
});

afterAll(() => {
  delete process.env.TIKTOK_DIRECT_POST_AUDITED;
});

describe('TikTok draft (inbox) publishing', () => {
  it('initDraft posts only source_info to the inbox endpoint without privacy_level', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_draft_1' },
    });

    const post = await tiktokPublishService.initDraft({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
      caption: 'الوصف مش بيتبعت',
    });

    const sent = tiktokOAuthService.tiktokApi.mock.calls[0][0];
    expect(sent.method).toBe('POST');
    expect(sent.url).toBe('/v2/post/publish/inbox/video/init/');
    expect(sent.data).toEqual({
      source_info: { source: 'PULL_FROM_URL', video_url: 'https://maxp.online/uploads/a.mp4' },
    });
    expect(sent.data.post_info).toBeUndefined();
    expect(JSON.stringify(sent.data)).not.toContain('privacy_level');
    expect(global.__mockDb.tikTokPost.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        publishId: 'pub_draft_1',
        status: 'PROCESSING',
        metadata: JSON.stringify({ mode: 'DRAFT' }),
        accountId: 'acc-a',
      }),
    });
    expect(JSON.parse(post.metadata)).toEqual({ mode: 'DRAFT' });
  });

  it('initDraft reuses an existing tikTokPost row for the same publishId', async () => {
    global.__mockDb.tikTokPost.findFirst.mockResolvedValue({ id: 'existing-row' });
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { publish_id: 'pub_draft_duplicate' },
    });

    await tiktokPublishService.initDraft({
      companyId: 'cmp',
      account,
      videoUrl: 'https://maxp.online/uploads/a.mp4',
    });

    expect(global.__mockDb.tikTokPost.create).not.toHaveBeenCalled();
    expect(global.__mockDb.tikTokPost.update).toHaveBeenCalledWith({
      where: { id: 'existing-row' },
      data: expect.objectContaining({ publishId: 'pub_draft_duplicate' }),
    });
  });

  it('maps spam_risk_too_many_pending_share to Arabic and marks it permanent', async () => {
    tiktokOAuthService.tiktokApi.mockRejectedValue({
      response: {
        data: {
          error: { code: 'spam_risk_too_many_pending_share', message: 'too many pending' },
        },
      },
    });

    await expect(
      tiktokPublishService.initDraft({
        companyId: 'cmp',
        account,
        videoUrl: 'https://maxp.online/uploads/a.mp4',
      })
    ).rejects.toMatchObject({
      code: 'spam_risk_too_many_pending_share',
      message: 'فيه مسودات كتير مستنية في تيك توك، كمّلها أو احذفها الأول',
      permanent: true,
    });
  });

  it('draft targets skip creator_info, privacy and publishOptions validation', async () => {
    global.__mockDb.tikTokAccount.findFirst.mockResolvedValue(null);
    global.__mockDb.tikTokAccount.findUnique.mockResolvedValue(null);

    await expect(
      tiktokPublishService.validateTargetsPrivacy({
        companyId: 'cmp',
        targets: [
          {
            platform: 'TIKTOK',
            ref: 'missing_account',
            publishOptions: { mode: 'DRAFT' },
          },
        ],
      })
    ).resolves.toBeUndefined();
    expect(global.__mockDb.tikTokAccount.findFirst).not.toHaveBeenCalled();
    expect(global.__mockDb.tikTokAccount.findUnique).not.toHaveBeenCalled();
    expect(tiktokOAuthService.tiktokApi).not.toHaveBeenCalled();
  });

  it('getCreatorInfo returns directPostAudited from TIKTOK_DIRECT_POST_AUDITED', async () => {
    const apiResponse = {
      data: { privacy_level_options: ['SELF_ONLY'] },
      error: { code: 'ok' },
    };

    tiktokOAuthService.tiktokApi.mockResolvedValue(apiResponse);
    const off = await tiktokPublishService.getCreatorInfo({
      companyId: 'cmp',
      accountRef: 'open_a',
    });
    expect(off.directPostAudited).toBe(false);

    process.env.TIKTOK_DIRECT_POST_AUDITED = 'true';
    const on = await tiktokPublishService.getCreatorInfo({
      companyId: 'cmp',
      accountRef: 'open_a',
    });
    expect(on.directPostAudited).toBe(true);

    process.env.TIKTOK_DIRECT_POST_AUDITED = '1';
    const notExact = await tiktokPublishService.getCreatorInfo({
      companyId: 'cmp',
      accountRef: 'open_a',
    });
    expect(notExact.directPostAudited).toBe(false);
  });

  it('treats SEND_TO_USER_INBOX as success for drafts only', async () => {
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { status: 'SEND_TO_USER_INBOX' },
      error: { code: 'ok' },
    });
    const draftRow = {
      id: 'tt-draft',
      companyId: 'cmp',
      accountId: 'acc-a',
      publishId: 'pub_draft',
      metadata: JSON.stringify({ mode: 'DRAFT' }),
    };

    await tiktokPublishService.pollStatus(global.__mockDb, draftRow);
    expect(global.__mockDb.tikTokPost.update).toHaveBeenLastCalledWith({
      where: { id: 'tt-draft' },
      data: expect.objectContaining({ status: 'PUBLISHED' }),
    });

    global.__mockDb.tikTokPost.update.mockClear();
    const directRow = {
      id: 'tt-direct',
      companyId: 'cmp',
      accountId: 'acc-a',
      publishId: 'pub_direct',
      metadata: JSON.stringify({ privacyLevel: 'PUBLIC_TO_EVERYONE' }),
    };

    await tiktokPublishService.pollStatus(global.__mockDb, directRow);
    const args = global.__mockDb.tikTokPost.update.mock.calls[0][0];
    expect(args.data.status).toBe('FAILED');
    expect(args.data.status).not.toBe('PUBLISHED');
    expect(args.data.errorMessage).toBeTruthy();
  });

  it('pollStatus uses the post accountId instead of the latest company account', async () => {
    const accountA = { ...account, id: 'acc-a' };
    const accountB = { ...account, id: 'acc-b', openId: 'open_b', displayName: 'Account B' };
    global.__mockDb.tikTokAccount.findUnique.mockImplementation(async ({ where }) =>
      where.id === 'acc-a' ? accountA : null
    );
    tiktokOAuthService.getAccount.mockResolvedValue(accountB);
    tiktokOAuthService.getValidAccessToken.mockImplementation(async (acc) =>
      acc.id === 'acc-a' ? 'token_a' : 'token_b'
    );
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { status: 'PUBLISHED' },
      error: { code: 'ok' },
    });

    await tiktokPublishService.pollStatus(global.__mockDb, {
      id: 'tt-1',
      companyId: 'cmp',
      accountId: 'acc-a',
      publishId: 'pub_1',
    });

    expect(global.__mockDb.tikTokAccount.findUnique).toHaveBeenCalledWith({
      where: { id: 'acc-a' },
    });
    expect(tiktokOAuthService.getValidAccessToken).toHaveBeenCalledWith(accountA, 'cmp');
    expect(tiktokOAuthService.tiktokApi).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token_a' }),
      })
    );
  });

  it('pollStatus falls back to the latest account when accountId is missing or not found', async () => {
    const latest = { ...account, id: 'latest-account' };
    tiktokOAuthService.getAccount.mockResolvedValue(latest);
    tiktokOAuthService.getValidAccessToken.mockResolvedValue('latest_token');
    tiktokOAuthService.tiktokApi.mockResolvedValue({
      data: { status: 'PUBLISHED' },
      error: { code: 'ok' },
    });

    await tiktokPublishService.pollStatus(global.__mockDb, {
      id: 'tt-2',
      companyId: 'cmp',
      accountId: 'missing-account',
      publishId: 'pub_2',
    });
    expect(tiktokOAuthService.getAccount).toHaveBeenCalledWith('cmp');
    expect(tiktokOAuthService.getValidAccessToken).toHaveBeenCalledWith(latest, 'cmp');

    tiktokOAuthService.getAccount.mockClear();
    await tiktokPublishService.pollStatus(global.__mockDb, {
      id: 'tt-3',
      companyId: 'cmp',
      publishId: 'pub_3',
    });
    expect(tiktokOAuthService.getAccount).toHaveBeenCalledWith('cmp');
  });
});
