'use strict';
/** One comment from Facebook to the answer and back, with Facebook, the agent and the database faked. */
const mockRows = new Map();
const matches = (row, where) => Object.entries(where).every(([key, value]) => {
  if (key === 'AND') return value.every((part) => matches(row, part));
  if (key === 'OR') return value.some((part) => matches(row, part));
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.entries(value).every(([op, v]) => (op === 'lt' ? row[key] < v : op === 'lte' ? row[key] <= v : op === 'gte' ? row[key] >= v : op === 'in' ? v.includes(row[key]) : false));
  }
  return (row[key] ?? null) === value;
});
const write = (row, data) => {
  for (const [key, value] of Object.entries(data)) row[key] = value?.increment ? (row[key] || 0) + value.increment : value;
  row.updatedAt = new Date();
  return { ...row };
};
const mockComments = {
  findUnique: jest.fn(async ({ where }) => { const row = [...mockRows.values()].find((r) => matches(r, where)); return row ? { ...row } : null; }),
  findMany: jest.fn(async ({ where, take }) => [...mockRows.values()].filter((r) => matches(r, where)).slice(0, take).map((r) => ({ ...r }))),
  create: jest.fn(async ({ data }) => {
    if ([...mockRows.values()].some((r) => r.commentId === data.commentId)) throw Object.assign(new Error('unique'), { code: 'P2002' });
    const row = { id: `row-${data.commentId}`, isFiltered: false, replyAttempts: 0, respondedAt: null, response: null, parentId: null, createdAt: new Date(), ...data };
    mockRows.set(row.id, row);
    return { ...row };
  }),
  update: jest.fn(async ({ where, data }) => write(mockRows.get(where.id), data)),
  updateMany: jest.fn(async ({ where, data }) => { const hit = [...mockRows.values()].filter((r) => matches(r, where)); hit.forEach((r) => write(r, data)); return { count: hit.length }; }),
};
const mockDb = {
  aiSetting: { findUnique: jest.fn() },
  facebookPage: { findUnique: jest.fn() },
  facebookPost: { findUnique: jest.fn(), create: jest.fn() },
  facebookComment: mockComments,
  postResponseSettings: { findUnique: jest.fn(), findMany: jest.fn() },
  pageResponseSettings: { findUnique: jest.fn(), findMany: jest.fn() },
  customer: { findFirst: jest.fn(), create: jest.fn() },
  conversation: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  message: { create: jest.fn() },
};
const mockAgent = jest.fn();
let mockPageOwner = 'c1';
jest.mock('axios', () => jest.fn());
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockDb }));
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../services/aiSdkClient', () => ({ sendChatMessage: (...args) => mockAgent(...args) }));
jest.mock('../../utils/allFunctions', () => ({
  getPageToken: async () => ({ pageAccessToken: 'token', pageName: 'Shop', companyId: mockPageOwner }),
  trackPostVisit: async () => {},
}));

const axios = require('axios');
const { handleComment } = require('../../services/comments/intake');
const { answerWaitingComments, answerPost, leaveWaitingToStaff } = require('../../services/comments/autoReply');

const PAGE = { id: 'page-row', pageId: '900', pageName: 'Shop', pageAccessToken: 'token', companyId: 'c1', status: 'connected' };
const event = (extra = {}) => ({
  item: 'comment', verb: 'add', comment_id: '1_2', post_id: '900_1', parent_id: '900_1', from: { id: '55', name: 'منى' }, message: 'بكام؟', created_time: Math.floor(Date.now() / 1000), ...extra,
});
const row = (commentId = '1_2') => mockRows.get(`row-${commentId}`);
const calls = (part) => axios.mock.calls.map(([request]) => request).filter((request) => request.method !== 'get' && request.url.includes(part));
/** Everything that changes something on Facebook; reading the post does not count. */
const sent = () => axios.mock.calls.map(([request]) => request).filter(({ method }) => method !== 'get');
const refuse = (code, message = 'no', extra = {}) => Object.assign(new Error(message), { response: { data: { error: { code, message, ...extra } } } });
const pageAnswers = (settings) => mockDb.pageResponseSettings.findUnique.mockResolvedValue({ pageId: '900', companyId: 'c1', delayReply: false, ...settings });

beforeEach(() => {
  jest.clearAllMocks();
  mockRows.clear();
  mockPageOwner = 'c1';
  for (const [name, model] of Object.entries(mockDb)) if (name !== 'facebookComment') for (const fn of Object.values(model)) fn.mockReset().mockResolvedValue(null);
  mockDb.facebookPage.findUnique.mockResolvedValue(PAGE);
  mockDb.postResponseSettings.findMany.mockResolvedValue([]);
  mockDb.pageResponseSettings.findMany.mockResolvedValue([]);
  // The second question, "did they write since?", is no unless a test says otherwise.
  mockDb.customer.findFirst.mockImplementation(async ({ where }) => (where.conversations ? null : { id: 'known', facebookId: '55' }));
  mockDb.facebookPost.create.mockResolvedValue({});
  mockDb.conversation.create.mockResolvedValue({ id: 'chat' });
  mockDb.conversation.update.mockResolvedValue({ id: 'chat' });
  mockAgent.mockReset().mockResolvedValue({ status: 'ok', reply: 'السعر 200 جنيه' });
  axios.mockReset().mockImplementation(async ({ url }) => ({ data: url.endsWith('/messages') ? { message_id: 'mid', recipient_id: '55' } : { id: 'reply', success: true } }));
});

describe('what comes in', () => {
  test('an everyday word is saved and nothing is removed from Facebook', async () => {
    await handleComment(event({ message: 'انتو شغالين؟ والمقاس واسع ولا ضيق؟' }), '900');
    expect(row()).toMatchObject({ companyId: 'c1', isFiltered: false, respondedAt: null });
    expect(sent()).toEqual([]);
  });

  test('an insult is hidden, stays in the list marked, and gets no reply', async () => {
    pageAnswers({ responseMethod: 'ai' });
    await handleComment(event({ message: 'دول نصابين' }), '900');
    expect(row()).toMatchObject({ isFiltered: true, filterReason: 'hide: نصابين' });
    expect(calls('/1_2')[0]).toMatchObject({ method: 'post', data: { is_hidden: true } });
    expect(mockAgent).not.toHaveBeenCalled();
  });

  test('a word the merchant chose is deleted when they asked for that', async () => {
    mockDb.facebookPage.findUnique.mockResolvedValue({ ...PAGE, autoFilterEnabled: true, negativeKeywords: 'منافس', negativeCommentAction: 'delete' });
    await handleComment(event({ message: 'جربوا منافس تاني' }), '900');
    expect(axios.mock.calls[0][0].method).toBe('delete');
    expect(row()).toMatchObject({ isFiltered: true, filterReason: 'delete: منافس' });
  });

  test('a refused hide is not shown as hidden, and says why', async () => {
    axios.mockRejectedValue(refuse(200, 'permission'));
    await handleComment(event({ message: 'دول نصابين' }), '900');
    expect(row().isFiltered).toBe(false);
    expect(row().replyError).toMatch('لسه ظاهر');
  });

  test('a picture without text is kept for staff, not sent to the agent', async () => {
    pageAnswers({ responseMethod: 'ai' });
    await handleComment(event({ message: undefined, photo: 'https://img/1.jpg' }), '900');
    expect(row()).toMatchObject({ message: '', attachmentUrl: 'https://img/1.jpg', respondedAt: null });
    expect(mockAgent).not.toHaveBeenCalled();
  });

  test('an answer written inside Facebook closes the comment', async () => {
    await handleComment(event(), '900');
    await handleComment(event({ comment_id: '1_3', parent_id: '1_2', from: { id: '900' }, message: '200 جنيه' }), '900');
    expect(row()).toMatchObject({ response: '200 جنيه', repliedBy: 'facebook' });
    expect(mockRows.size).toBe(1);
  });

  test('an edit changes the text and is not answered again', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    await handleComment(event(), '900');
    await handleComment(event({ verb: 'edited', message: 'بكام دلوقتي؟' }), '900');
    expect(row().message).toBe('بكام دلوقتي؟');
    expect(calls('/comments')).toHaveLength(1);
  });

  test('a comment the customer removed no longer waits', async () => {
    await handleComment(event(), '900');
    await handleComment(event({ verb: 'remove', message: undefined }), '900');
    expect(row()).toMatchObject({ isFiltered: true, filterReason: 'removed' });
  });

  test('an unknown page saves nothing under another company', async () => {
    mockDb.facebookPage.findUnique.mockResolvedValue(null);
    await handleComment(event(), '777');
    expect(mockRows.size).toBe(0);
  });
});

describe('the automatic reply', () => {
  test('a customer we already know is answered, in public and in the chat', async () => {
    pageAnswers({ responseMethod: 'ai', aiPrompt: 'ماتذكرش الخصم' });
    mockDb.facebookPost.findUnique.mockResolvedValue({ companyId: 'c1', message: 'عرض الشتا' });
    await handleComment(event(), '900');
    expect(mockDb.customer.create).not.toHaveBeenCalled();
    expect(mockAgent.mock.calls[0][0]).toMatchObject({ channelAccountId: '900', memoryContext: { publicComment: { post: 'عرض الشتا', instructions: 'ماتذكرش الخصم' } } });
    expect(calls('/1_2/comments')[0].data).toEqual({ message: 'السعر 200 جنيه' });
    expect(calls('/900/messages')[0].data.recipient).toEqual({ comment_id: '1_2' });
    expect(row()).toMatchObject({ response: 'السعر 200 جنيه', repliedBy: 'ai', replyError: null });
    expect(mockDb.message.create).toHaveBeenCalledTimes(1);
  });

  test('a refused reply is not shown as answered', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    axios.mockRejectedValue(refuse(190, 'expired'));
    await handleComment(event(), '900');
    expect(row()).toMatchObject({ respondedAt: null, response: null, replyAttempts: 3 });
    expect(row().replyError).toMatch('اربطها من جديد');
    expect(mockDb.message.create).not.toHaveBeenCalled();
  });

  test('a private message that did not arrive is said, and is not shown in the chat', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    axios.mockImplementation(async ({ url }) => { if (url.endsWith('/messages')) throw refuse(10900, 'already replied'); return { data: { id: 'reply' } }; });
    await handleComment(event(), '900');
    expect(row().respondedAt).toBeInstanceOf(Date);
    expect(row().replyError).toMatch('الرسالة الخاصة ماوصلتش');
    expect(mockDb.message.create).not.toHaveBeenCalled();
  });

  test('the same event in two processes is answered once', async () => {
    pageAnswers({ responseMethod: 'ai' });
    await Promise.all([handleComment(event(), '900'), handleComment(event(), '900')]);
    expect(mockAgent).toHaveBeenCalledTimes(1);
    expect(calls('/comments')).toHaveLength(1);
  });

  test('a post set to manual stays manual on a page that answers', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockDb.postResponseSettings.findUnique.mockResolvedValue({ responseMethod: 'manual' });
    await handleComment(event(), '900');
    expect(mockAgent).not.toHaveBeenCalled();
  });

  test('people talking to each other are left alone; the same customer going on is answered', async () => {
    await handleComment(event(), '900');
    pageAnswers({ responseMethod: 'ai' });
    await handleComment(event({ comment_id: '1_4', parent_id: '1_2', from: { id: '66', name: 'صاحبتها' }, message: 'حلو اوي' }), '900');
    expect(mockAgent).not.toHaveBeenCalled();
    await handleComment(event({ comment_id: '1_5', parent_id: '1_2', message: 'والشحن كام؟' }), '900');
    expect(mockAgent).toHaveBeenCalledTimes(1);
  });

  test('a customer who goes on under the page\'s own reply is answered', async () => {
    pageAnswers({ responseMethod: 'ai' });
    await handleComment(event({ comment_id: '1_9', parent_id: 'page-reply', message: 'والشحن كام؟' }), '900');
    expect(row('1_9').repliedBy).toBe('ai');
  });

  test.each(['رقمك 01012345678 صح؟', 'رقمك ٠١٠١٢٣٤٥٦٧٨', 'هنكلمك على +20 101 234 5678', 'بعتنا على Mona@Mail.com'])('the customer\'s own contact never goes public: %s', async (reply) => {
    pageAnswers({ responseMethod: 'ai' });
    mockDb.customer.findFirst.mockImplementation(async ({ where }) => (where.conversations ? null : { id: 'known', phone: '01012345678', email: 'mona@mail.com' }));
    mockAgent.mockResolvedValue({ status: 'ok', reply });
    await handleComment(event(), '900');
    expect(calls('/1_2/comments')[0].data.message).toBe('بعتنالك التفاصيل في رسالة خاصة');
    expect(calls('/900/messages')[0].data.message.text).toBe(reply);
  });

  test.each([
    ['التفاصيل في الرسايل\nPRIVATE: القميص بـ 200 جنيه', 'التفاصيل في الرسايل', 'القميص بـ 200 جنيه'],
    ['تمام يا فندم private: ابعتلي رقمك', 'تمام يا فندم', 'ابعتلي رقمك'],
    ['PRIVATE: القميص بـ 200 جنيه', 'بعتنالك التفاصيل في رسالة خاصة', 'القميص بـ 200 جنيه'],
    ['تمام\nPRIVATE:', 'تمام', 'تمام'],
  ])('what is for the customer alone never goes public: %j', async (reply, open, alone) => {
    pageAnswers({ responseMethod: 'ai' });
    mockAgent.mockResolvedValue({ status: 'ok', reply });
    await handleComment(event(), '900');
    expect(calls('/1_2/comments')[0].data.message).toBe(open);
    expect(calls('/900/messages')[0].data.message.text).toBe(alone);
    expect(row().response).toBe(open);
  });

  test('a page that moved to another company is not used for the old comments', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockPageOwner = 'c2';
    await handleComment(event(), '900');
    expect(sent()).toEqual([]);
    expect(row().respondedAt).toBeNull();
  });

  test.each([
    [{ status: 'escalated', reply: null, escalation: { reason: 'agent_paused' } }, 'الوكيل موقوف دلوقتي'],
    [{ status: 'escalated', reply: null, escalation: { reason: 'no_agent_assigned' } }, 'مفيش وكيل متعيّن على فيسبوك'],
    [{ status: 'escalated', reply: null, escalation: { reason: 'x' } }, 'الوكيل سابه لموظف يرد'],
  ])('an agent that does not answer says why: %j', async (answer, reason) => {
    pageAnswers({ responseMethod: 'ai' });
    mockAgent.mockResolvedValue(answer);
    await handleComment(event(), '900');
    expect(row()).toMatchObject({ respondedAt: null, replyError: reason, replyAttempts: 3 });
  });

  test('a fault on our side is shown, not hidden', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockDb.customer.findFirst.mockRejectedValue(new Error('db'));
    await expect(handleComment(event(), '900')).rejects.toThrow('db');
    expect(row()).toMatchObject({ respondedAt: null, replyAttempts: 1, replyError: 'حصل عطل عندنا، هنحاول تاني' });
  });

  test('staff who answer while the agent writes win', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockAgent.mockImplementation(async () => { write(row(), { respondedAt: new Date(), response: 'رد الموظف', repliedBy: 'facebook' }); return { reply: 'متأخر' }; });
    await handleComment(event(), '900');
    expect(calls('/comments')).toHaveLength(0);
    expect(row().response).toBe('رد الموظف');
  });

  test.each([['NO_REPLY', 'الوكيل شاف إنه مش محتاج رد', 3], ['', 'الوكيل ماكتبش رد', 1]])('the agent writes %p: nothing is posted', async (reply, error, attempts) => {
    pageAnswers({ responseMethod: 'ai' });
    mockAgent.mockResolvedValue({ status: 'ok', reply });
    await handleComment(event(), '900');
    expect(sent()).toEqual([]);
    expect(row()).toMatchObject({ respondedAt: null, replyError: error, replyAttempts: attempts });
  });
});

describe('the post and the chat', () => {
  const ad = { id: '900_1', message: 'معسكر الشتا', full_picture: 'pic', created_time: '2026-12-20T10:00:00+0000' };
  const facebookHasTheAd = () => axios.mockImplementation(async ({ url }) => ({ data: url.includes('900_1?') ? ad : url.endsWith('/messages') ? { message_id: 'mid', recipient_id: '55' } : { id: 'reply' } }));

  test('the text of an ad is asked from Facebook, kept, and given to the agent', async () => {
    pageAnswers({ responseMethod: 'ai' });
    facebookHasTheAd();
    await handleComment(event({ message: 'تفاصيل' }), '900');
    expect(mockDb.facebookPost.create.mock.calls[0][0].data).toMatchObject({ postId: '900_1', pageId: '900', companyId: 'c1', message: 'معسكر الشتا', mediaUrl: 'pic' });
    expect(mockAgent.mock.calls[0][0].memoryContext.publicComment.post).toBe('معسكر الشتا');
  });

  test('a page answered by hand keeps the post for its screen too', async () => {
    facebookHasTheAd();
    await handleComment(event(), '900');
    expect(mockDb.facebookPost.create).toHaveBeenCalledTimes(1);
  });

  test('a post Facebook does not show does not stop the reply', async () => {
    pageAnswers({ responseMethod: 'ai' });
    axios.mockImplementation(async ({ url }) => { if (url.includes('900_1?')) throw refuse(10, 'permission'); return { data: { id: 'x', message_id: 'mid' } }; });
    await handleComment(event(), '900');
    expect(row().repliedBy).toBe('ai');
    expect(mockDb.facebookPost.create).not.toHaveBeenCalled();
  });

  test('the post of another company is not read', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockDb.facebookPost.findUnique.mockResolvedValue({ companyId: 'c2', message: 'سر' });
    await handleComment(event(), '900');
    expect(mockAgent.mock.calls[0][0].memoryContext.publicComment.post).toBeNull();
  });

  test('somebody who wrote in Messenger since the comment gets the public reply only', async () => {
    pageAnswers({ responseMethod: 'ai' });
    mockDb.customer.findFirst.mockResolvedValue({ id: 'known' });
    await handleComment(event(), '900');
    expect(calls('/1_2/comments')).toHaveLength(1);
    expect(calls('/900/messages')).toHaveLength(0);
    expect(row()).toMatchObject({ repliedBy: 'ai', replyError: null });
  });

  test('the chat Facebook opens by itself for a comment is not the customer writing', async () => {
    pageAnswers({ responseMethod: 'ai' });
    const at = Math.floor(Date.now() / 1000);
    await handleComment(event({ created_time: at }), '900');
    const asked = mockDb.customer.findFirst.mock.calls.map(([query]) => query.where.conversations).find(Boolean);
    expect(asked.some.messages.some).toEqual({ isFromCustomer: true, createdAt: { gt: new Date((at + 120) * 1000) } });
  });
});

describe('the minute job', () => {
  const later = (minutes) => new Date(Date.now() + minutes * 60000);
  
  test('answers a delayed comment after three minutes, once', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]', delayReply: true });
    mockDb.pageResponseSettings.findMany.mockResolvedValue([{ pageId: '900', companyId: 'c1' }]);
    await handleComment(event(), '900');
    expect(calls('/comments')).toHaveLength(0);
    expect(await answerWaitingComments({ now: later(1) })).toBe(0);
    expect(await answerWaitingComments({ now: later(4) })).toBe(1);
    expect(await answerWaitingComments({ now: later(5) })).toBe(0);
  });

  test('tries a passing failure again after ten minutes, three times at most', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    mockDb.pageResponseSettings.findMany.mockResolvedValue([{ pageId: '900', companyId: 'c1' }]);
    axios.mockRejectedValue(new Error('timeout'));
    await handleComment(event(), '900');
    await answerWaitingComments({ now: later(5) });
    expect(calls('/comments')).toHaveLength(1);
    for (const minutes of [11, 22, 33, 44]) await answerWaitingComments({ now: later(minutes) });
    expect(calls('/comments')).toHaveLength(3);
  });

  test('a reply that arrived although we never heard so is not sent twice', async () => {
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    mockDb.pageResponseSettings.findMany.mockResolvedValue([{ pageId: '900', companyId: 'c1' }]);
    axios.mockRejectedValueOnce(new Error('timeout'));
    await handleComment(event(), '900');
    axios.mockResolvedValueOnce({ data: { data: [{ from: { id: '55' }, message: 'يا جماعة؟' }, { from: { id: '900' }, message: 'اهلا' }] } });
    await answerWaitingComments({ now: later(11) });
    expect(calls('/1_2/comments')).toHaveLength(1);
    expect(row()).toMatchObject({ response: 'اهلا', replyError: null });
  });

  test('leaves comments that waited before the automatic reply was switched on', async () => {
    await handleComment(event(), '900');
    await leaveWaitingToStaff({ pageId: '900', companyId: 'c1' });
    pageAnswers({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
    mockDb.pageResponseSettings.findMany.mockResolvedValue([{ pageId: '900', companyId: 'c1' }]);
    await answerWaitingComments({ now: later(10) });
    expect(calls('/comments')).toHaveLength(0);
  });
});

test('"answer the waiting ones" skips the hidden and the answered', async () => {
  await handleComment(event(), '900');
  await handleComment(event({ comment_id: '1_6', message: 'دول نصابين' }), '900');
  axios.mockClear();
  mockDb.postResponseSettings.findUnique.mockResolvedValue({ responseMethod: 'fixed', commentMessages: '["اهلا"]' });
  const { queued, done } = await answerPost({ postId: '900_1', companyId: 'c1' });
  await done;
  expect(queued).toBe(1);
  expect(calls('/1_2/comments')).toHaveLength(1);
});

test('"answer the waiting ones" pressed twice answers once', async () => {
  await handleComment(event(), '900');
  pageAnswers({ responseMethod: 'ai' });
  let second;
  // the other press comes while the agent is still writing for the first
  mockAgent.mockImplementationOnce(async () => { second = await answerPost({ postId: '900_1', companyId: 'c1' }); await second.done; return { status: 'ok', reply: 'اهلا' }; });
  const first = await answerPost({ postId: '900_1', companyId: 'c1' });
  await first.done;
  expect(second.queued).toBe(1);
  // Not even asked twice: two answers ready at the same moment would both go out.
  expect(mockAgent).toHaveBeenCalledTimes(1);
  expect(calls('/1_2/comments')).toHaveLength(1);
  expect(calls('/900/messages')).toHaveLength(1);
});

test('"answer the waiting ones" works right after the page was switched on', async () => {
  await handleComment(event(), '900');
  await leaveWaitingToStaff({ pageId: '900', companyId: 'c1' });
  pageAnswers({ responseMethod: 'ai' });
  await (await answerPost({ postId: '900_1', companyId: 'c1' })).done;
  expect(row().repliedBy).toBe('ai');
});

test('"answer the waiting ones" follows the page when the post has no choice of its own', async () => {
  await handleComment(event(), '900');
  pageAnswers({ responseMethod: 'ai' });
  const { queued, done } = await answerPost({ postId: '900_1', companyId: 'c1' });
  await done;
  expect(queued).toBe(1);
  expect(row().repliedBy).toBe('ai');
});
