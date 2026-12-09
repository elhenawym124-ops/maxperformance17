/**
 * /api/v1/agent-automation/followups — agent-profile follow-up list + cancel.
 * Auth/RBAC are stubbed; tenant scoping, filters and status mapping are the subject.
 */

const request = require('supertest');
const express = require('express');

let currentUser = { id: 'u1', role: 'COMPANY_ADMIN', companyId: 'comp-1', effectiveCompanyId: 'comp-1' };

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = currentUser;
    next();
  },
  requireSuperAdmin: (_req, _res, next) => next(),
}));

jest.mock('../../middleware/rbacMiddleware', () => ({
  requireDbPermission: () => (_req, _res, next) => next(),
}));

const mockService = {
  listFollowUps: jest.fn(),
  cancelById: jest.fn(),
  getPolicy: jest.fn(),
  upsertPolicy: jest.fn(),
  approveById: jest.fn(),
  rejectById: jest.fn(),
  POLICY_DEFAULTS: { enabled: true, dailyCap: 3, maxDelayMinutes: 1440, businessHourStart: null, businessHourEnd: null, timezone: null, approvalMode: 'auto' },
  POLICY_LIMITS: { dailyCapMin: 1, dailyCapMax: 10, maxDelayMax: 1440, minDelay: 5 },
};

jest.mock('../../services/whatsapp/aiFollowUpService', () => mockService);
jest.mock('../../services/shippingFollowUpService', () => ({}));
jest.mock('../../services/stockAndTargetAlertService', () => ({}));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}) }));

const router = require('../../routes/agentAutomationRoutes');

const app = express();
app.use(express.json());
app.use('/api/v1/agent-automation', router);

beforeEach(() => {
  jest.clearAllMocks();
  currentUser = { id: 'u1', role: 'COMPANY_ADMIN', companyId: 'comp-1', effectiveCompanyId: 'comp-1' };
  mockService.listFollowUps.mockResolvedValue({
    items: [{ id: 'fu-1', status: 'PENDING' }],
    counts: { pending: 1, sent: 0, cancelled: 0, failed: 0, total: 1 },
    total: 1,
  });
  mockService.cancelById.mockResolvedValue({ success: true, id: 'fu-1', status: 'CANCELLED' });
});

describe('GET /api/v1/agent-automation/followups', () => {
  test('merchant is scoped to their own company and filters pass through', async () => {
    const res = await request(app)
      .get('/api/v1/agent-automation/followups')
      .query({ agentId: 'agent-1', agentSlug: 'whatsapp-support-agent', status: 'pending' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.counts.pending).toBe(1);
    expect(mockService.listFollowUps).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'comp-1',
        agentId: 'agent-1',
        agentSlug: 'whatsapp-support-agent',
        status: 'PENDING',
      })
    );
  });

  test('merchant cannot read another tenant via query.companyId', async () => {
    await request(app).get('/api/v1/agent-automation/followups').query({ companyId: 'comp-other' });
    expect(mockService.listFollowUps).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'comp-1' }));
  });

  test('super admin may target a tenant explicitly', async () => {
    currentUser = { id: 'sa', role: 'SUPER_ADMIN', companyId: null, effectiveCompanyId: null };
    await request(app).get('/api/v1/agent-automation/followups').query({ companyId: 'comp-9' });
    expect(mockService.listFollowUps).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'comp-9' }));
  });

  test('no company context -> 403', async () => {
    currentUser = { id: 'u2', role: 'COMPANY_ADMIN', companyId: null, effectiveCompanyId: null };
    const res = await request(app).get('/api/v1/agent-automation/followups');
    expect(res.status).toBe(403);
    expect(mockService.listFollowUps).not.toHaveBeenCalled();
  });

  test('invalid status -> 400', async () => {
    const res = await request(app).get('/api/v1/agent-automation/followups').query({ status: 'BOGUS' });
    expect(res.status).toBe(400);
    expect(mockService.listFollowUps).not.toHaveBeenCalled();
  });

  test('service failure -> 500 with Arabic error, no stack leak', async () => {
    mockService.listFollowUps.mockRejectedValueOnce(new Error('db down'));
    const res = await request(app).get('/api/v1/agent-automation/followups');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('تعذر تحميل المتابعات');
  });
});

describe('POST /api/v1/agent-automation/followups/:id/cancel', () => {
  test('cancels within the tenant company', async () => {
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/cancel');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { id: 'fu-1', status: 'CANCELLED' } });
    expect(mockService.cancelById).toHaveBeenCalledWith({ companyId: 'comp-1', id: 'fu-1' });
  });

  test('non-pending row -> 409 NOT_PENDING', async () => {
    mockService.cancelById.mockResolvedValueOnce({ success: false, errorCode: 'NOT_PENDING', error: 'follow-up is SENT' });
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/cancel');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_PENDING');
  });

  test('unknown id -> 404', async () => {
    mockService.cancelById.mockResolvedValueOnce({ success: false, errorCode: 'NOT_FOUND', error: 'follow-up not found' });
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-x/cancel');
    expect(res.status).toBe(404);
  });

  test('no company context -> 403 and no service call', async () => {
    currentUser = { id: 'u2', role: 'COMPANY_ADMIN', companyId: null, effectiveCompanyId: null };
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/cancel');
    expect(res.status).toBe(403);
    expect(mockService.cancelById).not.toHaveBeenCalled();
  });
});

describe('per-agent policy routes', () => {
  test('GET policy resolves for the agent and returns defaults + limits', async () => {
    mockService.getPolicy.mockResolvedValue({ enabled: true, dailyCap: 3, maxDelayMinutes: 1440, businessHourStart: null, businessHourEnd: null, timezone: null, approvalMode: 'auto', isDefault: true });
    const res = await request(app)
      .get('/api/v1/agent-automation/followups/policy')
      .query({ agentId: 'agent-1', agentSlug: 'wa-agent' });
    expect(res.status).toBe(200);
    expect(res.body.data.policy.isDefault).toBe(true);
    expect(res.body.data.defaults.dailyCap).toBe(3);
    expect(res.body.data.limits.maxDelayMax).toBe(1440);
    expect(mockService.getPolicy).toHaveBeenCalledWith({ companyId: 'comp-1', agentId: 'agent-1', agentSlug: 'wa-agent' });
  });

  test('PUT policy saves the validated patch for this company', async () => {
    mockService.upsertPolicy.mockResolvedValue({ success: true, policy: { dailyCap: 5, approvalMode: 'approve', isDefault: false } });
    const res = await request(app)
      .put('/api/v1/agent-automation/followups/policy')
      .send({ agentId: 'agent-1', enabled: true, dailyCap: 5, maxDelayMinutes: 300, approvalMode: 'approve' });
    expect(res.status).toBe(200);
    expect(res.body.data.policy.approvalMode).toBe('approve');
    const args = mockService.upsertPolicy.mock.calls[0][0];
    expect(args.companyId).toBe('comp-1');
    expect(args.patch).toMatchObject({ enabled: true, dailyCap: 5, maxDelayMinutes: 300, approvalMode: 'approve' });
  });

  test('PUT invalid policy -> 400 INVALID_POLICY', async () => {
    mockService.upsertPolicy.mockResolvedValue({ success: false, errorCode: 'INVALID_POLICY', error: 'dailyCap must be an integer 1..10' });
    const res = await request(app)
      .put('/api/v1/agent-automation/followups/policy')
      .send({ agentId: 'agent-1', dailyCap: 99 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_POLICY');
  });

  test('policy route is reachable before the :slug catch-all', async () => {
    mockService.getPolicy.mockResolvedValue({ isDefault: true, approvalMode: 'auto', dailyCap: 3, maxDelayMinutes: 1440, enabled: true });
    const res = await request(app).get('/api/v1/agent-automation/followups/policy');
    expect(res.status).toBe(200);
  });
});

describe('approve / reject routes', () => {
  test('POST approve -> 200 PENDING with scheduledAt', async () => {
    mockService.approveById.mockResolvedValue({ success: true, id: 'fu-1', status: 'PENDING', scheduledAt: new Date('2026-12-09T10:00:00Z') });
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/approve');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 'fu-1', status: 'PENDING' });
    expect(mockService.approveById).toHaveBeenCalledWith({ companyId: 'comp-1', id: 'fu-1' });
  });

  test('approve non-pending -> 409', async () => {
    mockService.approveById.mockResolvedValue({ success: false, errorCode: 'NOT_PENDING_APPROVAL', error: 'follow-up is SENT' });
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/approve');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_PENDING_APPROVAL');
  });

  test('reject -> 200 CANCELLED', async () => {
    mockService.rejectById.mockResolvedValue({ success: true, id: 'fu-1', status: 'CANCELLED' });
    const res = await request(app).post('/api/v1/agent-automation/followups/fu-1/reject');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('CANCELLED');
  });

  test('reject unknown -> 404', async () => {
    mockService.rejectById.mockResolvedValue({ success: false, errorCode: 'NOT_FOUND', error: 'not found' });
    const res = await request(app).post('/api/v1/agent-automation/followups/nope/reject');
    expect(res.status).toBe(404);
  });
});
