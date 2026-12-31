/**
 * Controller tests for /api/v1/tiktok-ads — tenant scoping, token vault and
 * lead sync. Prisma and the TikTok MCP service are mocked: no network, no DB.
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn()
}));

jest.mock('../../services/tiktok/tiktokAdsService', () => ({
  getPerformance: jest.fn(),
  listInstantForms: jest.fn(),
  fetchLeads: jest.fn()
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const adsService = require('../../services/tiktok/tiktokAdsService');
const controller = require('../../controller/tiktokAdsController');

const COMPANY = 'comp_codetreps';
const ADV = '7708030272117227526';

const makeRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const makeReq = (overrides = {}) => ({
  user: { id: 'user_1', companyId: COMPANY },
  body: {},
  query: {},
  headers: {},
  ...overrides
});

const flush = () => new Promise((resolve) => { setImmediate(resolve); });

describe('token vault', () => {
  it('round-trips a token', () => {
    const encrypted = controller.encryptToken('tt-secret-token');
    expect(encrypted).not.toContain('tt-secret-token');
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(controller.decryptToken(encrypted)).toBe('tt-secret-token');
  });

  it('produces a different ciphertext each time (random IV)', () => {
    expect(controller.encryptToken('abc')).not.toBe(controller.encryptToken('abc'));
  });

  it('rejects a tampered payload', () => {
    const encrypted = controller.encryptToken('abc');
    const parts = encrypted.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => controller.decryptToken(parts.join(':'))).toThrow();
  });

  it('passes through an empty value', () => {
    expect(controller.encryptToken('')).toBe('');
    expect(controller.decryptToken('')).toBe('');
  });
});

describe('POST /connect', () => {
  beforeEach(() => jest.clearAllMocks());

  it('rejects a request without a company', async () => {
    const res = makeRes();
    await controller.connect(makeReq({ user: {} }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('requires an advertiser id and a token', async () => {
    const res = makeRes();
    await controller.connect(makeReq({ body: { advertiserId: ADV } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].message).toMatch(/accessToken/);
  });

  it('stores an encrypted connection scoped to the tenant', async () => {
    const upsert = jest.fn().mockResolvedValue({
      id: 'conn_1', advertiserId: ADV, status: 'ACTIVE', tokenExpiresAt: new Date('2026-12-06T00:00:00Z')
    });
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { upsert } });

    const res = makeRes();
    await controller.connect(makeReq({
      body: { advertiserId: ADV, accessToken: 'plain-token', refreshToken: 'refresh-token', accountName: 'CodeTreps' }
    }), res);

    expect(upsert).toHaveBeenCalledTimes(1);
    const { create } = upsert.mock.calls[0][0];
    expect(create.companyId).toBe(COMPANY);
    expect(create.accessToken).not.toBe('plain-token');
    expect(controller.decryptToken(create.accessToken)).toBe('plain-token');
    expect(controller.decryptToken(create.refreshToken)).toBe('refresh-token');
    expect(res.status).toHaveBeenCalledWith(200);
  });
});

describe('GET /status', () => {
  it('only queries the caller company', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { findMany } });

    const res = makeRes();
    await controller.status(makeReq(), res);

    expect(findMany.mock.calls[0][0].where).toEqual({ companyId: COMPANY });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      data: { connected: false, connections: [] }
    }));
  });
});

describe('GET /report', () => {
  beforeEach(() => jest.clearAllMocks());

  it('404s when the tenant has no active connection', async () => {
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { findFirst: jest.fn().mockResolvedValue(null) } });
    const res = makeRes();
    await controller.report(makeReq(), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('returns campaigns and computes CPL', async () => {
    getSharedPrismaClient.mockReturnValue({
      tikTokAdsConnection: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'conn_1', companyId: COMPANY, advertiserId: ADV, accessToken: controller.encryptToken('t'), tokenExpiresAt: null
        })
      }
    });
    adsService.getPerformance.mockResolvedValue([
      { campaignId: 'c1', spend: 1089.78, clicks: 857, impressions: 6347, conversions: 25, ctr: 13.5, cpm: 171.7, cpc: 1.27, costPerConversion: 43.59, cpl: 43.59 },
      { campaignId: 'c2', spend: 10, clicks: 5, impressions: 100, conversions: 5, ctr: 5, cpm: 100, cpc: 2, costPerConversion: 2, cpl: 2 }
    ]);

    const res = makeRes();
    await controller.report(makeReq({ query: { date: '2026-12-05' } }), res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.data.totals).toMatchObject({ spend: 1099.78, clicks: 862, conversions: 30 });
    expect(payload.data.totals.cpl).toBe(36.66);
    expect(adsService.getPerformance).toHaveBeenCalledWith(expect.anything(), {
      advertiserId: ADV, startDate: '2026-12-05', endDate: '2026-12-05'
    });
  });

  it('returns a null CPL when there are no conversions', async () => {
    getSharedPrismaClient.mockReturnValue({
      tikTokAdsConnection: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c', companyId: COMPANY, advertiserId: ADV, accessToken: controller.encryptToken('t') })
      }
    });
    adsService.getPerformance.mockResolvedValue([
      { campaignId: 'c1', spend: 100, clicks: 10, impressions: 500, conversions: 0, ctr: 2, cpm: 200, cpc: 10, costPerConversion: 0, cpl: null }
    ]);

    const res = makeRes();
    await controller.report(makeReq({ query: { date: '2026-12-05' } }), res);
    expect(res.json.mock.calls[0][0].data.totals.cpl).toBeNull();
  });
});

describe('POST /sync-leads', () => {
  beforeEach(() => jest.clearAllMocks());

  const connection = {
    id: 'conn_1', companyId: COMPANY, advertiserId: ADV, accessToken: '', tokenExpiresAt: null
  };

  it('stores new leads and skips duplicates', async () => {
    const leadCreate = jest.fn().mockResolvedValue({});
    const leadUpdate = jest.fn().mockResolvedValue({});
    const findUnique = jest.fn()
      .mockResolvedValueOnce(null)            // first lead is new
      .mockResolvedValueOnce({ id: 'existing' }); // second already stored

    getSharedPrismaClient.mockReturnValue({
      tikTokAdsConnection: { findFirst: jest.fn().mockResolvedValue(connection), update: jest.fn().mockResolvedValue({}) },
      tikTokAdsLead: { findUnique, create: leadCreate, update: leadUpdate, findMany: jest.fn().mockResolvedValue([]), count: jest.fn() }
    });

    adsService.fetchLeads.mockResolvedValue([
      { leadId: 'l1', name: 'يوسف', phone: '+20 12 03981060', phoneNormalized: '201203981060', childAge: '10-12', formId: 'f1', adId: 'a1', campaignId: 'c1', raw: {}, createdAt: new Date('2026-12-05T08:34:20Z') },
      { leadId: 'l2', name: 'مى', phone: '+20 12 05551834', phoneNormalized: '201205551834', childAge: '13-15', formId: 'f1', adId: 'a1', campaignId: 'c1', raw: {}, createdAt: new Date('2026-12-05T08:05:31Z') }
    ]);

    const res = makeRes();
    await controller.syncLeads(makeReq({ body: { adId: 'a1' } }), res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.data).toMatchObject({ fetched: 2, created: 1, updated: 1 });
    expect(leadCreate).toHaveBeenCalledTimes(1);
    expect(leadCreate.mock.calls[0][0].data.companyId).toBe(COMPANY);
    expect(leadCreate.mock.calls[0][0].data.phoneNormalized).toBe('201203981060');
  });

  it('promotes leads to customers and reuses an existing phone', async () => {
    const customerCreate = jest.fn().mockResolvedValue({ id: 'cust_new' });
    const findFirstCustomer = jest.fn()
      .mockResolvedValueOnce(null)                 // first lead → new customer
      .mockResolvedValueOnce({ id: 'cust_existing' }); // second → reuse

    getSharedPrismaClient.mockReturnValue({
      tikTokAdsConnection: { findFirst: jest.fn().mockResolvedValue(connection), update: jest.fn().mockResolvedValue({}) },
      tikTokAdsLead: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([
          { id: 'p1', name: 'يوسف محمد جبر', phone: '+20 12 03981060', phoneNormalized: '201203981060', leadId: 'l1' },
          { id: 'p2', name: 'مى قطب', phone: '+20 12 05551834', phoneNormalized: '201205551834', leadId: 'l2' }
        ])
      },
      customer: { findFirst: findFirstCustomer, create: customerCreate }
    });

    adsService.fetchLeads.mockResolvedValue([]);

    const res = makeRes();
    await controller.syncLeads(makeReq({ body: { createCustomers: true } }), res);

    expect(customerCreate).toHaveBeenCalledTimes(1);
    expect(customerCreate.mock.calls[0][0].data).toMatchObject({
      companyId: COMPANY,
      firstName: 'يوسف',
      lastName: 'محمد جبر',
      phoneNormalized: '201203981060',
      leadSource: 'TIKTOK',
      leadStage: 'NEW_LEAD',
      status: 'LEAD'
    });
    expect(res.json.mock.calls[0][0].data.customersCreated).toBe(1);
  });

  it('404s without an active connection', async () => {
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { findFirst: jest.fn().mockResolvedValue(null) } });
    const res = makeRes();
    await controller.syncLeads(makeReq(), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('surfaces the TikTok failure as 502', async () => {
    getSharedPrismaClient.mockReturnValue({
      tikTokAdsConnection: { findFirst: jest.fn().mockResolvedValue(connection) }
    });
    adsService.fetchLeads.mockRejectedValue(new Error('Lead export not ready'));

    const res = makeRes();
    await controller.syncLeads(makeReq(), res);
    expect(res.status).toHaveBeenCalledWith(502);
  });
});

describe('POST /disconnect', () => {
  it('revokes and wipes tokens for the tenant only', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { updateMany } });

    const res = makeRes();
    await controller.disconnect(makeReq({ body: { advertiserId: ADV } }), res);

    expect(updateMany.mock.calls[0][0].where).toEqual({ companyId: COMPANY, advertiserId: ADV });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'REVOKED', accessToken: '', refreshToken: null });
  });
});

describe('GET /oauth/start', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.TIKTOK_MCP_CLIENT_ID = 'client_fixed';
  });
  afterAll(() => { process.env = saved; });

  it('builds a consent URL with PKCE and the resource indicator', async () => {
    const res = makeRes();
    await controller.oauthStart(makeReq({ headers: { host: 'maxp.online' }, protocol: 'https' }), res);

    const payload = res.json.mock.calls[0][0];
    const url = new URL(payload.data.url);

    expect(url.origin + url.pathname).toBe('https://business-api.tiktok.com/portal/mcp-tt4b-authorize');
    expect(url.searchParams.get('client_id')).toBe('client_fixed');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(url.searchParams.get('resource')).toBe('https://business-api.tiktok.com/open_mcp/tt-ads-mcp-layer');
    expect(url.searchParams.get('redirect_uri')).toBe('https://maxp.online/api/v1/tiktok-ads/oauth/callback');
    expect(url.searchParams.get('state')).toBeTruthy();
  });

  it('seals a state that carries no readable company id', async () => {
    const res = makeRes();
    await controller.oauthStart(makeReq({ headers: { host: 'maxp.online' } }), res);
    const url = new URL(res.json.mock.calls[0][0].data.url);
    const state = url.searchParams.get('state');
    expect(state).not.toContain(COMPANY);
  });

  it('rejects a request without a company', async () => {
    const res = makeRes();
    await controller.oauthStart(makeReq({ user: {} }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe('token rotation', () => {
  beforeEach(() => jest.clearAllMocks());

  const connection = () => ({
    id: 'conn_rot',
    companyId: COMPANY,
    advertiserId: ADV,
    accessToken: controller.encryptToken('stale-access'),
    refreshToken: controller.encryptToken('refresh-1'),
    tokenExpiresAt: new Date(Date.now() - 60 * 1000), // already expired
    mcpClientId: 'client-1'
  });

  const mockFetch = () => {
    const calls = [];
    global.fetch = jest.fn(async (url) => {
      calls.push(String(url));
      if (String(url).includes('/oauth/token')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          text: async () => JSON.stringify({
            access_token: 'fresh-access',
            refresh_token: 'refresh-2',
            expires_in: 86399,
            refresh_token_expires_in: 2591999
          })
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [] } })
      };
    });
    return calls;
  };

  it('persists the rotated tokens once and keeps them encrypted', async () => {
    const update = jest.fn().mockResolvedValue({});
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { update } });

    const calls = mockFetch();
    const client = controller.buildClient(connection());

    await client.listTools();
    await client.listTools(); // second call must not refresh again

    expect(calls.filter((u) => u.includes('/oauth/token'))).toHaveLength(1);
    expect(update).toHaveBeenCalledTimes(1);

    const persisted = update.mock.calls[0][0];
    expect(persisted.where).toEqual({ id: 'conn_rot' });
    expect(persisted.data.accessToken).not.toBe('fresh-access');
    expect(controller.decryptToken(persisted.data.accessToken)).toBe('fresh-access');
    expect(controller.decryptToken(persisted.data.refreshToken)).toBe('refresh-2');
    expect(persisted.data.status).toBe('ACTIVE');
    expect(persisted.data.refreshExpiresAt).toBeInstanceOf(Date);
  });

  it('does not refresh while the access token is still valid', async () => {
    const update = jest.fn().mockResolvedValue({});
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { update } });

    const calls = mockFetch();
    const fresh = connection();
    fresh.tokenExpiresAt = new Date(Date.now() + 6 * 3600 * 1000);

    await controller.buildClient(fresh).listTools();

    expect(calls.filter((u) => u.includes('/oauth/token'))).toHaveLength(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps serving when persisting the rotation fails', async () => {
    const update = jest.fn().mockRejectedValue(new Error('db down'));
    getSharedPrismaClient.mockReturnValue({ tikTokAdsConnection: { update } });

    mockFetch();
    const client = controller.buildClient(connection());

    await expect(client.listTools()).resolves.toEqual([]);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe('GET /oauth/callback', () => {
  beforeEach(() => jest.clearAllMocks());

  const makeRedirectRes = () => {
    const res = { redirect: jest.fn(() => res), status: jest.fn(() => res), json: jest.fn(() => res) };
    return res;
  };

  it('redirects with an error when the provider reports one', async () => {
    const res = makeRedirectRes();
    await controller.oauthCallback({ query: { error: 'access_denied' } }, res);
    expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining('tiktok=error'));
  });

  it('rejects a forged state', async () => {
    const res = makeRedirectRes();
    await controller.oauthCallback({ query: { code: 'abc', state: 'v1:ZmFrZQ==' } }, res);
    expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining('tiktok=error'));
  });
});

