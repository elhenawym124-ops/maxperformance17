/** Ad numbers are saved one row per ad per day, once a day, without anyone pressing sync. */
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
jest.mock('../../controller/facebookAds/sync', () => ({ syncFromFacebook: jest.fn() }));
jest.mock('../../services/tenantContext', () => ({ run: jest.fn((_companyId, work) => work()) }));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { syncFromFacebook } = require('../../controller/facebookAds/sync');
const tenantContext = require('../../services/tenantContext');
const { lastDays, syncAccountInsights, syncDueAccounts } = require('../../services/facebookAdInsightsSyncService');

const NOW = new Date('2026-12-25T10:00:00Z');
const day = (ad_id, date_start, spend) => ({ ad_id, date_start, date_stop: date_start, spend: String(spend), impressions: '10' });

let prisma;
let accounts;
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  accounts = [];
  prisma = {
    $transaction: jest.fn((writes) => Promise.all(writes)),
    facebookAd: { findMany: jest.fn().mockResolvedValue([]) },
    facebookAdInsight: { deleteMany: jest.fn(), createMany: jest.fn() },
    facebookAdAccount: {
      findMany: jest.fn(async () => accounts),
      findUnique: jest.fn(async ({ where }) => accounts.find((a) => a.id === where.id)),
      updateMany: jest.fn(async ({ where, data }) => {
        const account = accounts.find((a) => a.id === where.id && a.settings === where.settings);
        if (account) Object.assign(account, data);
      }),
    },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
});
afterEach(() => jest.restoreAllMocks());

const settingsOf = (id) => JSON.parse(accounts.find((a) => a.id === id).settings);

it('counts 30 days in the ad account timezone', () => {
  const late = new Date('2026-12-25T23:30:00Z');
  expect(lastDays('Africa/Cairo', late)).toEqual({ since: '2026-11-27', until: '2026-12-26' });
  expect(lastDays('America/New_York', late)).toEqual({ since: '2026-11-26', until: '2026-12-25' });
  expect(lastDays('not a zone', late).until).toBe('2026-12-26');
});

describe('one account', () => {
  const run = (answer) => syncAccountInsights({
    companyId: 'c1', adAccount: accounts[0], now: NOW, adsService: { getDailyAdInsights: jest.fn().mockResolvedValue(answer) },
  });
  beforeEach(() => { accounts = [{ id: 'acc', accountId: 'act_9', timezone: 'Africa/Cairo', settings: '{"hidden":false}' }]; });

  it('replaces the saved days with one row per ad per day', async () => {
    prisma.facebookAd.findMany.mockResolvedValue([{ id: 'copy', facebookAdId: '1' }, { id: 'ad1', facebookAdId: '1' }]);
    const result = await run({ success: true, data: [day('1', '2026-12-23', 50), day('1', '2026-12-24', 70), day('unknown', '2026-12-24', 5)] });

    expect(result).toMatchObject({ success: true, saved: 2, unknownAds: 1 });
    // Both copies of an ad saved twice are cleared, one is filled.
    expect(prisma.facebookAdInsight.deleteMany.mock.calls[0][0].where).toEqual({
      adId: { in: ['copy', 'ad1'] }, date: { gte: new Date('2026-11-26'), lte: new Date('2026-12-25') },
    });
    const rows = prisma.facebookAdInsight.createMany.mock.calls[0][0].data;
    expect(rows.map((r) => [r.adId, r.date.toISOString().slice(0, 10), r.spend])).toEqual([['ad1', '2026-12-23', 50], ['ad1', '2026-12-24', 70]]);
    expect(settingsOf('acc')).toEqual({ hidden: false, insightsSyncedAt: NOW.toISOString() });
  });

  it('keeps the saved days and stays unsynced when Meta fails', async () => {
    expect(await run({ success: false, error: 'expired' })).toEqual({ success: false, error: 'expired' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(settingsOf('acc').insightsSyncedAt).toBeUndefined();
  });

  it('is synced when there was nothing to save', async () => {
    expect((await run({ success: true, data: [] })).saved).toBe(0);
    expect(settingsOf('acc').insightsSyncedAt).toBe(NOW.toISOString());
  });
});

describe('every day', () => {
  const account = (id, settings) => ({ id, companyId: `company_${id}`, accountId: id, settings: settings && JSON.stringify(settings) });
  const answer = (insights) => syncFromFacebook.mockImplementation(async (_req, res) => res.json({ success: true, meta: { insights } }));

  it('syncs what was not tried since 5:00 in Cairo, each inside its own company', async () => {
    accounts = [
      account('never', null),
      account('yesterday', { insightsTriedAt: '2026-12-25T02:59:00Z' }), // 4:59 in Cairo
      account('today', { insightsTriedAt: '2026-12-25T03:01:00Z' }), // 5:01 in Cairo
      account('hidden', { hidden: true }),
    ];
    answer({ success: true });
    expect(await syncDueAccounts({ now: NOW })).toEqual({ due: 2, synced: 2, failed: 0 });
    expect(tenantContext.run.mock.calls.map(([companyId]) => companyId)).toEqual(['company_never', 'company_yesterday']);
    expect(syncFromFacebook.mock.calls[0][0]).toEqual({ user: { companyId: 'company_never' }, body: { adAccountId: 'never' } });
    expect((await syncDueAccounts({ now: NOW })).due).toBe(0);
  });

  it('goes on after a failure, and does not try that account again the same day', async () => {
    accounts = [account('broken', null), account('fine', null)];
    syncFromFacebook
      .mockImplementationOnce(async (_req, res) => res.status(400).json({ success: false, error: 'no token' }))
      .mockImplementationOnce(async (_req, res) => res.json({ success: true, meta: { insights: { success: true } } }));
    expect(await syncDueAccounts({ now: NOW })).toEqual({ due: 2, synced: 1, failed: 1 });
    expect((await syncDueAccounts({ now: NOW })).due).toBe(0);
  });
});
