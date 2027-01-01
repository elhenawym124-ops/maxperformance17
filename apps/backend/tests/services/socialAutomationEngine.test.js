jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

jest.mock('../../utils/allFunctions', () => ({
  getPageToken: jest.fn(async () => ({ pageAccessToken: 'page-token', pageId: 'page-1' })),
}));

jest.mock('../../services/comments/reply', () => ({
  deliverReply: jest.fn(async () => ({ ok: true, replyId: 'reply-1', messageId: 'mid-1', error: null })),
}));

const automation = require('../../services/social/socialAutomationService');
const { deliverReply } = require('../../services/comments/reply');

const { describe, it, beforeEach } = global;

const baseComment = {
  id: 'c1',
  commentId: 'comment-1',
  postId: 'post-1',
  senderId: 'sender-1',
  senderName: 'منة',
  message: 'السعر كام؟',
  pageId: 'page-1',
  companyId: 'company-1',
  createdTime: new Date(),
  response: null,
  respondedAt: null,
};

const baseRule = {
  id: 'rule-1',
  companyId: 'company-1',
  name: 'سعر',
  platform: 'FACEBOOK',
  pageId: null,
  matchType: 'contains',
  keywords: 'سعر',
  excludeKeywords: '',
  replyTemplate: 'أهلاً {{name}}',
  dmTemplate: 'السعر في الرسالة',
  isActive: true,
};

function makeDb(overrides = {}) {
  return {
    socialAutomationOptOut: {
      findUnique: jest.fn(async () => null),
      upsert: jest.fn(async () => ({ id: 'opt-1' })),
    },
    socialAutomation: {
      findMany: jest.fn(async () => [baseRule]),
    },
    socialAutomationRun: {
      count: jest.fn(async () => 0),
      create: jest.fn(async (args) => ({ id: 'run-1', ...args.data })),
    },
    facebookComment: {
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    ...overrides,
  };
}

describe('socialAutomationService — engine', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.__mockDb = makeDb();
  });

  it('records STOP as an opt-out and never replies', async () => {
    const result = await automation.processComment({
      ...baseComment,
      message: 'STOP',
    });
    expect(result).toEqual({ status: 'OPT_OUT' });
    expect(global.__mockDb.socialAutomationOptOut.upsert).toHaveBeenCalled();
    expect(deliverReply).not.toHaveBeenCalled();
  });

  it('skips opted-out senders', async () => {
    global.__mockDb.socialAutomationOptOut.findUnique.mockResolvedValue({ id: 'opt-1' });
    const result = await automation.processComment(baseComment);
    expect(result).toEqual({ status: 'SKIPPED', reason: 'opted_out' });
    expect(deliverReply).not.toHaveBeenCalled();
  });

  it('matches a keyword, replies publicly, sends a DM and marks the comment answered', async () => {
    const result = await automation.processComment(baseComment);
    expect(result).toEqual({ status: 'SENT', automationId: 'rule-1' });
    expect(deliverReply).toHaveBeenCalledWith(baseComment, expect.objectContaining({ publicText: 'أهلاً منة', privateText: 'السعر في الرسالة' }));
    expect(global.__mockDb.socialAutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SENT', action: 'both' }),
      })
    );
  });

  it('a refused reply is recorded as failed, with the reason', async () => {
    deliverReply.mockResolvedValueOnce({ ok: false, error: 'السبب' });
    expect(await automation.processComment(baseComment)).toEqual({ status: 'FAILED', reason: 'send_failed' });
    expect(global.__mockDb.socialAutomationRun.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: 'FAILED', reason: 'السبب' }) });
  });

  it('creates a SKIPPED run when the person already got a reply today', async () => {
    global.__mockDb.socialAutomationRun.count.mockResolvedValueOnce(1);
    const result = await automation.processComment(baseComment);
    expect(result.status).toBe('SKIPPED');
    expect(global.__mockDb.socialAutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SKIPPED' }),
      })
    );
    expect(deliverReply).not.toHaveBeenCalled();
  });

  it('does nothing when the comment does not match any rule', async () => {
    global.__mockDb.socialAutomation.findMany.mockResolvedValue([
      { ...baseRule, keywords: 'شحن' },
    ]);
    const result = await automation.processComment(baseComment);
    expect(result).toBeNull();
    expect(global.__mockDb.socialAutomationRun.create).not.toHaveBeenCalled();
  });

  it('records a FAILED run when the page token is missing', async () => {
    const { getPageToken } = require('../../utils/allFunctions');
    getPageToken.mockResolvedValueOnce(null);
    const result = await automation.processComment(baseComment);
    expect(result).toEqual({ status: 'FAILED', reason: 'no_page_token' });
    expect(global.__mockDb.socialAutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      })
    );
  });
});
