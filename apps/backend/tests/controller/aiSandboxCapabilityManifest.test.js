/**
 * Regression guard for the agent-profile manager chat capability manifest.
 *
 * Live incident 2026-12-11 (agentchat_1797031294414_39gnp): the manager asked
 * "what tools and skills do you have?" and the agent answered "12 أدوات" for an
 * agent that has 13 while listing 14 lines — it was enumerating from memory.
 * The manifest now comes from the agent row, so counts cannot drift.
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({
    $queryRawUnsafe: jest.fn(async () => []),
  })),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAgent: jest.fn(),
}));

const aiServiceAdminClient = require('../../services/aiServiceAdminClient');
const { __agentCapabilityManifest: agentCapabilityManifest } = require('../../controller/aiSandboxController');

describe('agent capability manifest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('lists the agent tools with the exact count from the agent row', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValue({
      id: 'agent_cdtreps_nour_01',
      role: 'EDUCATION_CENTER',
      allowedTools: ['education_info', 'education_branches_list', 'handoff_to_agent'],
      allowedSkills: ['education-center-info', 'handoff-to-human'],
    });

    const line = await agentCapabilityManifest('company_1', 'agent_cdtreps_nour_01');

    // 3 row tools + the runtime-bound self-edit trio (learning, instructions,
    // capabilities) — the manifest must not deny capabilities the agent has.
    expect(line).toContain('(6)');
    expect(line).toContain('education_info');
    expect(line).toContain('education_branches_list');
    expect(line).toContain('handoff_to_agent');
    expect(line).toContain('record_learned_rule');
    expect(line).toContain('update_agent_instructions');
    expect(line).toContain('update_agent_capabilities');
    expect(line).toContain('education-center-info');
    expect(line).not.toContain('هذه القدرة');
  });

  test('reports the self-edit tools the runtime binds, role by role', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValue({
      role: 'EDUCATION_CENTER',
      allowedTools: [],
      allowedSkills: [],
    });
    const education = await agentCapabilityManifest('company_roles', 'agent_edu');

    aiServiceAdminClient.getAgent.mockResolvedValue({
      role: 'EXECUTIVE_ASSISTANT',
      allowedTools: [],
      allowedSkills: [],
    });
    const executive = await agentCapabilityManifest('company_roles', 'agent_exec');

    expect(education).toContain('record_learned_rule');
    expect(education).toContain('update_agent_instructions');
    expect(education).toContain('update_agent_capabilities');
    // Skill management stays scoped to the store roles that own the config.
    expect(education).not.toContain('manage_agent_skill');
    expect(executive).toContain('manage_agent_skill');
  });

  test('caches per agent so a chat turn does not refetch every message', async () => {
    aiServiceAdminClient.getAgent.mockResolvedValue({
      allowedTools: ['education_info'],
      allowedSkills: [],
    });

    await agentCapabilityManifest('company_cache', 'agent_cache');
    await agentCapabilityManifest('company_cache', 'agent_cache');

    expect(aiServiceAdminClient.getAgent).toHaveBeenCalledTimes(1);
  });

  test('returns null instead of breaking the chat when the agent lookup fails', async () => {
    aiServiceAdminClient.getAgent.mockRejectedValue(new Error('ai-service down'));

    await expect(agentCapabilityManifest('company_2', 'agent_missing')).resolves.toBeNull();
  });
});
