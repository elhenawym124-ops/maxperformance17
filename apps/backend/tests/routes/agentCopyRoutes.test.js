/** Runs the real access checks: the copy leaves one company and is paid for by another. */
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

let mockRoles;
let mockWallet;
let mockUserRole;
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ id: 'u1', role: mockUserRole, companyId: 'swan', isActive: true })) },
  userCompany: {
    findUnique: jest.fn(async ({ where }) => (mockRoles[where.userId_companyId.companyId] ? { role: mockRoles[where.userId_companyId.companyId], isActive: true } : null)),
    count: jest.fn(async () => 2),
  },
  company: { findUnique: jest.fn(async () => ({ name: 'سوان', slug: 'swan', customDomain: null, website: null })) },
  companySkill: { findMany: jest.fn(async () => []) },
  $queryRaw: jest.fn(async () => [{ id: 'sales_playbook_swan' }]),
  activityLog: { create: jest.fn() },
};
const mockAi = { getAgentTemplate: jest.fn(), getAgentFiles: jest.fn(), listAgents: jest.fn(), listAgentGuardrails: jest.fn(), spawnAgent: jest.fn(), updateAgentStatus: jest.fn() };
const mockCatalog = { resolveCompanyCatalogEntry: jest.fn(), executeGovernedAgentHire: jest.fn() };

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  executeWithRetry: (operation) => operation(),
}));
jest.mock('../../services/permissionService', () => ({ getUserPermissions: async () => [] }));
jest.mock('../../services/aiServiceAdminClient', () => mockAi);
jest.mock('../../services/agentMarketplaceCatalogService', () => mockCatalog);

const tenantContext = require('../../services/tenantContext');

const SECRET = 'تعليمات البيع\nالقميص بـ ٣٥٠ جنيه\nاسأل عن المقاس الأول\nموقعنا https://swan.example';
const agent = {
  id: 'a1', name: 'ندى', role: 'SALES', templateSlug: 'sales-agent', description: 'بتبيع لعملاء سوان', icon: 'x', model: 'gpt-x',
  allowedTools: ['product_search'], removedTools: ['order_cancel'], allowedSkills: ['sales-basics', 'sales_playbook_swan'],
  persona: { soulInstructions: SECRET, learnedAbout: 'عميلة رقم 1' },
  policies: { guardrails: { requireDraftOrders: true }, budget: { dailyUsd: 5 } },
  config: { provider: 'OPENAI', keyId: 'key_of_swan', approval_mode: 'open' },
  channels: ['whatsapp'],
};

describe('copying an agent to another company', () => {
  let app;
  let token;
  const send = (method, target = 'flora', body) => {
    const call = request(app)[method](`/api/v1/agent/agents/a1/copy/${target}`).set('Authorization', `Bearer ${token}`);
    return body ? call.send(body) : call;
  };

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    token = jwt.sign({ userId: 'u1', companyId: 'swan', role: 'OWNER' }, 'test-jwt-secret');
    app = express();
    app.use(express.json());
    app.use('/api/v1/agent', require('../../routes/agentCopyRoutes'));
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserRole = 'OWNER';
    mockRoles = { swan: 'OWNER', flora: 'OWNER', tala: 'AGENT' };
    mockWallet = [];
    mockAi.getAgentFiles.mockResolvedValue({ agent, files: { 'SOUL.md': SECRET, 'AGENTS.md': 'خطوات', 'TOOLS.md': '', 'PERSONA.md': 'ودودة' } });
    mockAi.listAgents.mockResolvedValue([{ id: 'f1', name: 'ليلى', role: 'SUPPORT', status: 'ACTIVE' }, { id: 'f2', name: 'ندى', role: 'SALES', status: 'ARCHIVED' }]);
    mockAi.listAgentGuardrails.mockResolvedValue([{ id: 'r1' }]);
    mockAi.getAgentTemplate.mockResolvedValue({ slug: 'sales-agent', instructions_soul: 'مثال: السعر 100 جنيه' });
    mockAi.spawnAgent.mockResolvedValue({ id: 'new', status: 'INACTIVE' });
    mockCatalog.resolveCompanyCatalogEntry.mockResolvedValue({ slug: 'sales-agent', tier: 'free', visible: true, allowedCompanyIds: [] });
    mockCatalog.executeGovernedAgentHire.mockImplementation(async ({ companyId, spawnFn }) => {
      mockWallet.push([companyId, tenantContext.getCompanyId()]);
      return spawnFn();
    });
  });

  test('takes how it works, starts it stopped, and leaves the rest behind', async () => {
    const response = await send('post', 'flora', { name: 'ندى فلورا', monthlyPrice: 0 }).expect(201);
    expect(response.body.data).toEqual({ id: 'new', name: 'ندى فلورا' });
    // The whole of what is sent: anything more would be something the other company should not get.
    expect(mockAi.spawnAgent).toHaveBeenCalledWith({
      companyId: 'flora',
      name: 'ندى فلورا',
      paused: true,
      allowedChannels: ['none'],
      role: 'SALES',
      templateSlug: 'sales-agent',
      description: 'بتبيع لعملاء سوان',
      icon: 'x',
      persona: { soulInstructions: SECRET, agentInstructions: 'خطوات', toolsInstructions: '', personaInstructions: 'ودودة' },
      soul: SECRET,
      allowedTools: ['product_search'],
      removedTools: ['order_cancel'],
      allowedSkills: ['sales-basics'],
      guardrails: { requireDraftOrders: true },
    });
    expect(mockAi.getAgentFiles).toHaveBeenCalledWith('a1', 'swan');
    expect(mockAi.updateAgentStatus).not.toHaveBeenCalled();
  });

  test('is stopped even by an AI service that starts every agent it makes', async () => {
    mockAi.spawnAgent.mockResolvedValue({ id: 'new', status: 'ACTIVE' });
    await send('post', 'flora', { monthlyPrice: 0 }).expect(201);
    expect(mockAi.updateAgentStatus).toHaveBeenCalledWith('new', 'INACTIVE', 'flora');
  });

  test('takes the lines the way the user reworded them, and only those lines', async () => {
    const edits = [
      { line: 'القميص بـ ٣٥٠ جنيه', text: 'السعر من الكتالوج' },
      { line: 'موقعنا https://swan.example', text: ' ' },
      { line: 'بتبيع لعملاء سوان', text: 'بتبيع لعملاء فلورا' },
      { line: 'اسأل عن المقاس الأول', text: 'سطر محدش شافه' },
      { line: 'خطوات' }, null,
    ];
    await send('post', 'flora', { monthlyPrice: 0, edits }).expect(201);
    const sent = mockAi.spawnAgent.mock.calls[0][0];
    expect(sent.persona.soulInstructions).toBe('تعليمات البيع\nالسعر من الكتالوج\nاسأل عن المقاس الأول');
    expect(sent.soul).toBe(sent.persona.soulInstructions);
    expect(sent.persona.agentInstructions).toBe('خطوات');
    expect(sent.description).toBe('بتبيع لعملاء فلورا');
  });

  test('does not ask about the lines every company gets with this agent', async () => {
    mockAi.getAgentFiles.mockResolvedValue({ agent: { ...agent, description: '' }, files: { 'SOUL.md': 'مثال: السعر 100 جنيه\nالشحن 60 جنيه' } });
    expect((await send('get')).body.data.review).toEqual(['الشحن 60 جنيه']);
  });

  test('is made and paid for in the other company', async () => {
    await send('post', 'flora', { monthlyPrice: 0 }).expect(201);
    expect(mockWallet).toEqual([['flora', 'flora']]);
    expect(mockPrisma.activityLog.create.mock.calls[0][0].data).toMatchObject({ companyId: 'flora', targetId: 'new', action: 'AGENT_CREATED' });
  });

  test('shows first what speaks for the first company, and what stays behind', async () => {
    const { body } = await send('get').expect(200);
    expect(body.data).toEqual({
      name: 'ندى',
      monthlyPrice: 0,
      review: ['بتبيع لعملاء سوان', 'القميص بـ ٣٥٠ جنيه', 'موقعنا https://swan.example'],
      leftBehind: { skills: 1, rules: 1 },
      blocked: null,
    });
    expect(mockAi.spawnAgent).not.toHaveBeenCalled();
  });

  test('takes a subscription only at the price that was shown', async () => {
    mockCatalog.resolveCompanyCatalogEntry.mockResolvedValue({ slug: 'sales-agent', tier: 'pro', priceMonthly: 490, visible: true, allowedCompanyIds: [] });
    expect((await send('get')).body.data.monthlyPrice).toBe(490);
    const refused = await send('post', 'flora', { monthlyPrice: 0 }).expect(409);
    expect(refused.body).toMatchObject({ code: 'PRICE_CHANGED', monthlyPrice: 490 });
    expect(mockCatalog.executeGovernedAgentHire).not.toHaveBeenCalled();
    await send('post', 'flora', { monthlyPrice: 490 }).expect(201);
  });

  test('is for a manager in both companies', async () => {
    await send('post', 'tala', { monthlyPrice: 0 }).expect(403);
    await send('get', 'stranger').expect(403);
    mockRoles.swan = 'AGENT';
    await send('get', 'flora').expect(403);
    expect(mockAi.getAgentFiles).not.toHaveBeenCalled();
    expect(mockAi.spawnAgent).not.toHaveBeenCalled();
  });

  test.each([
    ['a manager of agents', { ...agent, role: 'CEO' }, []],
    ['a second shipping agent', { ...agent, role: 'SHIPPING' }, [{ id: 'f9', name: 'شحن', role: 'SHIPPING', status: 'ACTIVE' }]],
  ])('refuses %s before anything is paid', async (_what, copied, there) => {
    mockAi.getAgentFiles.mockResolvedValue({ agent: copied, files: {} });
    mockAi.listAgents.mockResolvedValue(there);
    expect((await send('get')).body.data.blocked).toBeTruthy();
    await send('post', 'flora', { monthlyPrice: 0 }).expect(409);
    expect(mockCatalog.executeGovernedAgentHire).not.toHaveBeenCalled();
  });

  test('refuses an agent offered to other companies only, a taken name, and the same company', async () => {
    mockCatalog.resolveCompanyCatalogEntry.mockResolvedValue({ slug: 'x', visible: true, allowedCompanyIds: ['swan'] });
    await send('post', 'flora', { monthlyPrice: 0 }).expect(409);
    mockCatalog.resolveCompanyCatalogEntry.mockResolvedValue(null);
    expect((await send('post', 'flora', { name: 'ليلى', monthlyPrice: 0 }).expect(409)).body.code).toBe('AGENT_NAME_TAKEN');
    await send('get', 'swan').expect(400);
    expect(mockCatalog.executeGovernedAgentHire).not.toHaveBeenCalled();
  });

  test('says what went wrong in words the user can read', async () => {
    mockAi.getAgentFiles.mockRejectedValue(Object.assign(new Error('Agent not found: a1'), { statusCode: 404 }));
    expect((await send('get').expect(404)).body.message).toBe('الوكيل غير موجود');
    mockAi.getAgentFiles.mockRejectedValue(new Error('connect ECONNREFUSED'));
    expect((await send('get').expect(502)).body.message).toBe('تعذر نسخ الوكيل، حاول مرة أخرى');
  });
});
