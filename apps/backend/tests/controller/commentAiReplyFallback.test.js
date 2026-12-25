/** When the AI gives no reply, the merchant's instructions must not be posted as one. */
const PROMPT = 'You are a support agent. Never mention discounts.';
const mockPrisma = {
  facebookPost: { findFirst: jest.fn(), findUnique: jest.fn() },
  postResponseSettings: { findFirst: jest.fn(), findUnique: jest.fn() },
  facebookComment: { findMany: jest.fn(), update: jest.fn() },
  customer: { findFirst: jest.fn(async () => null) },
};
const mockAny = new Proxy(mockPrisma, {
  get: (target, model) => target[model] || new Proxy({}, { get: () => async () => ({ responseMethod: 'ai', aiPrompt: PROMPT }) }),
});
const mockReply = jest.fn(async () => true);

jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockAny }));
jest.mock('../../utils/allFunctions', () => ({
  sendFacebookCommentReply: (...args) => mockReply(...args),
  getPageToken: async () => ({ pageAccessToken: 'page-token' }),
}));
jest.mock('../../utils/production-facebook-fix', () => ({ sendProductionFacebookMessage: jest.fn() }));

const axios = require('axios');
const { applyPostResponseMethod } = require('../../controller/commentController');

const run = async () => {
  const res = { status: jest.fn(() => res), json: jest.fn() };
  await applyPostResponseMethod({ params: { postId: 'p1' }, user: { companyId: 'c1' }, body: {} }, res);
  return res.json.mock.calls[0][0];
};

beforeEach(() => {
  jest.clearAllMocks();
  const settings = { responseMethod: 'ai', aiPrompt: PROMPT, companyId: 'c1' };
  for (const model of ['facebookPost', 'postResponseSettings']) {
    mockPrisma[model].findFirst.mockResolvedValue(settings);
    mockPrisma[model].findUnique.mockResolvedValue(settings);
  }
  mockPrisma.facebookComment.findMany.mockResolvedValue([{ id: 'x', commentId: 'fb-1', pageId: 'pg', companyId: 'c1', message: 'price?' }]);
});
afterEach(() => { delete process.env.OPENAI_API_KEY; });

test.each([
  ['the key is missing', () => {}],
  ['the request fails', () => { process.env.OPENAI_API_KEY = 'test'; axios.post.mockRejectedValue(new Error('down')); }],
  ['the answer is empty', () => { process.env.OPENAI_API_KEY = 'test'; axios.post.mockResolvedValue({ data: { choices: [] } }); }],
])('posts nothing and leaves the comment pending when %s', async (_name, arrange) => {
  arrange();
  const body = await run();

  expect(body).toMatchObject({ success: true, data: { processedComments: 0 } });
  expect(mockReply).not.toHaveBeenCalled();
  expect(mockPrisma.facebookComment.update).not.toHaveBeenCalled();
});

test('posts a real AI reply', async () => {
  process.env.OPENAI_API_KEY = 'test';
  axios.post.mockResolvedValue({ data: { choices: [{ message: { content: 'It is 200 EGP' } }] } });
  const body = await run();

  expect(body.data.processedComments).toBe(1);
  expect(mockReply).toHaveBeenCalledWith('fb-1', 'It is 200 EGP', 'page-token');
});
