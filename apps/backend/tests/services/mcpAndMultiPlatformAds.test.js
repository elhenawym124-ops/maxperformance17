const remoteMcp = require('../../services/remoteMcpClientService');
const googleAds = require('../../services/googleAdsService');
const tiktokAds = require('../../services/tiktok/tiktokAdsService');

describe('remoteMcpClientService (Streamable HTTP MCP)', () => {
  beforeEach(() => {
    remoteMcp._clearSessionCacheForTests();
  });

  test('performs initialize handshake, caches Mcp-Session-Id, parses SSE, and passes Bearer auth', async () => {
    const seenCalls = [];
    const fetchMock = jest.fn(async (_url, opts) => {
      const body = JSON.parse(opts.body);
      seenCalls.push({ method: body.method, headers: opts.headers });

      if (body.method === 'initialize') {
        return {
          ok: true,
          status: 200,
          headers: new Map([['mcp-session-id', 'sess_meta_123']]),
          text: async () => 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"serverInfo":{"name":"meta-ads"}}}\n\n',
        };
      }
      if (body.method === 'notifications/initialized') {
        return { ok: true, status: 202, headers: new Map(), text: async () => '' };
      }
      return {
        ok: true,
        status: 200,
        // Intentionally omit mcp-session-id on tools/list response to verify first-call sessionId retention
        headers: new Map(),
        text: async () => JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'get_ad_accounts' }] } }),
      };
    });

    const first = await remoteMcp.callRemoteMcp({
      url: 'https://mcp.facebook.com/ads',
      method: 'tools/list',
      apiKey: 'EAAB_token',
      sessionKey: 'comp_1:meta',
      fetchImpl: fetchMock,
      skipSsrfCheck: true,
    });
    expect(first.sessionId).toBe('sess_meta_123');
    expect(first.result.tools[0].name).toBe('get_ad_accounts');
    expect(seenCalls[0].method).toBe('initialize');
    expect(seenCalls[0].headers.Authorization).toBe('Bearer EAAB_token');

    // Second call reuses cached Mcp-Session-Id without repeating initialize
    const second = await remoteMcp.callRemoteMcp({
      url: 'https://mcp.facebook.com/ads',
      method: 'tools/call',
      params: { name: 'get_ad_accounts', arguments: {} },
      apiKey: 'EAAB_token',
      sessionKey: 'comp_1:meta',
      fetchImpl: fetchMock,
      skipSsrfCheck: true,
    });
    expect(second.sessionId).toBe('sess_meta_123');
    const initCount = seenCalls.filter((c) => c.method === 'initialize').length;
    expect(initCount).toBe(1);
    expect(seenCalls[seenCalls.length - 1].headers['Mcp-Session-Id']).toBe('sess_meta_123');
  });
});

describe('googleAdsService', () => {
  const mockConn = {
    id: 'conn_g1',
    label: 'Google Ads Main',
    config: {
      customerId: '123-456-7890',
      developerToken: 'dev_tok',
      accessToken: 'ya29_token',
    },
  };

  test('lists campaigns, parses GAQL performance metrics, and enforces ±25% budget guard', async () => {
    const fetchMock = jest.fn(async (url) => {
      if (url.endsWith('googleAds:searchStream')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([
              {
                results: [
                  {
                    campaign: { id: '9001', name: 'Search Brand', status: 'ENABLED', advertisingChannelType: 'SEARCH' },
                    campaignBudget: { resourceName: 'customers/1234567890/campaignBudgets/55', amountMicros: '250000000' },
                    metrics: { costMicros: '150000000', impressions: '1200', clicks: '80', conversions: 5, conversionsValue: 750 },
                  },
                ],
              },
            ]),
        };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ results: [{ resourceName: 'ok' }] }) };
    });

    const campaigns = await googleAds.listCampaigns('comp_1', { fetchImpl: fetchMock, connectionOverride: mockConn });
    expect(campaigns).toHaveLength(1);
    expect(campaigns[0].dailyBudget).toBe(250);

    const report = await googleAds.getPerformanceReport('comp_1', {
      from: '2026-12-01',
      to: '2026-12-20',
      fetchImpl: fetchMock,
      connectionOverride: mockConn,
    });
    expect(report.totals.spend).toBe(150);
    expect(report.campaigns[0].roas).toBe(5);
    expect(report.campaigns[0].cpa).toBe(30);

    // +60% jump blocked
    await expect(
      googleAds.updateCampaignBudget('comp_1', {
        budgetResourceName: 'customers/1234567890/campaignBudgets/55',
        dailyBudget: 400,
        currentDailyBudget: 250,
        confirmedByAdmin: false,
        fetchImpl: fetchMock,
        connectionOverride: mockConn,
      }),
    ).rejects.toMatchObject({ code: 'SPEND_GUARDRAIL_EXCEEDED' });

    // +20% succeeds
    const upd = await googleAds.updateCampaignBudget('comp_1', {
      budgetResourceName: 'customers/1234567890/campaignBudgets/55',
      dailyBudget: 300,
      currentDailyBudget: 250,
      fetchImpl: fetchMock,
      connectionOverride: mockConn,
    });
    expect(upd.updated).toBe(true);
    expect(upd.amountMicros).toBe('300000000');
  });
});

describe('tiktokAdsService write & MCP guards', () => {
  test('lists campaigns, toggles ENABLE/DISABLE, blocks DELETE, and enforces ±25% budget guard', async () => {
    const client = {
      executeStrict: jest.fn(async (tool) => {
        if (tool === 'campaign_get') {
          return { data: { list: [{ campaign_id: 'tt_c1', campaign_name: 'UGC Test', operation_status: 'ENABLE', budget: '500' }] } };
        }
        return { code: 0, data: { ok: true } };
      }),
    };

    const list = await tiktokAds.listCampaigns(client, { advertiserId: 'adv_1' });
    expect(list[0].campaignId).toBe('tt_c1');
    expect(list[0].budget).toBe(500);

    await expect(
      tiktokAds.updateCampaignStatus(client, { advertiserId: 'adv_1', campaignIds: ['tt_c1'], operationStatus: 'DELETE' }),
    ).rejects.toThrow();

    const toggled = await tiktokAds.updateCampaignStatus(client, {
      advertiserId: 'adv_1',
      campaignIds: ['tt_c1'],
      operationStatus: 'DISABLE',
    });
    expect(toggled.updated).toBe(true);

    await expect(
      tiktokAds.updateCampaignBudget(client, {
        advertiserId: 'adv_1',
        campaignId: 'tt_c1',
        budget: 900,
        currentBudget: 500,
        confirmedByAdmin: false,
      }),
    ).rejects.toMatchObject({ code: 'SPEND_GUARDRAIL_EXCEEDED' });

    expect(tiktokAds.isReadOnlyTikTokTool('campaign_get')).toBe(true);
    expect(tiktokAds.isReadOnlyTikTokTool('report_integrated_get')).toBe(true);
    expect(tiktokAds.isReadOnlyTikTokTool('campaign_update')).toBe(false);
    expect(tiktokAds.isReadOnlyTikTokTool('ad_create')).toBe(false);
  });
});
