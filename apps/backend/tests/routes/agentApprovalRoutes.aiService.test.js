const express = require('express');
const request = require('supertest');

let mockCurrentUser;
const mockResumeWorkflow = jest.fn();
const mockListApprovals = jest.fn();
const mockFindMany = jest.fn();

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockCurrentUser) return res.status(401).json({ error: 'Authentication required' });
    req.user = mockCurrentUser;
    return next();
  },
}));

jest.mock('../../services/aiSdkClient', () => ({
  resumeWorkflow: (...args) => mockResumeWorkflow(...args),
  listApprovals: (...args) => mockListApprovals(...args),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    aiToolApprovalRequest: { findMany: mockFindMany },
    activityLog: { create: jest.fn() },
  }),
}));

const agentApprovalRoutes = require('../../routes/agentApprovalRoutes');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/agent/approvals', agentApprovalRoutes);
  return app;
}

describe('agentApprovalRoutes AI service resume integration', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = {
      id: 'user-1',
      username: 'merchant-user',
      role: 'OWNER',
      companyId: 'company-1',
    };
    mockResumeWorkflow.mockResolvedValue({ status: 'ok' });
    app = createApp();
  });

  test.each([['task', 'task'], ['always', 'always'], ['forever', undefined]])('passes how long a tool is given: %s', async (sent, passed) => {
    await request(app).post('/api/v1/agent/approvals/draft-1/approve').send({ threadId: 'thread-1', duration: sent });
    expect(mockResumeWorkflow.mock.calls[0][0].duration).toBe(passed);
  });

  test('notifies maxp-ai-service resume after approval', async () => {
    const response = await request(app)
      .post('/api/v1/agent/approvals/draft-1/approve')
      .send({ threadId: 'thread-1', approvalCode: '1234', reason: 'approved by merchant' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(mockResumeWorkflow).toHaveBeenCalledWith({
      companyId: 'company-1',
      threadId: 'thread-1',
      draftId: 'draft-1',
      approved: true,
      reason: 'approved by merchant',
      decidedBy: 'merchant-user',
    });
  });

  test.each([
    ['competitor_generate_report', 'تقرير المنافسين'],
    ['competitor_save', 'حفظ بيانات منافس'],
    ['growth_automation_manage', 'أتمتة واتساب وقوالب ميتا'],
  ])('shows the outcome of %s under its Arabic name', async (tool, label) => {
    mockResumeWorkflow.mockResolvedValue({ status: 'ok', action_type: tool, result_summary: 'نون: المنتجات 4' });

    const response = await request(app).post('/api/v1/agent/approvals/draft-1/approve').send({});

    expect(response.body.note).toContain(`«${label}» بنجاح — نون: المنتجات 4`);
  });

  test('a new request reaches the open apps at once under its Arabic name', async () => {
    const created = jest.spyOn(require('../../services/agentRealtimeBus'), 'emitApprovalCreated').mockImplementation(() => {});
    mockCurrentUser = { id: 'ai-service', role: 'AI_SERVICE', service: true, companyId: 'company-1' };

    const response = await request(app).post('/api/v1/agent/approvals/internal/notify').send({ draftId: 'd', actionType: 'inventory_adjust' });

    expect(response.body).toEqual({ success: true });
    expect(created).toHaveBeenCalledWith('company-1', expect.objectContaining({ id: 'd', label: 'تعديل مخزون' }));
    created.mockRestore();
  });

  test('notifies maxp-ai-service resume after rejection', async () => {
    const response = await request(app)
      .post('/api/v1/agent/approvals/draft-1/reject')
      .send({ threadId: 'thread-1', reason: 'too risky' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(mockResumeWorkflow).toHaveBeenCalledWith({
      companyId: 'company-1',
      threadId: 'thread-1',
      draftId: 'draft-1',
      approved: false,
      reason: 'too risky',
      decidedBy: 'merchant-user',
    });
  });

  describe('pending list for a company outside the rollout allowlist', () => {
    const draft = { id: 'draft-1', action_type: 'competitor_save', agentId: 'agent-1' };
    const saved = { ...process.env };

    beforeEach(() => {
      process.env.AI_SERVICE_MODE = 'pilot';
      process.env.AI_SERVICE_ENABLED_COMPANIES = '*';
      mockListApprovals.mockResolvedValue({ approvals: [draft], count: 1 });
      mockFindMany.mockResolvedValue([{ id: 'row-1', companyId: 'company-1', toolName: 'rag', status: 'PENDING' }]);
    });

    afterEach(() => {
      process.env = { ...saved };
    });

    test('shows the agent drafts next to the older requests', async () => {
      const response = await request(app).get('/api/v1/agent/approvals?status=pending');

      expect(mockListApprovals).toHaveBeenCalledWith({ companyId: 'company-1', status: 'pending' });
      expect(response.body.approvals.map((row) => row.id)).toEqual(['draft-1', 'row-1']);
      expect(response.body.approvals[0]).toEqual(draft);
      expect(response.body.count).toBe(2);
    });

    test('the approved list includes what was approved and then executed', async () => {
      await request(app).get('/api/v1/agent/approvals?status=approved');

      const { status } = mockListApprovals.mock.calls.at(-1)[0];
      expect(status.split(',')).toEqual(expect.arrayContaining(['approved', 'completed', 'failed']));
      expect(mockFindMany.mock.calls.at(-1)[0].where.status.in).toEqual(
        expect.arrayContaining(['APPROVED', 'COMPLETED', 'approved']),
      );
      expect(status).not.toMatch(/pending|rejected|expired/);
    });

    test('still lists the older requests when the AI service is down', async () => {
      mockListApprovals.mockRejectedValue(new Error('down'));

      const response = await request(app).get('/api/v1/agent/approvals?status=pending');

      expect(response.status).toBe(200);
      expect(response.body.approvals.map((row) => row.id)).toEqual(['row-1']);
    });
  });
});
