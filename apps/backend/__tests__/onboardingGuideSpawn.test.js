'use strict';

// New-merchant companion provisioning: idempotent + non-blocking by contract.
describe('spawnOnboardingGuideAgent', () => {
  let listAgents;
  let spawnAgent;
  let spawnOnboardingGuideAgent;

  beforeEach(() => {
    jest.resetModules();
    jest.mock('../services/aiServiceAdminClient', () => ({
      listAgents: (...args) => listAgents(...args),
      spawnAgent: (...args) => spawnAgent(...args),
    }));
    // eslint-disable-next-line global-require
    ({ spawnOnboardingGuideAgent } = require('../utils/onboardingGuideSpawn'));
    listAgents = jest.fn();
    spawnAgent = jest.fn();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('spawns the guide when the company has none yet', async () => {
    listAgents.mockResolvedValue([{ id: 'a1', role: 'SUPPORT', status: 'ACTIVE' }]);
    spawnAgent.mockResolvedValue({ id: 'guide_1' });

    const result = await spawnOnboardingGuideAgent('c1', 'test');

    expect(result).toEqual({ created: true, agentId: 'guide_1' });
    expect(spawnAgent).toHaveBeenCalledWith({
      companyId: 'c1',
      templateSlug: 'onboarding-guide-agent',
      name: 'مرشد — دليل العميل الجديد',
      icon: '🧭',
    });
  });

  test('is idempotent: skips when a live guide already exists (by role)', async () => {
    listAgents.mockResolvedValue({ agents: [{ id: 'g9', role: 'ONBOARDING_GUIDE', status: 'ACTIVE' }] });

    const result = await spawnOnboardingGuideAgent('c1', 'test');

    expect(result).toEqual({ skipped: true, agentId: 'g9' });
    expect(spawnAgent).not.toHaveBeenCalled();
  });

  test('is idempotent: skips when a live guide already exists (by template slug)', async () => {
    listAgents.mockResolvedValue([{ id: 'g2', template_slug: 'onboarding-guide-agent', status: 'ACTIVE' }]);

    const result = await spawnOnboardingGuideAgent('c1', 'test');

    expect(result.skipped).toBe(true);
    expect(spawnAgent).not.toHaveBeenCalled();
  });

  test('spawns again when the only guide is archived', async () => {
    listAgents.mockResolvedValue([{ id: 'old', role: 'ONBOARDING_GUIDE', status: 'ARCHIVED' }]);
    spawnAgent.mockResolvedValue({ id: 'fresh' });

    const result = await spawnOnboardingGuideAgent('c1', 'test');

    expect(result.created).toBe(true);
    expect(spawnAgent).toHaveBeenCalledTimes(1);
  });

  test('never throws into the billing flow when the ai-service is down', async () => {
    listAgents.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(spawnOnboardingGuideAgent('c1', 'billing-webhook')).resolves.toEqual({
      error: 'ECONNREFUSED',
    });
    expect(console.warn).toHaveBeenCalledWith(
      '[ONBOARDING-GUIDE][billing-webhook] spawn skipped (non-blocking):',
      'ECONNREFUSED'
    );
  });

  test('guards against a missing companyId', async () => {
    const result = await spawnOnboardingGuideAgent('', 'test');
    expect(result.error).toBe('companyId is required');
    expect(listAgents).not.toHaveBeenCalled();
  });
});
