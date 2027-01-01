'use strict';
/** What staff press on the comments screen: the answer is "done" only when Facebook said so. */
const mockDb = {
  facebookComment: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  facebookPage: { findFirst: jest.fn() },
  postResponseSettings: { findUnique: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
  pageResponseSettings: { findUnique: jest.fn(), upsert: jest.fn() },
};
const mockGraph = { replyPublicly: jest.fn(), replyPrivately: jest.fn(), setHidden: jest.fn(), remove: jest.fn() };
const mockToken = jest.fn();
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockDb }));
jest.mock('../../services/comments/graph', () => mockGraph);
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../utils/allFunctions', () => ({ getPageToken: (...args) => mockToken(...args) }));
jest.mock('../../utils/facebookMessageTracker', () => ({ recordSystemSentFacebookMessage: jest.fn() }));

const controller = require('../../controller/commentController');
const COMMENT = { id: 'x', commentId: '1_2', postId: '900_1', pageId: '900', companyId: 'c1', senderId: '55' };
const call = async (name, { params = { id: 'x' }, body = {} } = {}) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await controller[name]({ params, body, query: {}, user: { companyId: 'c1' } }, res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockToken.mockResolvedValue({ pageAccessToken: 'token', companyId: 'c1' });
  mockDb.facebookComment.findFirst.mockResolvedValue(COMMENT);
  mockDb.facebookComment.update.mockImplementation(async ({ data }) => ({ ...COMMENT, ...data }));
  mockDb.facebookPage.findFirst.mockResolvedValue({ id: 'p' });
  for (const fn of Object.values(mockGraph)) fn.mockResolvedValue({ ok: true, id: 'sent' });
});

test('a public reply sends no private message', async () => {
  const res = await call('sendManualResponseToFacebook', { body: { response: 'اهلا', mode: 'public' } });
  expect(res.body).toMatchObject({ success: true, privateOk: null, data: { response: 'اهلا', repliedBy: 'staff' } });
  expect(mockGraph.replyPrivately).not.toHaveBeenCalled();
});

test('a private message staff choose to send goes out even while the customer is writing', async () => {
  mockDb.customer = { findFirst: jest.fn(async () => ({ id: 'known' })) };
  mockDb.conversation = { findFirst: jest.fn(async () => ({ id: 'chat' })), update: jest.fn(async () => ({ id: 'chat' })) };
  mockDb.message = { create: jest.fn() };
  const res = await call('sendManualResponseToFacebook', { body: { response: 'اهلا', mode: 'both' } });
  expect(res.body.privateOk).toBe(true);
  expect(mockGraph.replyPrivately).toHaveBeenCalledTimes(1);
});

test('a refused reply answers with the reason and stays waiting', async () => {
  mockGraph.replyPublicly.mockResolvedValue({ ok: false, error: 'السبب' });
  const res = await call('sendManualResponseToFacebook', { body: { response: 'اهلا' } });
  expect(res).toMatchObject({ statusCode: 422, body: { success: false, error: 'السبب' } });
  expect(mockDb.facebookComment.update.mock.calls[0][0].data).toEqual({ replyError: 'السبب' });
});

test('a comment already answered in another tab is not answered again', async () => {
  mockDb.facebookComment.findFirst.mockResolvedValue({ ...COMMENT, respondedAt: new Date() });
  expect((await call('sendManualResponseToFacebook', { body: { response: 'اهلا' } })).statusCode).toBe(409);
  expect(mockGraph.replyPublicly).not.toHaveBeenCalled();
});

test('switching a page to the agent leaves what already waits to staff; changing its text does not', async () => {
  const save = (body) => call('setPageResponseMethod', { params: { pageId: '900' }, body });
  mockDb.pageResponseSettings.findUnique.mockResolvedValueOnce({ responseMethod: 'manual' }).mockResolvedValueOnce({ responseMethod: 'ai' });
  await save({ responseMethod: 'ai' });
  await save({ responseMethod: 'ai', aiPrompt: 'باختصار' });
  expect(mockDb.facebookComment.updateMany.mock.calls).toEqual([[{ where: { pageId: '900', companyId: 'c1', respondedAt: null }, data: { replyAttempts: 3 } }]]);
});

test('a comment of another company is not found', async () => {
  mockDb.facebookComment.findFirst.mockResolvedValue(null);
  for (const name of ['sendManualResponseToFacebook', 'setCommentVisibility', 'deleteFacebookComment']) {
    expect((await call(name, { body: { response: 'x', hidden: true } })).statusCode).toBe(404);
  }
  expect(mockDb.facebookComment.findFirst.mock.calls.every(([query]) => query.where.companyId === 'c1')).toBe(true);
});

test('a comment Facebook would not delete stays in the list', async () => {
  mockGraph.remove.mockResolvedValue({ ok: false, error: 'السبب' });
  expect(await call('deleteFacebookComment')).toMatchObject({ statusCode: 422, body: { error: 'السبب' } });
  expect(mockDb.facebookComment.deleteMany).not.toHaveBeenCalled();
  mockGraph.remove.mockResolvedValue({ ok: false, gone: true });
  expect((await call('deleteFacebookComment')).body.success).toBe(true);
});

test('deleting many says which ones went', async () => {
  mockDb.facebookComment.findMany.mockResolvedValue([COMMENT, { ...COMMENT, id: 'y' }]);
  mockGraph.remove.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: 'السبب' });
  const res = await call('bulkDeleteFacebookComments', { body: { ids: ['x', 'y'] } });
  expect(res.body).toMatchObject({ success: true, deletedIds: ['x'], failedCount: 1, error: 'السبب' });
});

test('saving the page choice keeps the texts of the other methods', async () => {
  mockDb.pageResponseSettings.upsert.mockImplementation(async ({ update }) => update);
  const res = await call('setPageResponseMethod', { params: { pageId: '900' }, body: { responseMethod: 'ai', delayReply: true } });
  expect(res.body.data).toEqual({ responseMethod: 'ai', aiPrompt: null, delayReply: true });
  expect((await call('setPageResponseMethod', { params: { pageId: '900' }, body: { responseMethod: 'fixed', commentMessages: [' '] } })).statusCode).toBe(400);
});

test('a post can go back to following its page', async () => {
  const res = await call('setPostResponseMethod', { params: { postId: '900_1' }, body: { responseMethod: 'page' } });
  expect(res.body).toEqual({ success: true, data: null });
  expect(mockDb.postResponseSettings.deleteMany).toHaveBeenCalledWith({ where: { postId: '900_1', companyId: 'c1' } });
});

test('answering the waiting comments needs an automatic choice', async () => {
  mockDb.facebookComment.findMany.mockResolvedValue([COMMENT]);
  mockDb.postResponseSettings.findUnique.mockResolvedValue({ responseMethod: 'manual' });
  expect((await call('applyPostResponseMethod', { params: { postId: '900_1' } })).statusCode).toBe(400);
});
