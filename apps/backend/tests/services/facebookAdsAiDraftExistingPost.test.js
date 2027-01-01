jest.mock('axios');

const axios = require('axios');
const facebookAdsAiDraftService = require('../../services/facebookAdsAiDraftService');
const FacebookAdsService = require('../../services/facebookAdsService');

describe('EXISTING_POST & messaging ad draft support (esc_426fac645659)', () => {
  let mockPrisma;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = {
      facebookAdsAiDraftRun: {
        create: jest.fn(),
      },
      facebookAdsAiDraft: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };
    facebookAdsAiDraftService._prisma = mockPrisma;
  });

  afterEach(() => {
    facebookAdsAiDraftService._prisma = null;
  });

  test('createDraftRun accepts EXISTING_POST without productUrl and preserves messaging objective', async () => {
    mockPrisma.facebookAdsAiDraftRun.create.mockImplementation(async ({ data }) => data);

    const run = await facebookAdsAiDraftService.createDraftRun({
      companyId: 'c_ribat',
      pageId: '1326374173892679',
      angles: [
        {
          angle: 'existing_post',
          campaign_name: 'Ribat Kids Dental Messages',
          adset_name: 'Libya Parents',
          ad_name: 'Reel 27 Dec',
          post_id: '1326374173892679_999111',
          objective: 'MESSAGES',
          messaging_channels: ['MESSENGER', 'INSTAGRAM'],
          target_country: 'LY',
          budget_amount: 250,
        },
      ],
    });

    const createdDraft = run.drafts.create[0];
    const fullAdData = JSON.parse(createdDraft.createFullAdData);
    expect(fullAdData.creativeType).toBe('EXISTING_POST');
    expect(fullAdData.postId).toBe('1326374173892679_999111');
    expect(fullAdData.objective).toBe('OUTCOME_ENGAGEMENT');
    expect(fullAdData.optimizationGoal).toBe('CONVERSATIONS');
    expect(fullAdData.messagingChannels).toEqual(['MESSENGER', 'INSTAGRAM_DIRECT']);
    expect(fullAdData.imageUrl).toBeNull();
    expect(fullAdData.pixelId).toBeNull();
    expect(fullAdData.conversionEvent).toBeUndefined();
  });

  test('updateDraft attaches postId and switches creativeType to EXISTING_POST with messaging', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_test_1',
      companyId: 'c_ribat',
      status: 'DRAFT',
      productUrl: '',
      headline: '',
      primaryText: '',
      description: '',
      callToAction: 'SEND_MESSAGE',
      budgetAmount: 250,
      createFullAdData: JSON.stringify({
        creativeType: 'SINGLE_IMAGE',
        imageUrl: null,
        objective: 'OUTCOME_SALES',
      }),
    });
    mockPrisma.facebookAdsAiDraft.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      status: 'DRAFT',
      ...data,
    }));

    const updated = await facebookAdsAiDraftService.updateDraft('c_ribat', 'draft_test_1', {
      postId: '1326374173892679_999111',
      objective: 'MESSAGES',
      messagingChannels: ['MESSENGER', 'INSTAGRAM'],
    });

    const saved = JSON.parse(updated.createFullAdData);
    expect(saved.creativeType).toBe('EXISTING_POST');
    expect(saved.postId).toBe('1326374173892679_999111');
    expect(saved.objective).toBe('OUTCOME_ENGAGEMENT');
    expect(saved.optimizationGoal).toBe('CONVERSATIONS');
    expect(saved.messagingChannels).toEqual(['MESSENGER', 'INSTAGRAM_DIRECT']);
    expect(saved.imageUrl).toBeNull();
  });

  test('preparePublishPayload preserves EXISTING_POST, postId, and OUTCOME_ENGAGEMENT without hydrating snapshot image', () => {
    const payload = facebookAdsAiDraftService.preparePublishPayload(
      {
        id: 'draft_test_1',
        productUrl: '',
        productSnapshot: JSON.stringify({ imageUrl: 'https://cdn.example/product.jpg' }),
        budgetAmount: 250,
        targetCountry: 'LY',
        ageMin: 22,
        ageMax: 45,
        createFullAdData: JSON.stringify({
          creativeType: 'EXISTING_POST',
          postId: '1326374173892679_999111',
          objective: 'OUTCOME_ENGAGEMENT',
          optimizationGoal: 'CONVERSATIONS',
          messagingChannels: ['MESSENGER', 'INSTAGRAM_DIRECT'],
          imageUrl: null,
        }),
      },
      {},
    );

    expect(payload.creativeType).toBe('EXISTING_POST');
    expect(payload.postId).toBe('1326374173892679_999111');
    expect(payload.objective).toBe('OUTCOME_ENGAGEMENT');
    expect(payload.optimizationGoal).toBe('CONVERSATIONS');
    expect(payload.messagingChannels).toEqual(['MESSENGER', 'INSTAGRAM_DIRECT']);
    expect(payload.imageUrl).toBeNull();
    expect(payload.pixelId).toBeNull();
    expect(payload.conversionEvent).toBeUndefined();
  });

  test('FacebookAdsService.createAdSet maps INSTAGRAM + MESSENGER to MESSAGING_INSTAGRAM_DIRECT_MESSENGER with promoted_object.page_id', async () => {
    axios.post.mockResolvedValue({ data: { id: 'adset-msg-1' } });
    const service = new FacebookAdsService('token', '123456789');

    const res = await service.createAdSet('camp-1', {
      name: 'Messages AdSet',
      status: 'PAUSED',
      budgetType: 'DAILY',
      budgetAmount: 250,
      optimizationGoal: 'CONVERSATIONS',
      pageId: '1326374173892679',
      messagingChannels: ['MESSENGER', 'INSTAGRAM'],
      targeting: { locations: ['LY'] },
    });

    expect(res.success).toBe(true);
    const adSetPayload = axios.post.mock.calls[0][1];
    expect(adSetPayload.optimization_goal).toBe('CONVERSATIONS');
    expect(adSetPayload.destination_type).toBe('MESSAGING_INSTAGRAM_DIRECT_MESSENGER');
    expect(adSetPayload.promoted_object).toEqual({ page_id: '1326374173892679' });
  });

  test('FacebookAdsService.getPagePublishedPosts returns objectStoryId, videoUrl, and merges video_reels', async () => {
    axios.get
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: '1326374173892679_111',
              message: 'بوست عادي',
              created_time: '2026-12-28T10:00:00+0000',
              full_picture: 'https://cdn.example/pic.jpg',
              permalink_url: 'https://facebook.com/111',
              attachments: { data: [{ media_type: 'photo', type: 'photo', target: { id: '111' } }] },
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            {
              id: '999111',
              description: '27 ديسمبر — قصة أسنان الأطفال',
              created_time: '2026-12-27T18:00:00+0000',
              permalink_url: 'https://facebook.com/reel/999111',
              source: 'https://video.example/reel.mp4',
              thumbnails: { data: [{ uri: 'https://cdn.example/reel-thumb.jpg' }] },
            },
          ],
        },
      });

    const service = new FacebookAdsService('token', '123456789');
    const res = await service.getPagePublishedPosts('1326374173892679', 25);

    expect(res.success).toBe(true);
    expect(res.posts).toHaveLength(2);
    expect(res.posts[1]).toMatchObject({
      id: '1326374173892679_999111',
      objectStoryId: '1326374173892679_999111',
      mediaType: 'reel',
      videoId: '999111',
      videoUrl: 'https://video.example/reel.mp4',
    });
  });
});
