const facebookAdsAiDraftService = require('../../services/facebookAdsAiDraftService');

describe('facebookAdsAiDraftService video creative support (esc_032acc72d5ad)', () => {
  let mockPrisma;

  beforeEach(() => {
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

  test('createDraftRun persists SINGLE_VIDEO and resolves /uploads/media onto maxp.online', async () => {
    mockPrisma.facebookAdsAiDraftRun.create.mockImplementation(async ({ data }) => data);

    const run = await facebookAdsAiDraftService.createDraftRun({
      companyId: 'c_ribat',
      productUrl: 'https://ribat-ar.com',
      angles: [
        {
          angle: 'pain_point',
          campaign_name: 'Ribat B2B',
          adset_name: 'Egypt Doctors',
          ad_name: 'Reels 31 Dec',
          primary_text: 'هل لديك نظام حجز؟',
          headline: 'نظام حجز وملفات مرضى',
          video_url: '/uploads/media/media-reel-31.mp4',
        },
      ],
    });

    const createdDraft = run.drafts.create[0];
    const fullAdData = JSON.parse(createdDraft.createFullAdData);
    expect(fullAdData.creativeType).toBe('SINGLE_VIDEO');
    expect(fullAdData.videoUrl).toBe('https://maxp.online/uploads/media/media-reel-31.mp4');
  });

  test('updateDraft attaches videoUrl to existing DRAFT and switches creativeType to SINGLE_VIDEO', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_08c2ce99925345bb',
      companyId: 'c_ribat',
      status: 'DRAFT',
      productUrl: 'https://ribat-ar.com',
      headline: 'نظام حجز وإدارة عيادة مجاناً',
      primaryText: 'نص الإعلان',
      description: '',
      callToAction: 'LEARN_MORE',
      budgetAmount: 200,
      createFullAdData: JSON.stringify({
        creativeType: 'SINGLE_IMAGE',
        imageUrl: null,
        videoUrl: null,
        productUrl: 'https://ribat-ar.com',
      }),
    });
    mockPrisma.facebookAdsAiDraft.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      status: 'DRAFT',
      ...data,
    }));

    const updated = await facebookAdsAiDraftService.updateDraft('c_ribat', 'draft_08c2ce99925345bb', {
      videoUrl: '/uploads/media/media-reel-31.mp4',
    });

    const saved = JSON.parse(updated.createFullAdData);
    expect(saved.creativeType).toBe('SINGLE_VIDEO');
    expect(saved.videoUrl).toBe('https://maxp.online/uploads/media/media-reel-31.mp4');
    expect(saved.imageUrl).toBeNull();
  });

  test('updateDraft rejects updating a PUBLISHED draft', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_pub',
      companyId: 'c_ribat',
      status: 'PUBLISHED',
      facebookCampaignId: '12345',
    });

    await expect(
      facebookAdsAiDraftService.updateDraft('c_ribat', 'draft_pub', {
        videoUrl: 'https://maxp.online/uploads/media/vid.mp4',
      }),
    ).rejects.toThrow('لا يمكن تعديل مسودة تم نشرها');
    expect(mockPrisma.facebookAdsAiDraft.update).not.toHaveBeenCalled();
  });

  test('preparePublishPayload preserves SINGLE_VIDEO, videoUrl, and videoId', () => {
    const payload = facebookAdsAiDraftService.preparePublishPayload(
      {
        id: 'draft_08c2ce99925345bb',
        productUrl: 'https://ribat-ar.com',
        budgetAmount: 200,
        targetCountry: 'EG',
        ageMin: 25,
        ageMax: 55,
        createFullAdData: JSON.stringify({
          creativeType: 'SINGLE_VIDEO',
          videoUrl: '/uploads/media/media-reel-31.mp4',
          imageUrl: null,
        }),
      },
      {},
    );

    expect(payload.creativeType).toBe('SINGLE_VIDEO');
    expect(payload.videoUrl).toBe('https://maxp.online/uploads/media/media-reel-31.mp4');
    expect(payload.imageUrl).toBeNull();
  });
});
