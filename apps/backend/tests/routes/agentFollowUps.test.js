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
