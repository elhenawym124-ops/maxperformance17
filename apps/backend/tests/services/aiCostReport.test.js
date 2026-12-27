/** What AI cost each company: real provider prices, every request, and nothing guessed. */
const mockPrisma = { aiProviderLog: { groupBy: jest.fn() }, company: { findMany: jest.fn() }, $queryRaw: jest.fn() };
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

const { getCompanyConsumption } = require('../../services/aiCostReportService');
const { estimateProviderCost, calculateCost } = require('../../config/modelCosts');

const usage = (row) => ({ companyId: 'c1', model: 'deepseek-flash', reported: false, peak: false, requests: 1, input: 0, output: 0, cached: 0, cost: 0, ...row });
const answer = ({ usageRows = [], images = [], first = null }) => mockPrisma.$queryRaw.mockImplementation(async (strings) => {
  const sql = strings.join('');
  if (sql.includes('min(created_at)')) return [{ first }];
  return sql.includes('ai_usage_events') ? usageRows : images;
});

beforeEach(() => {
  mockPrisma.company.findMany.mockResolvedValue([{ id: 'c1', name: 'أ' }]);
  mockPrisma.aiProviderLog.groupBy.mockResolvedValue([]);
});

test('DeepSeek is priced as it bills: cached input almost free, double at peak', () => {
  const tokens = { input: 1e6, cached: 5e5, output: 1e6 };
  expect(estimateProviderCost('deepseek-v4-flash', tokens)).toBeCloseTo(0.6765, 6);
  expect(estimateProviderCost('models/deepseek-flash', { ...tokens, peak: true })).toBeCloseTo(1.353, 6);
});

test('customer credit prices stay as they were', () => {
  expect(calculateCost('gemini-2.5-flash', 1e6, 1e6)).toBeCloseTo(0.375, 6);
  expect(estimateProviderCost('gemini-2.5-flash', { input: 1e6, output: 1e6 })).toBeCloseTo(2.8, 6);
});

test('a price from the provider wins, and an unknown model is named instead of guessed', async () => {
  answer({
    usageRows: [
      usage({ reported: true, cost: 0.25, input: 10, output: 5 }),
      usage({ model: 'gemma4:31b-cloud', requests: 7, input: 100 }),
    ],
    images: [{ companyId: 'c1', model: 'openai/gpt-image-2', requests: 3, priced: 2, cost: 0.08 }],
  });
  const { summary, companies } = await getCompanyConsumption(30);
  expect(companies[0]).toMatchObject({ id: 'c1', totalCost: 0.33, totalTokens: 115 });
  expect(summary.unpriced).toEqual([{ model: 'gemma4:31b-cloud', count: 7 }, { model: 'openai/gpt-image-2', count: 1 }]);
});

test('work of the platform itself is in the total, in a row of its own', async () => {
  answer({ usageRows: [usage({ companyId: null, reported: true, cost: 2 }), usage({ reported: true, cost: 1 })] });
  const { summary, companies } = await getCompanyConsumption(30);
  expect(summary).toMatchObject({ totalCost: 3, activeCompanies: 1 });
  expect(companies.map((c) => c.id)).toEqual(['platform', 'c1']);
});

test('says when costs started, only if that is inside the period', async () => {
  const first = new Date(Date.now() - 10 * 86400000);
  answer({ first });
  expect((await getCompanyConsumption(30)).summary.costSince).toBe(first);
  expect((await getCompanyConsumption(7)).summary.costSince).toBeNull();
});
