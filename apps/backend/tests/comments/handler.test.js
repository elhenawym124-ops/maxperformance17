'use strict';
/** One comment from Facebook to the database and back, with Facebook and the database faked. */
const mockDb = {
  aiSetting: { findUnique: jest.fn() },
  facebookPage: { findUnique: jest.fn(), findFirst: jest.fn() },
  facebookComment: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
  postResponseSettings: { findUnique: jest.fn() },
  pageResponseSettings: { findUnique: jest.fn() },
};
jest.mock('axios', () => Object.assign(jest.fn(), { get: jest.fn(), post: jest.fn(), delete: jest.fn(), create: () => ({}) }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockDb,
  getSharedPrismaClientAsync: async () => mockDb,
  safeQuery: (fn) => fn(mockDb),
  executeWithRetry: (fn) => fn(mockDb),
}));

const axios = require('axios');
const { handleFacebookComment } = require('../../utils/allFunctions');

const PAGE = { id: 'row', pageId: '900', pageAccessToken: 'token', pageName: 'Shop', companyId: 'c1', status: 'connected' };
const comment = (message, extra = {}) => ({ comment_id: '1_2', post_id: '900_1', from: { id: '55', name: 'Mona' }, message, created_time: 1798800000, ...extra });
const saved = () => mockDb.facebookComment.create.mock.calls.at(-1)?.[0].data;

beforeEach(() => {
  jest.clearAllMocks();
  for (const model of Object.values(mockDb)) for (const fn of Object.values(model)) fn.mockResolvedValue(null);
  mockDb.facebookPage.findUnique.mockResolvedValue(PAGE);
  mockDb.facebookPage.findFirst.mockResolvedValue(PAGE);
  mockDb.facebookComment.create.mockResolvedValue({ id: 'saved' });
  axios.post.mockResolvedValue({ data: { success: true, id: 'reply' } });
  axios.delete.mockResolvedValue({ data: { success: true } });
  axios.get.mockResolvedValue({ data: {} });
});

const touchedComment = () => [...axios.delete.mock.calls, ...axios.post.mock.calls].filter(([url]) => String(url).endsWith('/1_2'));

test('an everyday word is saved and nothing is removed from Facebook', async () => {
  await handleFacebookComment(comment('انتو شغالين؟ والمقاس واسع ولا ضيق؟'), '900');
  expect(saved()).toMatchObject({ commentId: '1_2', companyId: 'c1', message: 'انتو شغالين؟ والمقاس واسع ولا ضيق؟' });
  expect(saved().isFiltered).toBeUndefined();
  expect(touchedComment()).toEqual([]);
});

test('an insult is hidden and stays in the list, marked', async () => {
  await handleFacebookComment(comment('دول نصابين'), '900');
  expect(axios.delete).not.toHaveBeenCalled();
  expect(touchedComment()).toHaveLength(1);
  expect(saved()).toMatchObject({ isFiltered: true, filterReason: 'hide: نصابين' });
});

test('a word the merchant chose is deleted when they asked for that', async () => {
  mockDb.facebookPage.findUnique.mockResolvedValue({ ...PAGE, autoFilterEnabled: true, negativeKeywords: 'منافس', negativeCommentAction: 'delete' });
  await handleFacebookComment(comment('جربوا منافس تاني'), '900');
  expect(axios.delete).toHaveBeenCalledTimes(1);
  expect(saved()).toMatchObject({ isFiltered: true, filterReason: 'delete: منافس' });
});

test('a refused hide is not shown as hidden', async () => {
  axios.post.mockRejectedValue(new Error('no permission'));
  await handleFacebookComment(comment('دول نصابين'), '900');
  expect(saved()).toMatchObject({ isFiltered: false });
});
