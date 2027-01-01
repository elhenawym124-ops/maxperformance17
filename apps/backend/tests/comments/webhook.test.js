'use strict';
/** The door Facebook knocks on: every comment event reaches the comment service, the page's own included. */
const PAGE = { id: 'row', pageId: '900', pageName: 'Shop', companyId: 'c1', status: 'connected' };
const mockDb = { facebookPage: { findUnique: jest.fn(async () => PAGE), findFirst: jest.fn(async () => PAGE) } };
const mockHandle = jest.fn(async () => null);
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  getSharedPrismaClientAsync: async () => mockDb,
  safeQuery: (fn) => fn(mockDb),
  executeWithRetry: (fn) => fn(mockDb),
  healthCheck: async () => ({ status: 'healthy' }),
}));
jest.mock('../../services/comments/intake', () => ({ handleComment: (...args) => mockHandle(...args) }));
jest.mock('../../utils/webhookSignature', () => ({
  ...jest.requireActual('../../utils/webhookSignature'),
  verifyMetaWebhookSignatureAgainstApps: () => ({ ok: true, matchedApp: 'primary', appId: '1' }),
}));

const { postWebhook } = require('../../controller/webhookController');

const send = async (values) => {
  const body = { object: 'page', entry: [{ id: '900', time: 1, changes: values.map((value) => ({ field: 'feed', value })) }] };
  const res = { status: jest.fn(() => res), send: jest.fn(() => res), json: jest.fn(() => res) };
  await postWebhook({ body, headers: {}, rawBody: Buffer.from(JSON.stringify(body)) }, res);
  expect(res.status).toHaveBeenCalledWith(200);
};
const comment = (extra) => ({ item: 'comment', verb: 'add', comment_id: '1_2', post_id: '900_1', from: { id: '55' }, message: 'بكام؟', ...extra });

beforeEach(() => mockHandle.mockClear());

test('new, edited and removed comments, and the answers of the page, all arrive', async () => {
  const events = [comment(), comment({ verb: 'edited' }), comment({ verb: 'remove', message: undefined }), comment({ comment_id: '1_3', parent_id: '1_2', from: { id: '900' } }), comment({ message: undefined, photo: 'x' })];
  await send(events);
  expect(mockHandle.mock.calls).toEqual(events.map((value) => [value, '900']));
});

test('likes and posts are not comments', async () => {
  await send([{ item: 'reaction', verb: 'add', post_id: '900_1' }, { item: 'status', verb: 'add', post_id: '900_1' }]);
  expect(mockHandle).not.toHaveBeenCalled();
});

test('one comment that fails does not stop the next', async () => {
  mockHandle.mockRejectedValueOnce(new Error('db'));
  await send([comment(), comment({ comment_id: '1_4' })]);
  expect(mockHandle).toHaveBeenCalledTimes(2);
});
