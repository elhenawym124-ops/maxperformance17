/**
 * Agent profile truth: the profile endpoint must report the SPAWNED INSTANCE's
 * tools/skills — never the template contract — and pass on the ai-service's
 * template diff + a company-scoped reconcile proxy.
 */
const express = require('express');
const request = require('supertest');
const fs = require('fs');
const path = require('path');

let mockCurrentUser;

const mockPrisma = {
  $queryRawUnsafe: jest.fn(async () => []),
  companySkill: { findMany: jest.fn(async () => []) },
};

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockCurrentUser) {
      return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
    }
    req.user = mockCurrentUser;
    return next();
  },
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

const TEMPLATE_DIR = path.join(__dirname, '../../agents/whatsapp-support-agent');
const templateJson = JSON.parse(
  fs.readFileSync(path.join(TEMPLATE_DIR, 'agent.json'), 'utf8'),
);
// Instance holds a stale subset of the template tools (realistic drift).
const STALE_TOOLS = (templateJson.allowedTools || []).slice(0, 3);

const mockAgent = {
  id: 'agent_yasmine_maxp',
  name: 'ياسمين — مسؤولة الدعم الفني',
  role: 'SUPPORT',
  description: '',
  model: 'deepseek-flash',
  status: 'ACTIVE',
  template_slug: 'whatsapp-support-agent',
  version: '1.0.7',
  company_id: 'cm_test',
  allowed_tools: STALE_TOOLS,
  allowed_skills: [],
  guardrails: { requireExplicitConfirmation: true },
  channels: ['whatsapp', 'facebook'],
  config: {},
};

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAgent: jest.fn(async () => mockAgent),
  getAgentFiles: jest.fn(async () => ({ files: {} })),
  getAgentTemplateUpdate: jest.fn(async () => ({
    available: true, templateVersion: '2.1.0', instanceVersion: '1.0.7', addedTools: ['tool_d'], removedTools: [],
    addedSkills: [], outdatedTexts: ['soulInstructions'],
  })),
  reconcileCompanyAgent: jest.fn(async () => ({
    id: mockAgent.id,
    version: '1.8.0',
    allowed_tools: ['tool_a', 'tool_b', 'tool_c', 'tool_d'],
    allowed_skills: ['skill_1'],
  })),
}));

const aiServiceAdminClient = require('../../services/aiServiceAdminClient');

const createApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/ai-sandbox', require('../../routes/aiSandboxRoutes'));
  return app;
};

beforeEach(() => {
  mockCurrentUser = { id: 'u1', role: 'COMPANY_ADMIN', companyId: 'cm_test' };
  jest.clearAllMocks();
});

describe('GET /ai-sandbox/agents/:id/profile — instance truth', () => {
  test('reports instance tools/skills, not the template contract', async () => {
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.status).toBe(200);
    expect(res.body.allowedTools).toEqual(STALE_TOOLS);
    expect(res.body.skillIds).toEqual([]);
    expect(res.body.template.allowedTools).toEqual(templateJson.allowedTools);
    expect(res.body.template.allowedSkills).toEqual(templateJson.allowedSkills || []);
  });

  test('shows the same difference the update works from', async () => {
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(aiServiceAdminClient.getAgentTemplateUpdate).toHaveBeenCalledWith('agent_yasmine_maxp', 'cm_test');
    expect(res.body.update.available).toBe(true);
    expect(res.body.update.addedTools).toEqual(['tool_d']);
    expect(res.body.update.outdatedTexts).toEqual(['soulInstructions']);
  });

  test('shows no update while the ai-service cannot answer', async () => {
    aiServiceAdminClient.getAgentTemplateUpdate.mockRejectedValueOnce(new Error('404'));
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.status).toBe(200);
    expect(res.body.update).toEqual({ available: false });
  });

  test('carries the merchant-facing category', async () => {
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.body.agent.category).toBe('support');
  });

  test('keeps the slug of a template that no longer has a folder', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValueOnce({ ...mockAgent, template_slug: 'ghost-template' });
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.body.template.slug).toBe('ghost-template');
  });

  test('guardrails and personaIsCustom reflect the instance state', async () => {
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.body.guardrails.requireExplicitConfirmation).toBe(true);
    expect(res.body.personaIsCustom).toBe(false);
  });

  test('refuses to expose an agent owned by another company', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValueOnce({ ...mockAgent, company_id: 'cm_other' });
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('AGENT_NOT_FOUND');
  });

  test("a super admin following an agent link is scoped to the agent's own company", async () => {
    mockCurrentUser = { id: 'u_sa', role: 'SUPER_ADMIN', companyId: 'cm_maxp' };
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([{ company_id: 'cm_other' }]);
    aiServiceAdminClient.getAgent.mockResolvedValueOnce({ ...mockAgent, company_id: 'cm_other' });
    const res = await request(createApp()).get('/ai-sandbox/agents/agent_yasmine_maxp/profile');
    expect(res.status).toBe(200);
    expect(aiServiceAdminClient.getAgent).toHaveBeenCalledWith('cm_other', 'agent_yasmine_maxp');
  });
});

describe('POST /ai-sandbox/agents/:id/reconcile', () => {
  test('proxies to ai-service and returns the reconciled summary', async () => {
    const res = await request(createApp()).post('/ai-sandbox/agents/agent_yasmine_maxp/reconcile');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.agent.version).toBe('1.8.0');
    expect(aiServiceAdminClient.reconcileCompanyAgent).toHaveBeenCalledWith(
      'agent_yasmine_maxp',
      'cm_test',
      { keepPersona: true },
    );
  });

  test('refuses to reconcile an agent owned by another company', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValueOnce({ ...mockAgent, company_id: 'cm_other' });
    const res = await request(createApp()).post('/ai-sandbox/agents/agent_yasmine_maxp/reconcile');
    expect(res.status).toBe(404);
    expect(aiServiceAdminClient.reconcileCompanyAgent).not.toHaveBeenCalled();
  });

  test('refuses agents without a template', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValueOnce({ ...mockAgent, template_slug: null });
    const res = await request(createApp()).post('/ai-sandbox/agents/agent_yasmine_maxp/reconcile');
    expect(res.status).toBe(400);
  });
});

describe('category registry coverage', () => {
  const { ROLE_CATEGORY, CATEGORY_IDS, getCategoryForRole } = require('../../services/agentCategoryService');

  test('every role in roles.manifest.yaml maps to a valid category', () => {
    const manifestPath = path.join(
      __dirname,
      '../../../ai-service/src/agents/roles.manifest.yaml',
    );
    const content = fs.readFileSync(manifestPath, 'utf8');
    const roleKeys = [...content.matchAll(/^  ([A-Z][A-Z_]+):\s*$/gm)].map((m) => m[1]);
    expect(roleKeys.length).toBeGreaterThan(20);
    for (const role of roleKeys) {
      expect(ROLE_CATEGORY[role]).toBeDefined();
      expect(CATEGORY_IDS).toContain(ROLE_CATEGORY[role]);
    }
    expect(CATEGORY_IDS).toContain('support');
    expect(getCategoryForRole('TOTALLY_UNKNOWN_ROLE')).toBe('executive');
  });
});
