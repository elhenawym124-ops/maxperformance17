/** Starting, pausing and re-budgeting a campaign from the media buyer agent, and publishing its drafts. */
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  getSharedPrismaClientAsync: jest.fn(),
  executeWithRetry: (run) => run(),
}));
jest.mock('../../controller/facebookAdsController', () => ({ createFullAd: jest.fn() }));
jest.mock('../../controller/facebookAds/_shared/tokens', () => ({ getCompanyAdsAccessToken: jest.fn() }));
jest.mock('../../services/facebookAdsService', () => jest.fn());
jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn(), create: jest.fn(() => ({})) }));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { getCompanyAdsAccessToken } = require('../../controller/facebookAds/_shared/tokens');
const FacebookAdsService = require('../../services/facebookAdsService');
const facebookAdsController = require('../../controller/facebookAdsController');
const draftService = require('../../services/facebookAdsAiDraftService');
const adVerificationService = require('../../services/adVerificationService');
const controller = require('../../controller/facebookAdsAiController');

const META_ID = '120200000000001';
const campaigns = [{ id: 'camp_a', companyId: 'company_a', facebookCampaignId: META_ID }];

let prisma;
let ads;

const call = async (handler, { user = { companyId: 'company_a' }, headers = {}, params = { campaignId: META_ID }, body = {} } = {}) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await handler({ user, headers, params, body }, res);
  return res;
};
const onMeta = (campaign) => axios.get.mockResolvedValue({ data: campaign });
const adSet = (id, extra = {}) => ({ id, name: `set ${id}`, status: 'ACTIVE', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  prisma = {
    facebookCampaign: {
      findFirst: jest.fn(async ({ where }) => campaigns.find((c) => c.companyId === where.companyId
        && where.OR.some((o) => o.id === c.id || o.facebookCampaignId === c.facebookCampaignId)) || null),
      updateMany: jest.fn(),
    },
    facebookAdset: { updateMany: jest.fn() },
    facebookAd: { updateMany: jest.fn() },
    facebookAdsAiDraft: { findFirst: jest.fn(), update: jest.fn() },
    facebookAdAccount: { findFirst: jest.fn().mockResolvedValue({ currency: 'EGP' }), findMany: jest.fn().mockResolvedValue([]) },
    facebookPage: { findFirst: jest.fn().mockResolvedValue({ pageId: 'page_1' }) },
    product: { findFirst: jest.fn() },
    facebookAdsPublishRequest: { findMany: jest.fn().mockResolvedValue([]) },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  draftService._prisma = prisma;
  adVerificationService._prisma = prisma;
  getCompanyAdsAccessToken.mockResolvedValue('token');
  ads = {
    baseUrl: 'https://graph.test', accessToken: 'token',
    updateCampaign: jest.fn().mockResolvedValue({ success: true }),
    updateAdSet: jest.fn().mockResolvedValue({ success: true }),
    updateAd: jest.fn().mockResolvedValue({ success: true }),
  };
  FacebookAdsService.mockImplementation(() => ads);
});
afterEach(() => jest.restoreAllMocks());

describe('company check', () => {
  const intruder = { user: { companyId: 'company_b' }, headers: { 'x-company-id': 'company_a' } };

  it.each([
    ['status', () => controller.updateCampaignStatus, { status: 'PAUSED' }],
    ['budget', () => controller.updateCampaignBudget, { daily_budget: 300 }],
  ])('a company header does not reach another company campaign (%s)', async (_name, handler, body) => {
    const res = await call(handler(), { ...intruder, body });
    expect(res.statusCode).toBe(404);
    expect(getCompanyAdsAccessToken).not.toHaveBeenCalled();
    expect(ads.updateCampaign).not.toHaveBeenCalled();
  });
});

describe('budget', () => {
  const setBudget = (daily_budget, extra = {}) => call(controller.updateCampaignBudget, { body: { daily_budget, ...extra } });

  it('changes the campaign when the campaign holds the budget', async () => {
    onMeta({ daily_budget: '30000', adsets: { data: [adSet('1'), adSet('2')] } });
    const res = await setBudget(400);
    expect(res.body).toMatchObject({ success: true, daily_budget: 400, previous_daily_budget: 300 });
    expect(ads.updateCampaign).toHaveBeenCalledWith(META_ID, { daily_budget: 40000 });
    expect(ads.updateAdSet).not.toHaveBeenCalled();
  });

  it('changes the ad set when the ad set holds the budget', async () => {
    onMeta({ adsets: { data: [adSet('1', { daily_budget: '30000' }), adSet('2', { status: 'PAUSED', daily_budget: '90000' })] } });
    const res = await setBudget(400);
    expect(res.body.success).toBe(true);
    expect(ads.updateAdSet).toHaveBeenCalledWith('1', { budgetType: 'DAILY', budgetAmount: 400 });
    expect(ads.updateCampaign).not.toHaveBeenCalled();
  });

  it.each([
    ['several running ad sets', [adSet('1', { daily_budget: '30000' }), adSet('2', { daily_budget: '30000' })]],
    ['a running ad set with a lifetime budget', [adSet('1'), adSet('2', { status: 'PAUSED', daily_budget: '30000' })]],
    ['no ad sets', []],
  ])('changes nothing with %s', async (_name, data) => {
    onMeta({ adsets: { data } });
    expect((await setBudget(400)).statusCode).toBe(409);
    expect(ads.updateAdSet).not.toHaveBeenCalled();
    expect(ads.updateCampaign).not.toHaveBeenCalled();
  });

  it('refuses a jump above three times the live budget, and says why', async () => {
    onMeta({ adsets: { data: [adSet('1', { daily_budget: '30000' })] } });
    const res = await setBudget(1000);
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toContain('قفزة ميزانية حادة');
    expect(ads.updateAdSet).not.toHaveBeenCalled();
    expect((await setBudget(900)).body.success).toBe(true);
  });

  it('changes nothing when Meta cannot be read', async () => {
    axios.get.mockRejectedValue({ response: { data: { error: { message: 'expired' } } } });
    const res = await setBudget(400);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('expired');
    expect(ads.updateCampaign).not.toHaveBeenCalled();
  });
});

describe('status', () => {
  const setStatus = (status) => call(controller.updateCampaignStatus, { body: { status } });
  const PAUSED = 'PAUSED';

  it('starts a freshly published draft: its ad set, its ad, then the campaign', async () => {
    onMeta({ adsets: { data: [adSet('1', { status: PAUSED, ads: { data: [{ id: '9', status: PAUSED }] } })] } });
    expect((await setStatus('ACTIVE')).body.success).toBe(true);
    expect(ads.updateAdSet).toHaveBeenCalledWith('1', { status: 'ACTIVE' });
    expect(ads.updateAd).toHaveBeenCalledWith('9', { status: 'ACTIVE' });
    expect(ads.updateCampaign.mock.invocationCallOrder[0]).toBeGreaterThan(ads.updateAd.mock.invocationCallOrder[0]);
  });

  it('leaves ads paused by hand paused, and says so', async () => {
    onMeta({ adsets: { data: [adSet('1', { ads: { data: [{ id: '8', status: 'ACTIVE' }, { id: '9', status: PAUSED }] } })] } });
    const res = await setStatus('ACTIVE');
    expect(res.body.message).toContain('إعلانات: 1');
    expect(ads.updateAd).not.toHaveBeenCalled();
    expect(ads.updateCampaign).toHaveBeenCalledWith(META_ID, { status: 'ACTIVE' });
  });

  it('keeps the campaign off when its ad cannot start', async () => {
    onMeta({ adsets: { data: [adSet('1', { ads: { data: [{ id: '9', status: PAUSED }] } })] } });
    ads.updateAd.mockResolvedValue({ success: false, error: { error: { message: 'rejected' } } });
    const res = await setStatus('ACTIVE');
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('rejected');
    expect(ads.updateCampaign).not.toHaveBeenCalled();
  });

  it('pauses the campaign only, without reading or touching its ads', async () => {
    expect((await setStatus(PAUSED)).body.success).toBe(true);
    expect(axios.get).not.toHaveBeenCalled();
    expect(prisma.facebookAdset.updateMany).not.toHaveBeenCalled();
  });
});

describe('publishing a draft', () => {
  const publish = async ({ budgetAmount = 300, currency = 'EGP', product = { id: 'p1', name: 'كوتشي', stock: 5, isActive: true }, draft = {}, tries = [], answer = { success: true } } = {}) => {
    prisma.facebookAdsPublishRequest.findMany.mockResolvedValue(tries);
    prisma.facebookAdAccount.findFirst.mockResolvedValue({ currency });
    prisma.product.findFirst.mockResolvedValue(product);
    prisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'd1', companyId: 'company_a', status: 'DRAFT', campaignName: 'حملة الشتاء', budgetAmount,
      productSnapshot: JSON.stringify({ id: 'p1', name: 'كوتشي' }),
      createFullAdData: JSON.stringify({ productId: 'p1', adAccountId: 'act_1', pixelId: 'px', imageUrl: 'https://x.test/a.png' }),
      ...draft,
    });
    facebookAdsController.createFullAd.mockImplementation(async (req, res) => res.json(answer));
    return call(controller.publishDraft, { params: { draftId: 'd1' } });
  };
  const sentBudget = () => facebookAdsController.createFullAd.mock.calls[0][0].body.budgetAmount;
  const requestId = () => facebookAdsController.createFullAd.mock.calls.at(-1)[0].body.clientRequestId;

  it.each([
    ['published', { draft: { status: 'PUBLISHED', facebookCampaignId: META_ID } }],
    ['published, then its campaign was started', { draft: { status: 'ACTIVE', facebookCampaignId: META_ID } }],
    ['on Meta, but the draft was never marked', { tries: [{ status: 'SUCCEEDED', facebookCampaignId: META_ID }] }],
    ['on Meta, but not saved here', { tries: [{ status: 'LOCAL_SAVE_FAILED', facebookCampaignId: META_ID }] }],
  ])('does not publish a draft that is already %s', async (_name, state) => {
    const res = await publish(state);
    expect(res.statusCode).toBe(400);
    expect(res.body.campaignId).toBe(META_ID);
    expect(facebookAdsController.createFullAd).not.toHaveBeenCalled();
  });

  it('uses one request id until a try fails for certain', async () => {
    const live = { status: 'IN_PROGRESS', lockExpiresAt: new Date(Date.now() + 60000) };
    await publish();
    const first = requestId();
    await publish({ tries: [live] });
    expect(requestId()).toBe(first);
    await publish({ tries: [{ status: 'FAILED' }] });
    const second = requestId();
    expect(second).not.toBe(first);
    await publish({ tries: [{ status: 'FAILED' }, live] });
    expect(requestId()).toBe(second);
  });

  it('stops when an earlier try was sent and never answered', async () => {
    const res = await publish({ tries: [{ status: 'IN_PROGRESS', lockExpiresAt: new Date(Date.now() - 1000) }] });
    expect(res.statusCode).toBe(409);
    expect(facebookAdsController.createFullAd).not.toHaveBeenCalled();
  });

  it('marks the draft published when Meta made the ad but saving it here failed', async () => {
    const res = await publish({ answer: { success: true, warning: 'not saved', facebookIds: { campaignId: META_ID } } });
    expect(prisma.facebookAdsAiDraft.update.mock.calls[0][0].data).toMatchObject({ status: 'PUBLISHED', facebookCampaignId: META_ID });
    expect(res.body.data.facebookIds.campaignId).toBe(META_ID);
  });

  it.each([[100, 'EGP'], [20, 'USD']])('sends the approved budget unchanged (%s %s)', async (budgetAmount, currency) => {
    await publish({ budgetAmount, currency });
    expect(sentBudget()).toBe(budgetAmount);
  });

  it('checks the stock of the advertised product, and says why it refuses', async () => {
    const res = await publish({ product: { id: 'p1', name: 'كوتشي', stock: 0, isActive: true } });
    expect(prisma.product.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', companyId: 'company_a' });
    expect(res.statusCode).toBe(422);
    expect(res.body.error).toContain('نفاد المخزون');
    expect(facebookAdsController.createFullAd).not.toHaveBeenCalled();
  });

  it.each([
    ['a variant in stock', { productVariants: [{ stock: 0 }, { stock: 3 }] }],
    ['a pre-order product', { isPreOrder: true }],
    ['stock not tracked', { trackInventory: false }],
  ])('publishes with zero product stock and %s', async (_name, extra) => {
    await publish({ product: { id: 'p1', name: 'كوتشي', stock: 0, isActive: true, ...extra } });
    expect(facebookAdsController.createFullAd).toHaveBeenCalled();
  });
});
