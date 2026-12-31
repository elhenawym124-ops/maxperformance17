const facebookAdsAiDraftService = require('../../services/facebookAdsAiDraftService');

describe('facebookAdsAiDraftService.deleteOrArchiveDraft & listDrafts', () => {
  let mockPrisma;

  beforeEach(() => {
    mockPrisma = {
      facebookAdsAiDraft: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      facebookAdsAiDraftRun: {
        delete: jest.fn().mockResolvedValue({}),
      },
      facebookAdsPublishRequest: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    facebookAdsAiDraftService._prisma = mockPrisma;
  });

  afterEach(() => {
    facebookAdsAiDraftService._prisma = null;
  });

  test('deletes an unpublished DRAFT and removes its empty parent run', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_1',
      runId: 'run_1',
      companyId: 'c1',
      status: 'DRAFT',
      facebookCampaignId: null,
      facebookAdId: null,
    });
    mockPrisma.facebookAdsAiDraft.delete.mockResolvedValue({ id: 'draft_1' });
    mockPrisma.facebookAdsAiDraft.count.mockResolvedValue(0);

    const res = await facebookAdsAiDraftService.deleteOrArchiveDraft('c1', 'draft_1', { mode: 'delete' });

    expect(res).toEqual({ action: 'deleted', draftId: 'draft_1', runId: 'run_1' });
    expect(mockPrisma.facebookAdsAiDraft.delete).toHaveBeenCalledWith({ where: { id: 'draft_1' } });
    expect(mockPrisma.facebookAdsAiDraftRun.delete).toHaveBeenCalledWith({ where: { id: 'run_1' } });
  });

  test('archives a draft when mode is archive', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_2',
      runId: 'run_2',
      companyId: 'c1',
      status: 'DRAFT',
    });
    mockPrisma.facebookAdsAiDraft.update.mockResolvedValue({ id: 'draft_2', status: 'ARCHIVED' });

    const res = await facebookAdsAiDraftService.deleteOrArchiveDraft('c1', 'draft_2', { mode: 'archive' });

    expect(res.action).toBe('archived');
    expect(res.status).toBe('ARCHIVED');
    expect(mockPrisma.facebookAdsAiDraft.update).toHaveBeenCalledWith({
      where: { id: 'draft_2' },
      data: { status: 'ARCHIVED' },
    });
  });

  test('refuses deleting a PUBLISHED draft', async () => {
    mockPrisma.facebookAdsAiDraft.findFirst.mockResolvedValue({
      id: 'draft_pub',
      runId: 'run_pub',
      companyId: 'c1',
      status: 'PUBLISHED',
      facebookCampaignId: '1202001',
    });

    await expect(
      facebookAdsAiDraftService.deleteOrArchiveDraft('c1', 'draft_pub', { mode: 'delete' })
    ).rejects.toThrow('لا يمكن حذف مسودة تم نشرها');
    expect(mockPrisma.facebookAdsAiDraft.delete).not.toHaveBeenCalled();
  });

  test('listDrafts excludes ARCHIVED by default', async () => {
    mockPrisma.facebookAdsAiDraft.findMany.mockResolvedValue([]);
    await facebookAdsAiDraftService.listDrafts('c1');
    expect(mockPrisma.facebookAdsAiDraft.findMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', status: { not: 'ARCHIVED' } },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
  });
});
