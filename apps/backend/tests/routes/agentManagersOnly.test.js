/** An employee of the company may talk to its agents, but only an owner or manager may change them. */
const express = require('express');
const request = require('supertest');

let mockUser;
const mockAi = new Proxy({}, { get: (calls, name) => (calls[name] ||= jest.fn(async () => ({ id: 'a1' }))) });
jest.mock('../../utils/verifyToken', () => {
  const authenticateToken = (req, _res, next) => { req.user = mockUser; next(); };
  return { authenticateToken, requireCompanyAccess: (_q, _s, next) => next(), requireRole: () => (_q, _s, next) => next(), requireSuperAdmin: (_q, _s, next) => next() };
});
jest.mock('../../services/aiServiceAdminClient', () => mockAi);
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({ aiSetting: { upsert: jest.fn() } }), executeWithRetry: (run) => run() }));

const mounts = {
  '/agent': require('../../routes/agentControlRoutes'),
  '/agent-manager': require('../../routes/agentManagerRoutes'),
  '/ai-sandbox': require('../../routes/aiSandboxRoutes'),
  '/proxy': require('../../routes/aiServiceAgentProxy'),
  '/agent-config': require('../../routes/agentConfigRoutes'),
  '/tenant-skills': require('../../routes/tenantSkillsRoutes'),
};
const app = express().use(express.json());
Object.entries(mounts).forEach(([path, router]) => app.use(path, router));

const CHANGES = [
  ['delete', '/agent/agents/a1'], ['post', '/agent/skills'], ['delete', '/agent/skills/s1'], ['post', '/agent/agents'],
  ['patch', '/agent/agents/a1/status'], ['post', '/agent/agents/a1/guardrails'], ['put', '/agent/agents/a1/guardrails/r1'],
  ['delete', '/agent/agents/a1/guardrails/r1'], ['put', '/agent/agents/a1/persona'], ['put', '/agent/agents/a1/files'],
  ['post', '/agent/scheduler/jobs'], ['delete', '/agent/scheduler/jobs/j1'], ['post', '/agent/scheduler/jobs/j1/run'],
  ['patch', '/agent/schedules/agent/s1'], ['post', '/agent/schedules/agent/s1/run'], ['put', '/agent/settings'],
  ['post', '/agent/conflicts/c1/resolve'], ['patch', '/agent/learned-rules/r1'],
  ['put', '/agent-manager/runtime-settings'], ['post', '/agent-manager/hire'], ['post', '/agent-manager/tools/execute'],
  ['put', '/agent-manager/agents/a1'], ['put', '/agent-manager/auto-reply'], ['put', '/agent-manager/reply-policy'],
  ['put', '/agent-manager/channel-reply'], ['put', '/agent-manager/pause'], ['delete', '/agent-manager/agents/a1'],
  ['put', '/agent-manager/whatsapp-sessions/w1'],
  ['post', '/ai-sandbox/agents/a1/reconcile'], ['put', '/ai-sandbox/agents/a1/files'],
  ['post', '/proxy/agents/re-evaluate/learn'], ['post', '/proxy/agents/spawn'],
  ['put', '/agent-config'],
  ['patch', '/tenant-skills/learned/r1/toggle'], ['post', '/tenant-skills/distill-ads'], ['post', '/tenant-skills/record-rule'],
  ['post', '/tenant-skills/learned/r1/approve'], ['post', '/tenant-skills/learned/r1/reject'],
];

beforeEach(() => jest.clearAllMocks());

test.each(CHANGES)('refuses an employee: %s %s', async (method, path) => {
  mockUser = { id: 'u1', companyId: 'c1', role: 'AGENT', userPermissions: ['ai.operator.view'] };
  const res = await request(app)[method](path).send({});
  expect([res.status, res.body.code]).toEqual([403, 'MANAGERS_ONLY']);
});

test.each([
  ['the owner', { role: 'OWNER' }],
  ['a company admin', { role: 'COMPANY_ADMIN' }],
  ['a manager', { role: 'manager' }],
  ['a custom role the owner gave agent management to', { role: 'branch_lead', userPermissions: ['ai.agents'] }],
  ['the AI service', { role: 'AI_SERVICE', service: true }],
])('lets %s pause the agents', async (_who, user) => {
  mockUser = { id: 'u1', companyId: 'c1', ...user };
  expect((await request(app).put('/agent-manager/pause').send({ paused: true })).status).toBe(200);
  expect(mockAi.updateAgentPause).toHaveBeenCalledWith('c1', true, null);
});

test('an employee still reads the pause state', async () => {
  mockUser = { id: 'u1', companyId: 'c1', role: 'AGENT' };
  expect((await request(app).get('/agent-manager/pause')).status).toBe(200);
});

test('a manager stops a rule in their own company, and only with a clear on or off', async () => {
  mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };
  expect((await request(app).patch('/agent/learned-rules/r1').send({ enabled: false, company_id: 'c2' })).body).toEqual({ success: true });
  expect(mockAi.setLearnedRuleEnabled).toHaveBeenCalledWith('c1', 'r1', false);
  expect((await request(app).patch('/agent/learned-rules/r1').send({})).status).toBe(400);
});
