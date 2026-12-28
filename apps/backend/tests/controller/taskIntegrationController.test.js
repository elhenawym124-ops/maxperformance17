// A key or webhook saved with "activate now" unticked must start disabled.
const create = jest.fn(async ({ data }) => ({ id: 'x1', ...data }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({ taskApiCredential: { create }, taskWebhookEndpoint: { create }, user: { findMany: async () => [] } }),
}));

const controller = require('../../controller/taskIntegrationController');

const run = async (handler, body) => {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  await handler({ user: { userId: 'boss', companyId: 'c1', role: 'COMPANY_ADMIN' }, body, params: {}, query: {}, headers: {} }, res);
  return res;
};

beforeEach(() => create.mockClear());

test.each([
  ['key', 'createCredential', { name: 'k', scopes: ['tasks:read'] }],
  ['webhook', 'createWebhook', { name: 'w', targetUrl: 'https://example.com/hook', subscribedEvents: ['task.created'] }],
])('a new %s follows the activation box, and is active by default', async (_kind, handler, body) => {
  for (const [sent, stored] of [[false, false], [true, true], [undefined, true]]) {
    const res = await run(controller[handler], { ...body, isActive: sent });
    expect(res.statusCode).toBe(201);
    expect(create.mock.calls.pop()[0].data.isActive).toBe(stored);
  }
});
