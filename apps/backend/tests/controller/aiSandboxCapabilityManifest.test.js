/**
 * Regression guard for the agent-profile manager chat capability manifest.
 *
 * Live incidents:
 *  - 2026-12-11 (agentchat_1797031294414_39gnp): the manager asked "what tools
 *    and skills do you have?" and the agent answered "12 أدوات" for an agent
 *    that has 13 while listing 14 lines — it was enumerating from memory.
 *  - 2026-12-12 (agentchat_1797113866907_5iyvw): the manifest advertised
 *    update_agent_instructions/update_agent_capabilities (never bound on the
 *    manager-chat path) and omitted manage_agent_skill (always bound), so the
 *    agent contradicted itself four times in one conversation.
 *
 * The manifest now reads the runtime inventory from the service that binds the
 * tools; the local role table is only a fallback.
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({
    $queryRawUnsafe: jest.fn(async () => []),
  })),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAgent: jest.fn(),
  getAgentFiles: jest.fn(),
  getAgentRuntimeTools: jest.fn(),
}));

const aiServiceAdminClient = require('../../services/aiServiceAdminClient');
const {
  __agentCapabilityManifest: agentCapabilityManifest,
  getAgentProfile,
} = require('../../controller/aiSandboxController');

describe('agent capability manifest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValue(null);
  });

  test('advertises exactly the runtime inventory, including bound self-edit tools', async () => {
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValue({
      role: 'EDUCATION_CENTER',
      tools: ['education_info', 'education_branches_list', 'handoff_to_agent', 'record_learned_rule', 'manage_agent_skill'],
      skills: ['education-center-info', 'handoff-to-human'],
    });

    const line = await agentCapabilityManifest('company_1', 'agent_cdtreps_nour_01');

    expect(line).toContain('(5)');
    expect(line).toContain('education_info');
    expect(line).toContain('manage_agent_skill');
    expect(line).toContain('record_learned_rule');
    expect(line).toContain('education-center-info');
    // Attachments are delivered in the same turn; a text-only follow-up must not deny it.
    expect(line).toContain('الصور والملفات المرفقة مع رسالة المدير تصل إليك فعلياً');
    expect(line).toContain('لا تنكر أنك تستقبل الصور والمرفقات');
    expect(line).toContain('تظهر لك ضمن سجل المحادثة');
    // Never advertise tools the chat path does not bind.
    expect(line).not.toContain('update_agent_instructions');
    expect(line).not.toContain('update_agent_capabilities');
    expect(aiServiceAdminClient.getAgent).not.toHaveBeenCalled();
  });

  test('falls back to the agent row when the runtime inventory is unavailable', async () => {
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValue(null);
    aiServiceAdminClient.getAgent.mockResolvedValue({
      id: 'agent_cdtreps_nour_01',
      role: 'EDUCATION_CENTER',
      allowedTools: ['education_info', 'education_branches_list', 'handoff_to_agent'],
      allowedSkills: ['education-center-info'],
    });

    const line = await agentCapabilityManifest('company_fallback', 'agent_cdtreps_nour_01');

    expect(line).toContain('education_info');
    expect(line).toContain('record_learned_rule');
  });

  test('names a tool approved a moment ago in the very next message, for that conversation', async () => {
    aiServiceAdminClient.getAgentRuntimeTools
      .mockResolvedValueOnce({ tools: ['education_info'], skills: [] })
      .mockResolvedValueOnce({ tools: ['competitor_search', 'education_info'], skills: [] });

    const before = await agentCapabilityManifest('company_1', 'agent_1', 'chat_1');
    const after = await agentCapabilityManifest('company_1', 'agent_1', 'chat_1');

    expect(before).not.toContain('competitor_search');
    expect(after).toContain('competitor_search');
    expect(aiServiceAdminClient.getAgentRuntimeTools).toHaveBeenLastCalledWith('company_1', 'agent_1', 'chat_1');
  });

  test('tells the agent to look for a missing tool only when it can ask for one', async () => {
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValueOnce({ tools: ['search_tools', 'update_agent_capabilities'], skills: [] });
    expect(await agentCapabilityManifest('company_1', 'agent_1', 'chat_1')).toContain('اطلبها بـ update_agent_capabilities');
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValueOnce({ tools: ['search_tools'], skills: [] });
    expect(await agentCapabilityManifest('company_1', 'agent_1', 'chat_1')).not.toContain('اطلبها بـ');
  });

  test('returns null instead of breaking the chat when both lookups fail', async () => {
    aiServiceAdminClient.getAgentRuntimeTools.mockRejectedValue(new Error('ai-service down'));
    aiServiceAdminClient.getAgent.mockRejectedValue(new Error('ai-service down'));

    await expect(agentCapabilityManifest('company_2', 'agent_missing')).resolves.toBeNull();
  });

  test('the fallback role table still reports self-edit tools per role', async () => {
    aiServiceAdminClient.getAgent
      .mockResolvedValueOnce({ role: 'EDUCATION_CENTER', allowedTools: [], allowedSkills: [] })
      .mockResolvedValueOnce({ role: 'EXECUTIVE_ASSISTANT', allowedTools: [], allowedSkills: [] });

    const education = await agentCapabilityManifest('company_roles', 'agent_edu');
    const executive = await agentCapabilityManifest('company_roles', 'agent_exec');

    expect(education).toContain('record_learned_rule');
    expect(education).toContain('read_agent_instructions');
    expect(education).toContain('update_agent_instructions');
    expect(education).toContain('inspect_channel_conversations');
    expect(education).toContain('read_agent_quality_signals');
    expect(education).toContain('لا تطلب من المدير الذهاب للوحة الوكيل للتعديل يدوياً');
    expect(education).toContain('استخدم أدوات فحص محادثات القنوات وتقرير الجودة أولاً');
    expect(education).not.toContain('manage_agent_skill');
    expect(executive).toContain('manage_agent_skill');
  });
});

describe('getAgentProfile runtimeTools', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    aiServiceAdminClient.getAgentFiles.mockResolvedValue({ files: {} });
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValue(null);
  });

  function makeRes() {
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
    };
    return res;
  }

  test('returns runtime-merged tools in runtimeTools while keeping snapshot allowedTools intact', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValue({
      id: 'agent_cdtreps_nour_01',
      company_id: 'comp_1',
      name: 'نور',
      role: 'EDUCATION_CENTER',
      status: 'ACTIVE',
      allowed_tools: ['education_info', 'education_branches_list'],
      allowed_skills: [],
    });
    aiServiceAdminClient.getAgentRuntimeTools.mockResolvedValue({
      role: 'EDUCATION_CENTER',
      tools: ['education_info', 'education_branches_list', 'education_package_create', 'record_learned_rule'],
      skills: [],
    });

    const req = {
      params: { agentId: 'agent_cdtreps_nour_01' },
      user: { companyId: 'comp_1', role: 'COMPANY_ADMIN' },
      query: {},
    };
    const res = makeRes();

    await getAgentProfile(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.allowedTools).toEqual(['education_info', 'education_branches_list']);
    expect(res.body.runtimeTools).toEqual([
      'education_info',
      'education_branches_list',
      'education_package_create',
      'record_learned_rule',
    ]);
  });

  test('falls back to allowedTools when runtime-tools endpoint is unavailable', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValue({
      id: 'agent_cdtreps_nour_01',
      company_id: 'comp_1',
      name: 'نور',
      role: 'EDUCATION_CENTER',
      status: 'ACTIVE',
      allowed_tools: ['education_info'],
      allowed_skills: [],
    });
    aiServiceAdminClient.getAgentRuntimeTools.mockRejectedValue(new Error('timeout'));

    const req = {
      params: { agentId: 'agent_cdtreps_nour_01' },
      user: { companyId: 'comp_1', role: 'COMPANY_ADMIN' },
      query: {},
    };
    const res = makeRes();

    await getAgentProfile(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.allowedTools).toEqual(['education_info']);
    expect(res.body.runtimeTools).toEqual(['education_info']);
  });
});
