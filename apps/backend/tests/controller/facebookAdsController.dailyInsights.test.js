/** The sync button and the ad page save numbers day by day. */
jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn(), create: jest.fn(() => ({})) }));
const mockPrisma = {
  // As the shared client does: it takes a function, and refuses a list of queries.
  $transaction: jest.fn(async (work) => {
    if (typeof work !== 'function') throw new Error('array-form $transaction is not supported');
    return work(mockPrisma);
  }),
  company: { findUnique: jest.fn().mockResolvedValue({ facebookAdsAccessToken: 'token' }) },
  facebookAdAccount: {
    findFirst: jest.fn().mockResolvedValue({ id: 'acc', accountId: '9', isActive: true, timezone: 'Africa/Cairo' }),
    findUnique: jest.fn().mockResolvedValue({ settings: null }),
    updateMany: jest.fn(),
    findMany: jest.fn(),
  },
  facebookAd: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
  facebookAdInsight: { deleteMany: jest.fn(), createMany: jest.fn(), findMany: jest.fn().mockResolvedValue([{ id: 'saved' }]) },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma) }));
jest.mock('../../services/facebookSystemUserTokenService', () => ({
  resolveSystemUserDirectToken: jest.fn(async (_companyId, token) => token),
}));

const axios = require('axios');
const FacebookAdsService = require('../../services/facebookAdsService');
const controller = require('../../controller/facebookAdsController');

const day = (ad_id, date_start) => ({ ad_id, date_start, date_stop: date_start, spend: '10' });
const response = () => ({ status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

beforeEach(() => {
  mockPrisma.facebookAdInsight.createMany.mockClear();
  mockPrisma.facebookAdInsight.deleteMany.mockClear();
  axios.get.mockReset();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const savedRows = () => mockPrisma.facebookAdInsight.createMany.mock.calls.flatMap(([{ data }]) => data.map((r) => [r.adId, r.date.toISOString().slice(0, 10)]));

it('reads every page, day by day', async () => {
  axios.get
    .mockResolvedValueOnce({ data: { data: [day('1', '2026-12-01')], paging: { next: 'https://next.test' } } })
    .mockResolvedValueOnce({ data: { data: [day('1', '2026-12-02')], paging: {} } });
  const result = await new FacebookAdsService('token').getDailyAdInsights('act_9', { since: '2026-12-01', until: '2026-12-02' });
  expect(result.data).toHaveLength(2);
  expect(axios.get.mock.calls[0][1].params).toMatchObject({ level: 'ad', time_increment: 1 });
  expect(axios.get.mock.calls[1]).toEqual(['https://next.test', expect.objectContaining({ params: undefined })]);
});

it('returns nothing when a page fails, so half an answer never replaces saved days', async () => {
  axios.get
    .mockResolvedValueOnce({ data: { data: [day('1', '2026-12-01')], paging: { next: 'https://next.test' } } })
    .mockRejectedValueOnce(new Error('timeout'));
  expect(await new FacebookAdsService('token').getDailyAdInsights('act_9', { since: 'a', until: 'b' })).toEqual({ success: false, error: 'timeout' });
});

it('saves one row per day from the ad page', async () => {
  mockPrisma.facebookAd.findFirst.mockResolvedValue({ id: 'ad1', facebookAdId: '1' });
  axios.get.mockResolvedValue({ data: { data: [day('1', '2026-12-01'), day('1', '2026-12-02')] } });
  const res = response();
  await controller.syncAdInsights({ user: { companyId: 'c1' }, params: { adId: 'ad1' }, body: { startDate: '2026-12-01', endDate: '2026-12-31' } }, res);
  expect(res.body).toMatchObject({ success: true, data: [{ id: 'saved' }] });
  expect(savedRows()).toEqual([['ad1', '2026-12-01'], ['ad1', '2026-12-02']]);
  expect(mockPrisma.facebookAdInsight.deleteMany.mock.calls[0][0].where.adId).toEqual({ in: ['ad1'] });
});

describe('the sync button', () => {
  const sync = async (insights, campaigns = async () => ({ data: { data: [] } })) => {
    mockPrisma.facebookAd.findMany.mockResolvedValue([{ id: 'ad1', facebookAdId: '1' }]);
    axios.get.mockImplementation(async (url) => {
      if (url.includes('/insights')) return insights();
      return url.includes('/campaigns') ? campaigns() : { data: { data: [] } };
    });
    const res = response();
    await controller.syncFromFacebook({ user: { companyId: 'c1' }, body: { adAccountId: '9' } }, res);
    return res.body;
  };
  const kept = () => JSON.parse(mockPrisma.facebookAdAccount.updateMany.mock.calls.at(-1)[0].data.settings);
  beforeEach(() => {
    mockPrisma.facebookAdAccount.updateMany.mockClear();
    mockPrisma.facebookAdAccount.findUnique.mockResolvedValue({ settings: '{"hidden":false,"syncProblem":{"reason":"BUSY"}}' });
  });

  it('keeps why Facebook refused the account', async () => {
    const refused = Object.assign(new Error('400'), { response: { data: { error: { code: 200, message: 'Ad account owner has NOT grant ads_read' } } } });
    const body = await sync(async () => ({ data: { data: [] } }), async () => { throw refused; });
    expect(body.success).toBe(false);
    expect(kept()).toMatchObject({ hidden: false, syncProblem: { reason: 'NO_PERMISSION', message: 'Ad account owner has NOT grant ads_read' } });
  });

  it('clears it once a sync works', async () => {
    await sync(async () => ({ data: { data: [] } }));
    expect(kept()).toEqual({ hidden: false, insightsSyncedAt: expect.any(String) });
  });

  it('still answers when the reason cannot be kept', async () => {
    mockPrisma.facebookAdAccount.updateMany.mockRejectedValueOnce(new Error('database'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const body = await sync(async () => ({ data: { data: [] } }), async () => { throw new Error('timeout'); });
    expect(body).toMatchObject({ success: false, error: 'timeout' });
  });

  it('the account list tells the page', async () => {
    mockPrisma.facebookAdAccount.findMany.mockResolvedValue([
      { id: 'acc', accountId: '9', name: 'x', currency: 'EGP', isActive: true, settings: '{"syncProblem":{"reason":"LOGIN_EXPIRED"}}' },
    ]);
    const list = async () => {
      const res = response();
      await controller.getAdAccounts({ user: { companyId: 'c1' }, query: {} }, res);
      return res.body.data.map((account) => [account.account_id, account.syncProblem?.reason]);
    };
    axios.get.mockResolvedValue({ data: { data: [{ id: 'act_9', account_id: '9', name: 'x' }, { id: 'act_8', account_id: '8', name: 'y' }] } });
    expect(await list()).toEqual([['9', 'LOGIN_EXPIRED'], ['8', undefined]]);
    axios.get.mockRejectedValue(new Error('refused'));
    expect(await list()).toEqual([['9', 'LOGIN_EXPIRED']]);
  });

  it('saves the numbers of the account with its campaigns', async () => {
    const body = await sync(async () => ({ data: { data: [day('1', '2026-12-24')] } }));
    expect(body.meta.insights).toMatchObject({ success: true, saved: 1 });
    expect(savedRows()).toEqual([['ad1', '2026-12-24']]);
  });

  it('still syncs the campaigns when the numbers fail, and says so', async () => {
    const body = await sync(async () => { throw new Error('too much data'); });
    expect(body.success).toBe(true);
    expect(body.meta.insights).toEqual({ success: false, error: 'too much data' });
  });
});
