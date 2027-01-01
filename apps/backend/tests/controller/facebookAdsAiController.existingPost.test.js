/** Publishing an EXISTING_POST + OUTCOME_ENGAGEMENT (Messages) draft preserves objective and postId. */
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  getSharedPrismaClientAsync: jest.fn(),
  executeWithRetry: (run) => run(),
}));
jest.mock('../../controller/facebookAdsController', () => ({ createFullAd: jest.fn() }));
jest.mock('../../controller/facebookAds/_shared/tokens', () => ({ getCompanyAdsAccessToken: jest.fn() }));
jest.mock('../../services/facebookAdsService', () => jest.fn());

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const facebookAdsController = require('../../controller/facebookAdsController');
const draftService = require('../../services/facebookAdsAiDraftService');
const adVerificationService = require('../../services/adVerificationService');
const controller = require('../../controller/facebookAdsAiController');

describe('facebookAdsAiController.publishDraft EXISTING_POST & messaging (esc_426fac645659)', () => {
  let prisma;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    prisma = {
      facebookAdsAiDraft: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'draft_existing_1',
          companyId: 'c_ribat',
          status: 'DRAFT',
          productUrl: '',
          productSnapshot: JSON.stringify({ imageUrl: 'https://cdn.example/product.jpg' }),
          budgetAmount: 250,
          targetCountry: 'LY',
          ageMin: 22,
          ageMax: 45,
          createFullAdData: JSON.stringify({
            campaignName: 'Ribat Kids Dental Messages',
            adSetName: 'Libya Parents',
            adName: 'Reel 27 Dec',
            creativeType: 'EXISTING_POST',
            postId: '1326374173892679_999111',
            objective: 'OUTCOME_ENGAGEMENT',
            optimizationGoal: 'CONVERSATIONS',
            messagingChannels: ['MESSENGER', 'INSTAGRAM_DIRECT'],
            pageId: '1326374173892679',
            adAccountId: 'act_1007678321887103',
            imageUrl: null,
          }),
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      facebookAdAccount: {
        findFirst: jest.fn().mockResolvedValue({ currency: 'EGP' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      facebookPage: {
        findFirst: jest.fn().mockResolvedValue({ pageId: '1326374173892679' }),
      },
      storefrontSettings: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sf_1', facebookPixelId: '999888777' }),
      },
      facebookAdsPublishRequest: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    getSharedPrismaClient.mockReturnValue(prisma);
    draftService._prisma = prisma;
    adVerificationService._prisma = prisma;
    facebookAdsController.createFullAd.mockImplementation(async (req, res) =>
      res.json({
        success: true,
        data: {
          facebookIds: {
            campaignId: 'camp_meta_1',
            adSetId: 'adset_meta_1',
            adId: 'ad_meta_1',
            creativeId: 'creative_meta_1',
          },
        },
      }),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    draftService._prisma = null;
    adVerificationService._prisma = null;
  });

  test('does not overwrite OUTCOME_ENGAGEMENT or hydrate product image when publishing EXISTING_POST draft', async () => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        this.body = data;
        return this;
      },
    };

    await controller.publishDraft(
      { user: { companyId: 'c_ribat', id: 'user_1' }, params: { draftId: 'draft_existing_1' }, body: {} },
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(facebookAdsController.createFullAd).toHaveBeenCalledTimes(1);

    const publishedPayload = facebookAdsController.createFullAd.mock.calls[0][0].body;
    expect(publishedPayload.creativeType).toBe('EXISTING_POST');
    expect(publishedPayload.postId).toBe('1326374173892679_999111');
    expect(publishedPayload.objective).toBe('OUTCOME_ENGAGEMENT');
    expect(publishedPayload.optimizationGoal).toBe('CONVERSATIONS');
    expect(publishedPayload.messagingChannels).toEqual(['MESSENGER', 'INSTAGRAM_DIRECT']);
    expect(publishedPayload.imageUrl).toBeNull();
    expect(publishedPayload.pixelId).toBeUndefined();
    expect(publishedPayload.conversionEvent).toBeUndefined();
    expect(publishedPayload.conversionLocation).toBeUndefined();
  });
});
