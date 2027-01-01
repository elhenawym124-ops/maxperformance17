'use strict';
/** The staff's posts list must show ad posts that exist only in comments, newest activity first. */
const mockDb = {
  facebookPost: { findMany: jest.fn() },
  facebookComment: { groupBy: jest.fn(), findMany: jest.fn() },
  postResponseSettings: { findMany: jest.fn() },
  pageResponseSettings: { findUnique: jest.fn() }
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockDb }));
jest.mock('../../services/comments/graph', () => ({}));
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../utils/allFunctions', () => ({ getPageToken: jest.fn() }));
jest.mock('../../utils/facebookMessageTracker', () => ({ recordSystemSentFacebookMessage: jest.fn() }));

const controller = require('../../controller/commentController');
const POST = (postId, postedAt, extra = {}) => ({ postId, message: postId, mediaUrl: null, postedAt: new Date(postedAt), ...extra });
const GROUP = (postId, first, last) => ({ postId, _min: { createdTime: new Date(first) }, _max: { createdTime: new Date(last) } });
const COMMENT = (postId, createdTime) => ({
  id: `${postId}-${createdTime}`, postId, respondedAt: null, createdTime: new Date(createdTime),
  message: 'hi', senderName: 's', senderId: '1', response: null, isFiltered: false
});

function setupPage({ posts = [], groups = [], extraRows = [], comments = [] }) {
  mockDb.facebookPost.findMany.mockImplementation(async ({ where }) => (
    where.postId?.in ? extraRows.filter((row) => where.postId.in.includes(row.postId)) : posts
  ));
  mockDb.facebookComment.groupBy.mockResolvedValue(groups);
  mockDb.facebookComment.findMany.mockImplementation(async ({ where }) => comments
    .filter((comment) => where.postId.in.includes(comment.postId))
    .sort((a, b) => b.createdTime - a.createdTime));
}

const call = async (query = {}, user = { companyId: 'c1' }) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } };
  await controller.getPostsByPageId({ params: { pageId: '900' }, query, user }, res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.postResponseSettings.findMany.mockResolvedValue([]);
  mockDb.pageResponseSettings.findUnique.mockResolvedValue(null);
  setupPage({});
});

test('an ad post known only from comments is listed with its comment times', async () => {
  setupPage({
    posts: [POST('p1', '2027-01-02T00:00:00Z')],
    groups: [GROUP('p1', '2027-01-02T00:00:00Z', '2027-01-02T00:00:00Z'), GROUP('ad1', '2027-01-01T00:00:00Z', '2027-01-03T00:00:00Z')],
    comments: [COMMENT('p1', '2027-01-02T00:00:00Z'), COMMENT('ad1', '2027-01-03T00:00:00Z'), COMMENT('ad1', '2027-01-01T00:00:00Z')]
  });
  const res = await call();
  expect(res.body.success).toBe(true);
  expect(res.body.data.map((post) => post.postId)).toEqual(['ad1', 'p1']);
  expect(res.body.data[0]).toMatchObject({
    postId: 'ad1', pageId: '900', message: null, pictureUrl: null, responseMethod: 'manual',
    totalComments: 2, respondedComments: 0, pendingComments: 2, responseRate: 0,
    latestComment: { postId: 'ad1', createdTime: new Date('2027-01-03T00:00:00Z') },
    firstCommentTime: new Date('2027-01-01T00:00:00Z'),
    lastCommentTime: new Date('2027-01-03T00:00:00Z')
  });
});

test('a post outside the limit whose row exists takes its fields from facebook_posts', async () => {
  setupPage({
    posts: [POST('p1', '2027-01-05T00:00:00Z')],
    groups: [GROUP('p1', '2027-01-05T00:00:00Z', '2027-01-05T00:00:00Z'), GROUP('old1', '2027-01-03T00:00:00Z', '2027-01-04T00:00:00Z')],
    extraRows: [POST('old1', '2026-12-01T00:00:00Z', { message: 'old post', mediaUrl: 'img.jpg' })],
    comments: [COMMENT('p1', '2027-01-05T00:00:00Z'), COMMENT('old1', '2027-01-04T00:00:00Z'), COMMENT('old1', '2027-01-03T00:00:00Z')]
  });
  const res = await call();
  expect(res.body.data.map((post) => post.postId)).toEqual(['p1', 'old1']);
  expect(res.body.data[1]).toMatchObject({ postId: 'old1', message: 'old post', pictureUrl: 'img.jpg', totalComments: 2 });
});

test('a page without posts or comments answers an empty list', async () => {
  const res = await call();
  expect(res.body).toEqual({ success: true, data: [] });
  expect(mockDb.facebookComment.findMany).not.toHaveBeenCalled();
});

test('a search does not add comment-only posts', async () => {
  setupPage({
    posts: [POST('p1', '2027-01-02T00:00:00Z')],
    groups: [GROUP('p1', '2027-01-02T00:00:00Z', '2027-01-02T00:00:00Z'), GROUP('ad1', '2027-01-01T00:00:00Z', '2027-01-03T00:00:00Z')],
    comments: [COMMENT('p1', '2027-01-02T00:00:00Z'), COMMENT('ad1', '2027-01-03T00:00:00Z')]
  });
  const res = await call({ search: 'x' });
  expect(res.body.data.map((post) => post.postId)).toEqual(['p1']);
  expect(mockDb.facebookPost.findMany).toHaveBeenCalledTimes(1);
});

test('page 2 does not add comment-only posts', async () => {
  setupPage({
    posts: [POST('p2', '2027-01-01T00:00:00Z')],
    groups: [GROUP('p2', '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z'), GROUP('ad1', '2027-01-01T00:00:00Z', '2027-01-03T00:00:00Z')],
    comments: [COMMENT('p2', '2027-01-01T00:00:00Z'), COMMENT('ad1', '2027-01-03T00:00:00Z')]
  });
  const res = await call({ page: '2' });
  expect(res.body.data.map((post) => post.postId)).toEqual(['p2']);
  expect(mockDb.facebookPost.findMany).toHaveBeenCalledTimes(1);
});

test('the list is ordered by the later of postedAt and last comment time', async () => {
  setupPage({
    posts: [POST('p2', '2027-01-05T00:00:00Z'), POST('p1', '2027-01-01T00:00:00Z')],
    groups: [
      GROUP('p2', '2027-01-05T00:00:00Z', '2027-01-05T00:00:00Z'),
      GROUP('p1', '2027-01-01T00:00:00Z', '2027-01-10T00:00:00Z'),
      GROUP('ad1', '2027-01-02T00:00:00Z', '2027-01-20T00:00:00Z')
    ],
    comments: [
      COMMENT('p2', '2027-01-05T00:00:00Z'),
      COMMENT('p1', '2027-01-10T00:00:00Z'),
      COMMENT('p1', '2027-01-01T00:00:00Z'),
      COMMENT('ad1', '2027-01-20T00:00:00Z'),
      COMMENT('ad1', '2027-01-02T00:00:00Z')
    ]
  });
  const res = await call();
  expect(res.body.data.map((post) => post.postId)).toEqual(['ad1', 'p1', 'p2']);
});

test('every query is filtered by the company and page', async () => {
  setupPage({
    posts: [POST('p1', '2027-01-02T00:00:00Z')],
    groups: [GROUP('p1', '2027-01-02T00:00:00Z', '2027-01-02T00:00:00Z'), GROUP('ad1', '2027-01-01T00:00:00Z', '2027-01-03T00:00:00Z')],
    comments: [COMMENT('p1', '2027-01-02T00:00:00Z'), COMMENT('ad1', '2027-01-03T00:00:00Z')]
  });
  await call();
  for (const [query] of mockDb.facebookPost.findMany.mock.calls) {
    expect(query.where.companyId).toBe('c1');
    expect(query.where.pageId).toBe('900');
  }
  expect(mockDb.facebookPost.findMany).toHaveBeenCalledTimes(2);
  expect(mockDb.facebookComment.groupBy).toHaveBeenCalledTimes(1);
  expect(mockDb.facebookComment.groupBy.mock.calls[0][0].where).toEqual({ companyId: 'c1', pageId: '900' });
  for (const [query] of mockDb.facebookComment.findMany.mock.calls) {
    expect(query.where.companyId).toBe('c1');
    expect(query.where.pageId).toBe('900');
  }
  for (const [query] of mockDb.postResponseSettings.findMany.mock.calls) {
    expect(query.where.companyId).toBe('c1');
  }
  expect(mockDb.pageResponseSettings.findUnique.mock.calls[0][0].where.pageId_companyId).toEqual({ pageId: '900', companyId: 'c1' });
});
