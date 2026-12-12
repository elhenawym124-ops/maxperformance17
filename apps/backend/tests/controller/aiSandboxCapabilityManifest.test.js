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
      allowedTools: ['education_info', 'education_branches_list', 'handoff_to_agent'],
      allowedSkills: ['education-center-info', 'handoff-to-human'],
    });

    const line = await agentCapabilityManifest('company_1', 'agent_cdtreps_nour_01');

    expect(line).toContain('(3)');
    expect(line).toContain('education_info');
    expect(line).toContain('education_branches_list');
    expect(line).toContain('handoff_to_agent');
    expect(line).toContain('education-center-info');
    expect(line).not.toContain('هذه القدرة');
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
