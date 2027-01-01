jest.mock('axios');
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));
jest.mock('../../services/whatsapp/providers/MetaCloudProvider', () => ({
  listTemplates: jest.fn(),
  resolveBaseConfig: jest.fn(),
}));
jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn(),
  set: jest.fn(),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const MetaCloudProvider = require('../../services/whatsapp/providers/MetaCloudProvider');
const redisCacheService = require('../../services/redisCacheService');
const {
  getTemplateCosts,
  captureAllTemplateCostSnapshots,
  resolveRequestedRange,
} = require('../../services/whatsapp/WhatsAppTemplateAnalyticsService');

function formatInTimeZone(timeZone) {
  const values = {};
  for (const part of new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(dateText, amount) {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function epochNoonUtc(day) {
  return Date.parse(`${day}T12:00:00.000Z`) / 1000;
}

function makeSession(overrides = {}) {
  return {
    id: 'session-1',
    companyId: 'company-1',
    name: 'Swan WhatsApp',
    metaWabaId: 'waba-123',
    metaAccessToken: 'session-token',
    metaApiVersion: 'v26.0',
    isDefault: true,
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makePrisma({ sessions = [makeSession()], localTemplates = [], snapshots = {} } = {}) {
  return {
    whatsAppSession: { findMany: jest.fn().mockResolvedValue(sessions) },
    whatsAppNotificationTemplate: { findMany: jest.fn().mockResolvedValue(localTemplates) },
    whatsAppTemplateCostSnapshot: {
      findFirst: jest.fn().mockResolvedValue(snapshots.earliest || null),
      findMany: jest.fn().mockResolvedValue(snapshots.rows || []),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
  };
}

function analyticsResponse(points, timezone = 'Africa/Cairo') {
  return { data: { data: [{ waba_timezone: timezone, data_points: points }], paging: {} } };
}

function mockSingleTemplateAnalytics(points, raw = false) {
  return axios.get.mockImplementation((url) => {
    if (!url.endsWith('/template_analytics')) throw new Error(`Unexpected URL: ${url}`);
    const dataPoints = typeof points === 'function' ? points() : points;
    return Promise.resolve(raw ? { data: { data: [{ data_points: dataPoints }], paging: {} } } : analyticsResponse(dataPoints));
  });
}

describe('WhatsAppTemplateAnalyticsService.getTemplateCosts', () => {
  let today;
  let range;

  beforeEach(() => {
    jest.clearAllMocks();
    today = formatInTimeZone('Africa/Cairo');
    range = { startDate: addDays(today, -5), endDate: today };
    MetaCloudProvider.resolveBaseConfig.mockReturnValue({ apiVersion: 'v26.0', accessToken: 'decrypted-token' });
    redisCacheService.get.mockImplementation(async (key) => (
      key.startsWith('wa_template_costs:meta:')
        ? { timezone: 'Africa/Cairo', currency: 'USD' }
        : null
    ));
    redisCacheService.set.mockResolvedValue(true);
  });

  test('aggregates per-template cost and local name across batches of ten', async () => {
    const templates = Array.from({ length: 12 }, (_, index) => ({
      id: String(100 + index),
      name: `tpl_${index}`,
      language: 'ar',
      category: index % 2 ? 'UTILITY' : 'MARKETING',
      status: 'APPROVED',
    }));
    MetaCloudProvider.listTemplates.mockResolvedValue(templates);
    getSharedPrismaClient.mockReturnValue(makePrisma({
      localTemplates: [{
        name: 'قالب الطلب',
        metaTemplateId: '100',
        metaTemplateName: 'tpl_0',
        metaTemplateLanguage: 'ar',
      }],
    }));

    const analyticsCalls = [];
    axios.get.mockImplementation((url, config) => {
      if (!url.endsWith('/waba-123/template_analytics')) throw new Error(`Unexpected URL: ${url}`);
      analyticsCalls.push(config.params);
      const ids = JSON.parse(config.params.template_ids);
      return Promise.resolve(analyticsResponse(ids.map((id, index) => ({
        template_id: id,
        sent: 10,
        delivered: 8,
        cost: [{ type: 'amount_spent', value: 0.1 * (index + 1) }],
      }))));
    });

    const result = await getTemplateCosts('company-1', range);

    expect(result.range).toEqual({ ...range, days: 6 });
    expect(result.currency).toBe('USD');
    expect(result.accounts).toHaveLength(1);
    expect(result.selectedAccountId).toBe('session-1');
    expect(result.templates).toHaveLength(12);
    expect(result.templates.find((item) => item.id === '100').localName).toBe('قالب الطلب');
    expect(result.templates[0].id).toBe('109');
    expect(result.summary).toEqual({
      totalCost: 5.8,
      totalDelivered: 96,
      totalSent: 120,
      templateCount: 12,
    });
    expect(analyticsCalls).toHaveLength(2);
    expect(analyticsCalls[0].template_ids).toBe('[100,101,102,103,104,105,106,107,108,109]');
    expect(analyticsCalls[0].use_waba_timezone).toBe(true);
    expect(analyticsCalls[0].metric_types).toBe('cost,delivered,sent');
    expect(analyticsCalls[0].limit).toBe(1000);
    expect(analyticsCalls[0].start).toBe(range.startDate);
    expect(analyticsCalls[0].end).toBe(addDays(range.endDate, 1));
  });

  test('queries the day after the selected end date so the selected range is inclusive', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    mockSingleTemplateAnalytics([{
      template_id: '100',
      sent: 1,
      delivered: 1,
      cost: [{ type: 'amount_spent', value: 0.1 }],
    }]);

    const result = await getTemplateCosts('company-1', {
      startDate: today,
      endDate: today,
    });

    const analyticsCall = axios.get.mock.calls.find(([url]) => url.endsWith('/template_analytics'));
    expect(analyticsCall[1].params).toMatchObject({
      start: today,
      end: addDays(today, 1),
    });
    expect(result.range).toEqual({ startDate: today, endDate: today, days: 1 });
  });

  test('computes day presets in the selected account timezone and includes the end day', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    mockSingleTemplateAnalytics([{
      template_id: '100',
      sent: 2,
      delivered: 2,
      cost: [{ type: 'amount_spent', value: 0.2 }],
    }]);

    const result = await getTemplateCosts('company-1', { days: 30 });

    const analyticsCall = axios.get.mock.calls.find(([url]) => url.endsWith('/template_analytics'));
    expect(result.range).toEqual({
      startDate: addDays(today, -29),
      endDate: today,
      days: 30,
    });
    expect(analyticsCall[1].params).toMatchObject({
      start: addDays(today, -29),
      end: addDays(today, 1),
    });
    expect(result.limits.latestDate).toBe(today);
    expect(result.limits.earliestDate).toBe(addDays(today, -89));
  });

  test('rejects ranges over a year and future ranges before calling Meta', () => {
    const assertRangeError = (input, day) => {
      let caught;
      try {
        resolveRequestedRange(input, day);
      } catch (error) {
        caught = error;
      }
      expect(caught).toMatchObject({ code: 'INVALID_DATE_RANGE', statusCode: 400 });
    };
    assertRangeError({ startDate: '2026-01-01', endDate: '2027-06-01' }, '2028-01-01');
    assertRangeError({ startDate: '2027-01-03', endDate: '2027-01-02' }, '2027-01-03');
    assertRangeError({ startDate: '2027-01-02', endDate: '2027-01-02' }, '2027-01-01');
  });

  test('returns a clear error when the company has no complete Meta session', async () => {
    getSharedPrismaClient.mockReturnValue(makePrisma({ sessions: [] }));

    await expect(getTemplateCosts('company-1', range)).rejects.toMatchObject({
      code: 'META_NOT_CONFIGURED',
      statusCode: 400,
    });
    expect(MetaCloudProvider.listTemplates).not.toHaveBeenCalled();
  });

  test('selects a requested WABA through its session and exposes deduplicated accounts', async () => {
    const sessions = [
      makeSession({ id: 'session-1', name: 'Swan Main', metaWabaId: 'waba-111', isDefault: true }),
      makeSession({ id: 'session-2', name: 'Swan Second', metaWabaId: 'waba-222', isDefault: false }),
    ];
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma({ sessions }));
    const analyticsUrls = [];
    axios.get.mockImplementation((url) => {
      if (!url.endsWith('/template_analytics')) throw new Error(`Unexpected URL: ${url}`);
      analyticsUrls.push(url);
      return Promise.resolve(analyticsResponse([{
        template_id: '100',
        sent: 1,
        delivered: 1,
        cost: [{ type: 'amount_spent', value: 0.1 }],
      }]));
    });

    const result = await getTemplateCosts('company-1', { ...range, sessionId: 'session-2' });

    expect(result.accounts.map((account) => account.id)).toEqual(['session-1', 'session-2']);
    expect(result.selectedAccountId).toBe('session-2');
    expect(result.selectedAccountName).toBe('Swan Second');
    expect(analyticsUrls.every((url) => url.includes('/waba-222/'))).toBe(true);
  });

  test('merges historical snapshots with live Meta data and warns about missing archived days', async () => {
    const snapshotStart = addDays(today, -100);
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'live_tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    const prisma = makePrisma({
      snapshots: {
        earliest: { day: new Date(`${snapshotStart}T00:00:00.000Z`) },
        rows: [{
          templateId: '100',
          templateName: 'snap_tpl',
          language: 'ar',
          category: 'UTILITY',
          status: 'APPROVED',
          currency: 'USD',
          cost: 0.5,
          delivered: 5,
          sent: 5,
          day: new Date(`${snapshotStart}T00:00:00.000Z`),
        }],
      },
    });
    getSharedPrismaClient.mockReturnValue(prisma);
    mockSingleTemplateAnalytics([{
      template_id: '100',
      sent: 2,
      delivered: 2,
      cost: [{ type: 'amount_spent', value: 0.2 }],
    }]);

    const result = await getTemplateCosts('company-1', {
      startDate: snapshotStart,
      endDate: today,
    });

    const analyticsCall = axios.get.mock.calls.find(([url]) => url.endsWith('/template_analytics'));
    expect(analyticsCall[1].params).toMatchObject({
      start: addDays(today, -89),
      end: addDays(today, 1),
    });
    expect(result.templates).toHaveLength(1);
    expect(result.templates[0]).toMatchObject({ id: '100', name: 'live_tpl', sent: 7, delivered: 7, cost: 0.7 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('غير محفوظة');
  });

  test('returns Meta pricing analytics reconciliation for template categories', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    const pricingUrls = [];
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/template_analytics')) {
        return Promise.resolve(analyticsResponse([{
          template_id: '100',
          sent: 4,
          delivered: 4,
          cost: [{ type: 'amount_spent', value: 0.5 }],
        }]));
      }
      if (url.includes('/waba-123?fields=')) {
        pricingUrls.push(url);
        return Promise.resolve({
          data: {
            pricing_analytics: {
              data: [{
                data_points: [
                  { pricing_category: 'UTILITY', volume: 4, cost: 0.52 },
                  { pricing_category: 'SERVICE', volume: 2, cost: 0.1 },
                ],
              }],
            },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await getTemplateCosts('company-1', range);

    expect(result.reconciliation).toEqual({
      pricingTemplateCost: 0.52,
      pricingTemplateVolume: 4,
      pricingTotalCost: 0.62,
      difference: 0.02,
    });
    expect(pricingUrls).toHaveLength(1);
    expect(decodeURIComponent(pricingUrls[0])).toContain('pricing_analytics.start(');
    expect(decodeURIComponent(pricingUrls[0])).toContain('dimensions(PRICING_CATEGORY)');
  });

  test('maps Meta partner-billing cost errors to a user-facing code', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '1', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    axios.get.mockRejectedValue({
      response: {
        status: 400,
        data: { error: { code: 100, message: 'Cost not available for Solution Partner credit line' } },
      },
    });

    await expect(getTemplateCosts('company-1', range)).rejects.toMatchObject({
      code: 'META_COST_UNAVAILABLE_PARTNER',
      statusCode: 400,
    });
  });
});

describe('WhatsAppTemplateAnalyticsService.captureAllTemplateCostSnapshots', () => {
  let today;

  beforeEach(() => {
    jest.clearAllMocks();
    today = formatInTimeZone('Africa/Cairo');
    MetaCloudProvider.resolveBaseConfig.mockReturnValue({ apiVersion: 'v26.0', accessToken: 'decrypted-token' });
    redisCacheService.get.mockImplementation(async (key) => (
      key.startsWith('wa_template_costs:meta:')
        ? { timezone: 'Africa/Cairo', currency: 'USD' }
        : null
    ));
    redisCacheService.set.mockResolvedValue(true);
  });

  test('stores immutable older days and upserts the mutable last two days', async () => {
    const session = makeSession();
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    const prisma = makePrisma({ sessions: [session] });
    getSharedPrismaClient.mockReturnValue(prisma);
    mockSingleTemplateAnalytics([-2, -1, 0].map((offset) => ({
      template_id: '100',
      start: epochNoonUtc(addDays(today, offset)),
      sent: 1,
      delivered: 1,
      cost: [{ type: 'amount_spent', value: 0.1 }],
    })));

    const result = await captureAllTemplateCostSnapshots({ days: 3 });

    expect(result).toMatchObject({ accounts: 1, succeeded: 1, failed: 0 });
    const snapshotModel = prisma.whatsAppTemplateCostSnapshot;
    expect(snapshotModel.createMany).toHaveBeenCalledTimes(1);
    expect(snapshotModel.createMany.mock.calls[0][0].data).toHaveLength(1);
    expect(snapshotModel.createMany.mock.calls[0][0].data[0].day.toISOString().slice(0, 10)).toBe(addDays(today, -2));
    expect(snapshotModel.upsert).toHaveBeenCalledTimes(2);
  });
});
