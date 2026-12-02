jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => global.__mockDb,
}));

const service = require('../../services/social/socialPublishService');

const { describe, it, beforeEach } = global;

const basePost = {
  id: 'post-1',
  companyId: 'company-1',
  body: 'قديم',
  linkUrl: null,
  mediaUrls: [],
  status: 'DRAFT',
  scheduledAt: null,
  publishedAt: null,
  createdBy: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeDb(overrides = {}) {
  return {
    socialPost: {
      findFirst: jest.fn(async () => basePost),
      update: jest.fn(async ({ data }) => ({ ...basePost, ...data })),
    },
    ...overrides,
  };
}

describe('socialPublishService.updatePost', () => {
  beforeEach(() => {
    global.__mockDb = makeDb();
  });

  it('rejects unknown posts', async () => {
    global.__mockDb.socialPost.findFirst.mockResolvedValue(null);
    await expect(
      service.updatePost({ companyId: 'company-1', id: 'missing', body: 'x' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses to edit a post that already started publishing', async () => {
    global.__mockDb.socialPost.findFirst.mockResolvedValue({
      ...basePost,
      status: 'PUBLISHING',
    });
    await expect(
      service.updatePost({ companyId: 'company-1', id: 'post-1', body: 'x' })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('rejects a schedule in the past', async () => {
    await expect(
      service.updatePost({
        companyId: 'company-1',
        id: 'post-1',
        body: 'x',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('moves a missed schedule back to drafts when only the body changes', async () => {
    global.__mockDb.socialPost.findFirst.mockResolvedValue({
      ...basePost,
      status: 'FAILED',
      scheduledAt: new Date(Date.now() - 60_000),
    });
    const updated = await service.updatePost({
      companyId: 'company-1',
      id: 'post-1',
      body: 'نص جديد',
    });
    expect(updated.status).toBe('DRAFT');
    expect(updated.scheduledAt).toBeNull();
  });

  it('schedules when a future date is provided', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const updated = await service.updatePost({
      companyId: 'company-1',
      id: 'post-1',
      body: 'نص جديد',
      scheduledAt: future,
    });
    expect(updated.status).toBe('SCHEDULED');
    expect(updated.scheduledAt).toBeInstanceOf(Date);
  });
});
