/** Images: one daily limit for the page and for the agents, and a failure that answers instead of hanging. */
const mockPrisma = { systemSettings: { findUnique: jest.fn() }, $queryRawUnsafe: jest.fn(), $executeRawUnsafe: jest.fn() };
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/aiServiceAdminClient', () => ({}));
jest.mock('axios', () => ({ post: jest.fn() }));

const axios = require('axios');
const { generateImage, generateCaption } = require('../../controller/aiImageController');

const AGENT = { id: 'ai-service', role: 'AI_SERVICE', companyId: 'c1', service: true };
const call = async (handler, body) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await handler({ user: AGENT, body }, res);
  return res;
};
/** The row written to the usage log, by column. */
const logged = () => {
  const [, , keyId, keyName, companyId, action, status, , model, message, metadata] = mockPrisma.$executeRawUnsafe.mock.calls[0];
  return { keyId, keyName, companyId, action, status, model, message, metadata };
};

let used;
beforeEach(() => {
  jest.clearAllMocks();
  used = 0;
  mockPrisma.systemSettings.findUnique.mockResolvedValue({
    config: { defaultTier: 'fast', defaultMaxRequestsPerDay: 2, tiers: { fast: { model: 'google/gemini-3.1-flash-lite-image' } }, companies: {} },
  });
  mockPrisma.$queryRawUnsafe.mockImplementation(async (sql) =>
    (sql.includes('COUNT(*)') ? [{ count: used }] : [{ id: 'k1', apiKey: 'x', name: 'router' }]));
  mockPrisma.$executeRawUnsafe.mockResolvedValue(1);
});

test('an agent is held to the company limit and gets its plan model', async () => {
  axios.post.mockResolvedValue({ data: { model: 'm', usage: { cost: 0.04 }, choices: [{ message: { content: 'https://cdn.test/a.png' } }] } });
  const res = await call(generateImage, { prompt: 'x' });
  expect(res.body).toMatchObject({ success: true, data: { imageUrl: 'https://cdn.test/a.png' } });
  expect(axios.post.mock.calls[0][1].model).toBe('google/gemini-3.1-flash-lite-image');
  expect(logged()).toMatchObject({ companyId: 'c1', status: 'success', metadata: '{"cost":0.04}' });

  used = 2;
  const refused = await call(generateImage, { prompt: 'x' });
  expect(refused.statusCode).toBe(429);
  expect(axios.post).toHaveBeenCalledTimes(1);
});

test('only finished images count towards the limit, not captions or failures', async () => {
  await call(generateImage, { prompt: 'x' });
  const count = mockPrisma.$queryRawUnsafe.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('COUNT(*)'));
  expect(count).toContain("action = 'generation_success'");
});

test.each([
  ['an image', generateImage, { prompt: 'x' }, 'generation_failed'],
  ['a caption', generateCaption, { structured: {} }, 'caption_failed'],
])('%s that fails is answered and logged', async (_what, handler, body, action) => {
  axios.post.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 402, data: { error: { message: 'no credit' } } } }));
  const res = await call(handler, body);
  expect(res).toMatchObject({ statusCode: 402, body: { success: false, message: 'no credit' } });
  expect(logged()).toMatchObject({ keyId: 'k1', companyId: 'c1', action, status: 'failed', message: 'no credit' });
});
