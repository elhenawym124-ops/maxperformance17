/**
 * Unit + contract tests for the TikTok for Business MCP integration.
 *
 * Fixtures are real payloads captured from the live server on 2026-12-05
 * (advertiser 7708030272117227526, campaign "CT-WA | Lead | Alexandria").
 */

const {
  TikTokMcpClient,
  TikTokMcpError,
  parseMcpPayload,
  isExpiringSoon
} = require('../../services/tiktok/tiktokMcpClient');

const {
  parseCsv,
  normalizePhone,
  mapLeadRows,
  dedupeByPhone,
  getPerformance,
  listInstantForms,
  createLeadExportTask,
  waitForLeadExport,
  fetchLeads,
  toNumber
} = require('../../services/tiktok/tiktokAdsService');

const ADV = '7708030272117227526';

/** Real integrated-report row for campaign 1883675355128001 on 2026-12-05. */
const REPORT_FIXTURE = {
  code: 0,
  message: 'OK',
  data: {
    list: [
      {
        dimensions: { campaign_id: '1883675355128001' },
        metrics: {
          impressions: '6347', conversion: '25', ctr: '13.50', cpm: '171.70',
          spend: '1089.78', cpc: '1.27', clicks: '857', cost_per_conversion: '43.59'
        }
      },
      {
        dimensions: { campaign_id: '1883112803882034' },
        metrics: { cpm: '0.00', spend: '0.00', cpc: '0.00', clicks: '0', cost_per_conversion: '0.00', impressions: '0', conversion: '0', ctr: '0.00' }
      }
    ]
  }
};

/** Real lead export CSV (2 rows kept, BOM preserved). */
const CSV_FIXTURE = '\uFEFFlead_id,created_time,ad_id,ad_name,adgroup_id,adgroup_name,campaign_id,campaign_name,form_id,form_name,Name,Phone number,عمر طفلك كام سنة؟,AI-generated overview\n'
  + '7715735408109338898,2026-12-05 08:34:20(UTC+00:00),1883685589717010,AD1 | Spark | 3 posts,1883675442514978,AG1-Broad | Alexandria,1883675355128001,CT-WA | Lead | Alexandria | 12-2026,7715574953869066516,CodeTreps | حجز حصة تجربة | جليم Copy,يوسف محمد جبر ,+20 12 03981060,10-12 سنة,\n'
  + '7715727840574226706,2026-12-05 08:05:31(UTC+00:00),1883685589717010,AD1 | Spark | 3 posts,1883675442514978,AG1-Broad | Alexandria,1883675355128001,CT-WA | Lead | Alexandria | 12-2026,7715574953869066516,CodeTreps | حجز حصة تجربة | جليم Copy,مى قطب ,+20 12 05551834,13-15 سنة,"عميلة مهتمة، عايزة فرع جليم"\n'
  + '7715726029662306581,2026-12-05 07:57:47(UTC+00:00),1883685589717010,AD1 | Spark | 3 posts,1883675442514978,AG1-Broad | Alexandria,1883675355128001,CT-WA | Lead | Alexandria | 12-2026,7715574953869066516,CodeTreps | حجز حصة تجربة | جليم Copy,علاء حسين ,+20 10 44371235,7-9 سنوات,\n';

const makeClient = (impl) => new TikTokMcpClient({ accessToken: 'test-token', fetchImpl: impl });

const jsonResponse = (body, { status = 200, headers = {} } = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
});

describe('parseMcpPayload', () => {
  it('parses plain JSON', () => {
    expect(parseMcpPayload('{"a":1}')).toEqual({ a: 1 });
  });

  it('parses an SSE data frame', () => {
    expect(parseMcpPayload('event: message\ndata: {"a":2}\n\n')).toEqual({ a: 2 });
  });

  it('returns an error object for garbage', () => {
    expect(parseMcpPayload('not json').error).toBeDefined();
  });

  it('returns empty object for blank input', () => {
    expect(parseMcpPayload('')).toEqual({});
  });
});

describe('isExpiringSoon', () => {
  it('is true inside the skew window', () => {
    expect(isExpiringSoon(new Date(Date.now() + 60 * 1000))).toBe(true);
  });

  it('is false when the token has hours left', () => {
    expect(isExpiringSoon(new Date(Date.now() + 6 * 3600 * 1000))).toBe(false);
  });

  it('is false without an expiry', () => {
    expect(isExpiringSoon(null)).toBe(false);
  });
});

describe('toNumber', () => {
  it('parses TikTok numeric strings', () => {
    expect(toNumber('1089.78')).toBe(1089.78);
    expect(toNumber('1,234.5')).toBe(1234.5);
    expect(toNumber('')).toBe(0);
    expect(toNumber(undefined)).toBe(0);
  });
});

describe('normalizePhone', () => {
  it('normalises Egyptian formats to 20XXXXXXXXXX', () => {
    expect(normalizePhone('+20 12 03981060')).toBe('201203981060');
    expect(normalizePhone('01203981060')).toBe('201203981060');
    expect(normalizePhone('00201203981060')).toBe('201203981060');
    expect(normalizePhone('201203981060')).toBe('201203981060');
  });

  it('returns an empty string for junk', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone(null)).toBe('');
  });
});

describe('parseCsv', () => {
  it('drops the BOM and maps headers', () => {
    const rows = parseCsv(CSV_FIXTURE);
    expect(rows).toHaveLength(3);
    expect(rows[0]['Name'].trim()).toBe('يوسف محمد جبر');
    expect(rows[0]['Phone number']).toBe('+20 12 03981060');
  });

  it('keeps commas inside quoted fields', () => {
    const rows = parseCsv(CSV_FIXTURE);
    expect(rows[1]['AI-generated overview']).toBe('عميلة مهتمة، عايزة فرع جليم');
  });

  it('handles an empty document', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\uFEFF')).toEqual([]);
  });

  it('handles a header-only document', () => {
    expect(parseCsv('a,b\n')).toEqual([]);
  });
});

describe('mapLeadRows', () => {
  it('maps a real TikTok export row', () => {
    const [lead] = mapLeadRows(parseCsv(CSV_FIXTURE));
    expect(lead).toMatchObject({
      leadId: '7715735408109338898',
      name: 'يوسف محمد جبر',
      phone: '+20 12 03981060',
      phoneNormalized: '201203981060',
      childAge: '10-12 سنة',
      campaignId: '1883675355128001',
      formId: '7715574953869066516'
    });
    expect(lead.createdAt).toBeInstanceOf(Date);
    expect(lead.raw['ad_name']).toBe('AD1 | Spark | 3 posts');
  });
});

describe('dedupeByPhone', () => {
  it('keeps the earliest submission per phone', () => {
    const leads = mapLeadRows(parseCsv(CSV_FIXTURE));
    const duplicate = { ...leads[0], leadId: 'dup', createdAt: new Date('2026-12-05T10:00:00Z') };
    const unique = dedupeByPhone([duplicate, ...leads]);
    expect(unique).toHaveLength(3);
    expect(unique.find((l) => l.phoneNormalized === '201203981060').leadId).toBe('7715735408109338898');
  });

  it('keeps leads without a phone by lead id', () => {
    const unique = dedupeByPhone([{ leadId: 'a', phoneNormalized: '' }, { leadId: 'b', phoneNormalized: '' }]);
    expect(unique).toHaveLength(2);
  });
});

describe('TikTokMcpClient', () => {
  it('sends the bearer token and captures the session id', async () => {
    const calls = [];
    const client = makeClient(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'tt-ads-mcp-layer' } } }, { headers: { 'mcp-session-id': 'sess-1' } });
    });

    const info = await client.initialize();
    expect(info.name).toBe('tt-ads-mcp-layer');
    expect(calls[0].init.headers.Authorization).toBe('Bearer test-token');
    expect(client.sessionId).toBe('sess-1');

    await client.listTools();
    expect(calls[1].init.headers['mcp-session-id']).toBe('sess-1');
  });

  it('refuses to call without a token', async () => {
    const client = new TikTokMcpClient({ accessToken: '' });
    await expect(client.initialize()).rejects.toThrow(/Missing MCP access token/);
  });

  it('wraps non-2xx responses', async () => {
    const client = makeClient(async () => jsonResponse('unauthorized', { status: 401 }));
    await expect(client.initialize()).rejects.toBeInstanceOf(TikTokMcpError);
  });

  it('throws when TikTok returns a non-zero code', async () => {
    const client = makeClient(async () => jsonResponse({
      jsonrpc: '2.0', id: 3,
      result: { content: [{ type: 'text', text: JSON.stringify({ code: 40002, message: 'bad advertiser', request_id: 'r1' }) }] }
    }));

    await expect(client.executeStrict('report_integrated_get', {})).rejects.toMatchObject({
      name: 'TikTokMcpError',
      code: 40002,
      requestId: 'r1'
    });
  });

  it('returns raw payloads from execute()', async () => {
    const client = makeClient(async () => jsonResponse({
      jsonrpc: '2.0', id: 3,
      result: { content: [{ type: 'text', text: JSON.stringify({ code: 40002, message: 'bad' }) }] }
    }));
    const payload = await client.execute('page_get', {});
    expect(payload.code).toBe(40002);
  });

  it('refreshes an expiring token once and persists it', async () => {
    const persisted = [];
    let tokenCalls = 0;
    const client = new TikTokMcpClient({
      accessToken: 'old',
      refreshToken: 'refresh-1',
      clientId: 'client-1',
      expiresAt: new Date(Date.now() + 60 * 1000),
      fetchImpl: async (url, init) => {
        if (String(url).includes('/oauth/token')) {
          tokenCalls += 1;
          return jsonResponse({ access_token: 'new', refresh_token: 'refresh-2', expires_in: 86399 });
        }
        return jsonResponse({ jsonrpc: '2.0', id: 1, result: {} });
      },
      onTokensRefreshed: async (t) => persisted.push(t)
    });

    await client.listTools();
    expect(tokenCalls).toBe(1);
    expect(client.accessToken).toBe('new');
    expect(client.refreshToken).toBe('refresh-2');
    expect(persisted).toHaveLength(1);
    expect(persisted[0].accessToken).toBe('new');
  });

  it('does not refresh when the token is healthy', async () => {
    let tokenCalls = 0;
    const client = new TikTokMcpClient({
      accessToken: 'ok',
      refreshToken: 'r',
      clientId: 'c',
      expiresAt: new Date(Date.now() + 6 * 3600 * 1000),
      fetchImpl: async (url) => {
        if (String(url).includes('/oauth/token')) tokenCalls += 1;
        return jsonResponse({ jsonrpc: '2.0', id: 1, result: { tools: [] } });
      }
    });
    await client.listTools();
    expect(tokenCalls).toBe(0);
  });
});

describe('tiktokAdsService.getPerformance', () => {
  it('maps real report rows and computes CPL', async () => {
    const client = makeClient(async () => jsonResponse({
      jsonrpc: '2.0', id: 3,
      result: { content: [{ type: 'text', text: JSON.stringify(REPORT_FIXTURE) }] }
    }));

    const rows = await getPerformance(client, { advertiserId: ADV, startDate: '2026-12-05' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      campaignId: '1883675355128001',
      spend: 1089.78,
      conversions: 25,
      clicks: 857,
      ctr: 13.5,
      costPerConversion: 43.59,
      cpl: 43.59
    });
  });

  it('drops idle campaigns', async () => {
    const client = makeClient(async () => jsonResponse({
      jsonrpc: '2.0', id: 3,
      result: { content: [{ type: 'text', text: JSON.stringify(REPORT_FIXTURE) }] }
    }));
    const rows = await getPerformance(client, { advertiserId: ADV, startDate: '2026-12-05' });
    expect(rows.map((r) => r.campaignId)).not.toContain('1883112803882034');
  });

  it('requires an advertiser and a date', async () => {
    await expect(getPerformance({}, { startDate: '2026-12-05' })).rejects.toThrow(/advertiserId/);
    await expect(getPerformance({}, { advertiserId: ADV })).rejects.toThrow(/startDate/);
  });
});

describe('tiktokAdsService.listInstantForms', () => {
  it('maps page records', async () => {
    const client = makeClient(async () => jsonResponse({
      jsonrpc: '2.0', id: 3,
      result: { content: [{ type: 'text', text: JSON.stringify({
        code: 0,
        data: { list: [{ page_id: '7715574953869066516', title: 'CodeTreps | جليم', status: 'PUBLISHED', destination_urls: ['https://wa.me/201028656808'] }] }
      }) }] }
    }));

    const forms = await listInstantForms(client, ADV);
    expect(forms).toEqual([{
      pageId: '7715574953869066516',
      title: 'CodeTreps | جليم',
      status: 'PUBLISHED',
      createdAt: null,
      destinationUrls: ['https://wa.me/201028656808']
    }]);
  });
});

describe('tiktokAdsService lead export', () => {
  it('creates a task by page id', async () => {
    const calls = [];
    const client = { executeStrict: async (name, params) => { calls.push({ name, params }); return { data: { task_id: 't1' } }; } };
    await expect(createLeadExportTask(client, { advertiserId: ADV, pageId: 'p1' })).resolves.toBe('t1');
    expect(calls[0]).toEqual({ name: 'page_lead_task_create', params: { advertiser_id: ADV, page_id: 'p1' } });
  });

  it('creates a task by ad id', async () => {
    const calls = [];
    const client = { executeStrict: async (name, params) => { calls.push({ name, params }); return { data: { task_id: 't2' } }; } };
    await createLeadExportTask(client, { advertiserId: ADV, adId: 'a1' });
    expect(calls[0].params).toEqual({ advertiser_id: ADV, ad_id: 'a1' });
  });

  it('rejects when neither page nor ad is given', async () => {
    await expect(createLeadExportTask({}, { advertiserId: ADV })).rejects.toThrow(/pageId or adId/);
  });

  it('polls until SUCCEED', async () => {
    const statuses = ['RUNNING', 'RUNNING', 'SUCCEED'];
    let i = 0;
    const client = { executeStrict: async () => ({ data: { status: statuses[i++], file_name: 'l.csv' } }) };
    const result = await waitForLeadExport(client, { advertiserId: ADV, taskId: 't1', delayMs: 1 });
    expect(result.status).toBe('SUCCEED');
    expect(i).toBe(3);
  });

  it('throws when the task FAILS', async () => {
    const client = { executeStrict: async () => ({ data: { status: 'FAILED' } }) };
    await expect(waitForLeadExport(client, { advertiserId: ADV, taskId: 't1', delayMs: 1 })).rejects.toThrow(/failed/i);
  });

  it('runs the full export and returns mapped leads', async () => {
    const client = {
      executeStrict: async (name, params) => {
        if (name === 'page_lead_task_create') {
          return params.task_id ? { data: { status: 'SUCCEED' } } : { data: { task_id: 't1' } };
        }
        if (name === 'page_lead_task_download') return CSV_FIXTURE;
        return { data: { status: 'SUCCEED' } };
      }
    };
    const leads = await fetchLeads(client, { advertiserId: ADV, adId: 'a1' });
    expect(leads).toHaveLength(3);
    expect(leads[0].phoneNormalized).toBe('201203981060');
  });

  it('dedupes when asked', async () => {
    const client = {
      executeStrict: async (name, params) => {
        if (name === 'page_lead_task_create') {
          return params.task_id ? { data: { status: 'SUCCEED' } } : { data: { task_id: 't1' } };
        }
        if (name === 'page_lead_task_download') return CSV_FIXTURE + CSV_FIXTURE.split('\n')[1] + '\n';
        return { data: { status: 'SUCCEED' } };
      }
    };
    const leads = await fetchLeads(client, { advertiserId: ADV, adId: 'a1', dedupe: true });
    expect(leads).toHaveLength(3);
  });
});
