jest.mock('axios');
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));
jest.mock('../../services/whatsapp/providers/MetaCloudProvider', () => ({
  listTemplates: jest.fn(),
  resolveBaseConfig: jest.fn(),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const MetaCloudProvider = require('../../services/whatsapp/providers/MetaCloudProvider');
const { getTemplateCosts } = require('../../services/whatsapp/WhatsAppTemplateAnalyticsService');

const RANGE = { startDate: '2026-12-01', endDate: '2026-12-30' };

function makeSession(overrides = {}) {
  return {
    id: 'session-1',
    metaWabaId: 'waba-123',
    metaAccessToken: 'session-token',
    metaApiVersion: 'v26.0',
    isDefault: true,
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makePrisma({ sessions = [makeSession()], localTemplates = [] } = {}) {
  return {
    whatsAppSession: { findMany: jest.fn().mockResolvedValue(sessions) },
    whatsAppNotificationTemplate: { findMany: jest.fn().mockResolvedValue(localTemplates) },
  };
}

describe('WhatsAppTemplateAnalyticsService.getTemplateCosts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MetaCloudProvider.resolveBaseConfig.mockReturnValue({ apiVersion: 'v26.0', accessToken: 'decrypted-token' });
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
      if (url.endsWith('/waba-123')) {
        return Promise.resolve({ data: { currency: 'usd' } });
      }
      if (url.endsWith('/waba-123/template_analytics')) {
        analyticsCalls.push(config.params);
        const ids = JSON.parse(config.params.template_ids);
        const dataPoints = ids.map((id, index) => ({
          template_id: id,
          sent: 10,
          delivered: 8,
          cost: [{ type: 'amount_spent', value: 0.1 * (index + 1) }],
        }));
        return Promise.resolve({ data: { data: [{ data_points: dataPoints }], paging: {} } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await getTemplateCosts('company-1', RANGE);

    expect(result.range).toEqual({ ...RANGE, days: 30 });
    expect(result.currency).toBe('USD');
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
    expect(analyticsCalls[0].end).toBe('2026-12-31');
  });

  test('queries the day after the selected end date so the selected range is inclusive', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '100', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/waba-123')) return Promise.resolve({ data: { currency: 'USD' } });
      return Promise.resolve({
        data: {
          data: [{
            data_points: [{
              template_id: '100',
              sent: 1,
              delivered: 1,
              cost: [{ type: 'amount_spent', value: 0.1 }],
            }],
          }],
        },
      });
    });

    const result = await getTemplateCosts('company-1', {
      startDate: '2026-12-31',
      endDate: '2026-12-31',
    });

    const analyticsCall = axios.get.mock.calls.find(([url]) => url.endsWith('/template_analytics'));
    expect(analyticsCall[1].params).toMatchObject({
      start: '2026-12-31',
      end: '2027-01-01',
    });
    expect(result.range).toEqual({ startDate: '2026-12-31', endDate: '2026-12-31', days: 1 });
  });

  test('rejects a range longer than 90 days before touching the database', async () => {
    await expect(
      getTemplateCosts('company-1', { startDate: '2026-01-01', endDate: '2026-04-01' })
    ).rejects.toMatchObject({ code: 'INVALID_DATE_RANGE', statusCode: 400 });
    expect(getSharedPrismaClient).not.toHaveBeenCalled();
  });

  test('returns a clear error when the company has no complete Meta session', async () => {
    getSharedPrismaClient.mockReturnValue(makePrisma({ sessions: [] }));

    await expect(getTemplateCosts('company-1', RANGE)).rejects.toMatchObject({
      code: 'META_NOT_CONFIGURED',
      statusCode: 400,
    });
    expect(MetaCloudProvider.listTemplates).not.toHaveBeenCalled();
  });

  test('maps Meta partner-billing cost errors to a user-facing code', async () => {
    MetaCloudProvider.listTemplates.mockResolvedValue([
      { id: '1', name: 'tpl', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]);
    getSharedPrismaClient.mockReturnValue(makePrisma());
    axios.get.mockImplementation((url) => {
      if (url.endsWith('/waba-123')) return Promise.resolve({ data: { currency: 'USD' } });
      return Promise.reject({
        response: {
          status: 400,
          data: { error: { code: 100, message: 'Cost not available for Solution Partner credit line' } },
        },
      });
    });

    await expect(getTemplateCosts('company-1', RANGE)).rejects.toMatchObject({
      code: 'META_COST_UNAVAILABLE_PARTNER',
      statusCode: 400,
    });
  });
});
