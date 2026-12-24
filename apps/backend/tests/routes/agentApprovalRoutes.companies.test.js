/**
 * The all-company approvals screens send each request with the company it belongs to, whichever
 * one is open. This runs the real access check, so it also guards that header's meaning.
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockRoles = { swan: { role: 'OWNER', isActive: true }, flora: { role: 'AGENT', isActive: true }, left: { role: 'OWNER', isActive: false } };
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ id: 'u1', role: 'OWNER', companyId: 'swan', isActive: true })) },
  userCompany: {
    findUnique: jest.fn(async ({ where }) => mockRoles[where.userId_companyId.companyId] || null),
    count: jest.fn(async () => 2),
  },
  activityLog: { create: jest.fn() },
};
const mockResume = jest.fn(async () => ({ status: 'ok' }));
const mockWaiting = [
  { draft_id: 'd1', action_type: 'inventory_adjust' },
  { draft_id: 'd2', action_type: 'order.refund' },
  { draft_id: 'd3' },
];
const mockList = jest.fn(async () => ({ approvals: mockWaiting, count: mockWaiting.length }));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/permissionService', () => ({ getUserPermissions: async () => [] }));
jest.mock('../../services/aiSdkClient', () => ({ resumeWorkflow: (...args) => mockResume(...args), listApprovals: (...args) => mockList(...args) }));

describe('approvals of a company other than the open one', () => {
  let app;
  let token;
  const send = (method, path, companyId) =>
    request(app)[method](`/api/v1/agent-approvals${path}`).set('Authorization', `Bearer ${token}`).set('X-Company-Id', companyId);

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    token = jwt.sign({ userId: 'u1', companyId: 'swan', role: 'OWNER' }, 'test-jwt-secret');
    app = express();
    app.use(express.json());
    app.use('/api/v1/agent-approvals', require('../../routes/agentApprovalRoutes'));
  });
  beforeEach(() => jest.clearAllMocks());

  test('lists the company asked for', async () => {
    expect((await send('get', '?status=pending', 'flora')).status).toBe(200);
    expect(mockList).toHaveBeenCalledWith({ companyId: 'flora', status: 'pending' });
  });

  test('decides in that company, with the role held there', async () => {
    await send('post', '/d1/approve', 'flora').send({}).expect(200);
    expect(mockResume).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'flora', draftId: 'd1', approved: true }));

    mockResume.mockClear();
    // An owner in swan, but only an agent in flora.
    await send('post', '/d2/approve', 'flora').send({}).expect(403);
    expect(mockResume).not.toHaveBeenCalled();
    await send('post', '/d2/approve', 'swan').send({}).expect(200);
  });

  test('goes by the stored request, not by what the caller says it is', async () => {
    const refused = await send('post', '/d2/approve', 'flora').send({ tool: 'inventory_adjust' }).expect(403);
    expect(refused.body.error).toBe('APPROVAL_FORBIDDEN');
    // Nothing says what this one would run.
    await send('post', '/d3/approve', 'flora').send({ tool: 'inventory_adjust' }).expect(403);
    const gone = await send('post', '/d9/approve', 'flora').send({ tool: 'inventory_adjust' }).expect(409);
    expect(gone.body.error).toBe('APPROVAL_NOT_PENDING');
    expect(mockResume).not.toHaveBeenCalled();
  });

  test('asks nothing more of an owner', async () => {
    await send('post', '/d2/approve', 'swan').send({}).expect(200);
    expect(mockList).not.toHaveBeenCalled();
  });

  test.each(['left', 'stranger'])('refuses a company the user is not active in (%s)', async (companyId) => {
    expect((await send('get', '', companyId)).body.code).toBe('ACCESS_REVOKED');
    await send('post', '/d1/reject', companyId).send({}).expect(403);
    expect(mockList).not.toHaveBeenCalled();
    expect(mockResume).not.toHaveBeenCalled();
  });
});
