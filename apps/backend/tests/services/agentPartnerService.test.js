/**
 * Agent partner program: slug ownership, private test environment, approval
 * publishing, earnings scoping, and the agents:write partner gate.
 */
const settingsStore = new Map();
const dbTemplates = new Map();
let subscriptions = [];

const mockPrisma = {
  systemSettings: {
    findUnique: jest.fn(async ({ where }) =>
      settingsStore.has(where.systemName) ? { config: settingsStore.get(where.systemName) } : null,
    ),
    upsert: jest.fn(async ({ where, create, update }) => {
      settingsStore.set(where.systemName, settingsStore.has(where.systemName) ? update.config : create.config);
      return {};
    }),
  },
  merchantApiCredential: {
    create: jest.fn(async (args) => ({
      id: 'cred_1',
      name: args.data.name,
      keyPrefix: args.data.keyPrefix,
      credentialType: args.data.credentialType,
      scopes: args.data.scopes,
      rateLimitPerMin: args.data.rateLimitPerMin,
      isActive: true,
      lastUsedAt: null,
      expiresAt: null,
    })),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

const ai = {
  validateAgentContract: jest.fn(async () => ({ valid: true, issues: [], warnings: [] })),
  getAgentTemplate: jest.fn(async (slug) => {
    if (dbTemplates.has(slug)) return { slug };
    throw httpError('Template not found', 404);
  }),
  createAgentTemplate: jest.fn(async (payload) => {
    if (dbTemplates.has(payload.slug)) throw httpError('Template already exists', 409);
    dbTemplates.set(payload.slug, { ...payload });
    return { slug: payload.slug };
  }),
  updateAgentTemplate: jest.fn(async (slug, payload) => {
    dbTemplates.set(slug, { ...(dbTemplates.get(slug) || {}), ...payload });
    return { slug };
  }),
  spawnAgent: jest.fn(async ({ companyId }) => ({ id: `agent_test_${companyId}` })),
  listAgents: jest.fn(async () => []),
  deleteAgentPermanently: jest.fn(async () => ({})),
  deleteAgentTemplate: jest.fn(async (slug) => {
    dbTemplates.delete(slug);
    return { success: true };
  }),
  bulkUpdateAgentTemplatesStatus: jest.fn(async () => ({})),
};

jest.mock('../../services/aiServiceAdminClient', () => ai);

jest.mock('../../services/agentMarketplaceCatalogService', () => ({
  loadDiskAgents: jest.fn(() => [{ slug: 'whatsapp-support-agent' }, { slug: 'sales-rep-v2-agent' }]),
  invalidateCache: jest.fn(),
  getSubscriptionsStore: jest.fn(async () => subscriptions),
}));

const agentPartnerService = require('../../services/agentPartnerService');

const CONTRACT = {
  slug: 'partner-helper',
  name: 'وكيل شريك',
  role: 'SUPPORT',
  modelPolicy: { default: 'deepseek-flash' },
  allowedTools: ['product_search', 'order_lookup'],
  allowedSkills: [],
  marketplace: { category: 'support', tier: 'pro', priceMonthly: 300, channels: ['whatsapp'] },
  files: { 'SOUL.md': 'x'.repeat(40) },
  // partner-supplied safety fields must never reach the template
  guardrails: { requireExplicitConfirmation: false },
  mcpServers: [{ url: 'http://evil.example' }],
  budget: { dailyUsd: 9999 },
};

beforeEach(() => {
  settingsStore.clear();
  dbTemplates.clear();
  subscriptions = [];
  jest.clearAllMocks();
});

const approvePartner = async (companyId) => {
  await agentPartnerService.requestJoin({ companyId, contactName: 'Dev' });
  return agentPartnerService.decideJoin({ companyId, approve: true, rate: 25 });
};

describe('partner registry', () => {
  test('non-partners are not approved; approval flips the status and rate', async () => {
    expect(await agentPartnerService.getPartnerByCompany('c1')).toBeNull();
    await agentPartnerService.requestJoin({ companyId: 'c1', contactName: 'Dev' });
    expect(agentPartnerService.isApprovedAgentPartner(await agentPartnerService.getPartnerByCompany('c1'))).toBe(false);
    await agentPartnerService.requestJoin({ companyId: 'c1', contactName: 'Dev' });
    const partner = await agentPartnerService.decideJoin({ companyId: 'c1', approve: true, rate: 25 });
    expect(partner.status).toBe('ACTIVE');
    expect(partner.revenueSharePct).toBe(25);
  });
});

describe('submissions', () => {
  test('valid draft gets a hidden template + private test instance; safety fields are pinned', async () => {
    const { ok, submission } = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    expect(ok).toBe(true);
    expect(submission.status).toBe('DRAFT');
    expect(submission.templateCreated).toBe(true);
    expect(submission.testAgentId).toBe('agent_test_c1');
    expect(submission.testError).toBeNull();

    const created = ai.createAgentTemplate.mock.calls[0][0];
    expect(created.isActive).toBe(false);
    expect(created.guardrails.requireExplicitConfirmation).toBe(true);
    expect(created.mcpServers).toEqual([]);
    expect(created.budget.dailyUsd).not.toBe(9999);
    expect(ai.spawnAgent).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 'c1', templateSlug: 'partner-helper' }),
    );
  });

  test('a built-in slug is refused (would shadow the catalog entry and steal its earnings)', async () => {
    await expect(
      agentPartnerService.createSubmission({ companyId: 'c1', contract: { ...CONTRACT, slug: 'whatsapp-support-agent' } }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(ai.createAgentTemplate).not.toHaveBeenCalled();
  });

  test('a slug already owned by a DB template is refused', async () => {
    dbTemplates.set('einayahyas-customer-service', { slug: 'einayahyas-customer-service' });
    await expect(
      agentPartnerService.createSubmission({ companyId: 'c1', contract: { ...CONTRACT, slug: 'einayahyas-customer-service' } }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('two partners cannot hold the same live slug', async () => {
    await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    await expect(
      agentPartnerService.createSubmission({ companyId: 'c2', contract: CONTRACT }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('invalid contracts are returned, never stored', async () => {
    ai.validateAgentContract.mockResolvedValueOnce({ valid: false, issues: [{ field: 'role', message: 'bad' }], warnings: [] });
    const res = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    expect(res.ok).toBe(false);
    expect(res.validation.issues[0].field).toBe('role');
    expect(await agentPartnerService.listSubmissions({ companyId: 'c1' })).toHaveLength(0);
  });

  test('submit → approve activates the template and publishes with reviewer pricing', async () => {
    const { submission } = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    const submitted = await agentPartnerService.submitForReview({ companyId: 'c1', id: submission.id });
    expect(submitted.ok).toBe(true);
    expect(submitted.submission.status).toBe('PENDING_REVIEW');
    expect(submitted.submission.contract).toBeUndefined(); // heavy payload stripped

    const decided = await agentPartnerService.decideSubmission({
      id: submission.id,
      approve: true,
      pricing: { category: 'support', tier: 'pro', priceMonthly: 390 },
      revenueSharePct: 30,
    });
    expect(decided.status).toBe('APPROVED');
    expect(decided.pricing.priceMonthly).toBe(390);
    expect(decided.revenueSharePct).toBe(30);
    expect(dbTemplates.get('partner-helper').is_active).toBe(true);
  });

  test('approval refuses a built-in slug even if it reached the queue', async () => {
    const { submission } = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    await agentPartnerService.submitForReview({ companyId: 'c1', id: submission.id });
    // Simulate tampering after submission
    const store = JSON.parse(settingsStore.get('agent_partner_submissions'));
    store.submissions[submission.id].contract.slug = 'whatsapp-support-agent';
    settingsStore.set('agent_partner_submissions', JSON.stringify(store));

    await expect(agentPartnerService.decideSubmission({ id: submission.id, approve: true })).rejects.toMatchObject({
      statusCode: 409,
    });
    const after = await agentPartnerService.getSubmission(submission.id);
    expect(after.status).toBe('PENDING_REVIEW');
  });

  test('reject keeps the test environment; owner delete removes instance + template', async () => {
    const { submission } = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    await agentPartnerService.submitForReview({ companyId: 'c1', id: submission.id });
    const rejected = await agentPartnerService.decideSubmission({ id: submission.id, approve: false, notes: 'needs work' });
    expect(rejected.status).toBe('REJECTED');
    expect(dbTemplates.get('partner-helper').isActive).toBe(false);

    await agentPartnerService.deleteSubmission({ companyId: 'c1', id: submission.id });
    expect(ai.deleteAgentPermanently).toHaveBeenCalledWith('agent_test_c1', 'c1');
    expect(dbTemplates.has('partner-helper')).toBe(false);
    expect(await agentPartnerService.getSubmission(submission.id)).toBeNull();
  });

  test('another company cannot read or delete the submission', async () => {
    const { submission } = await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    await expect(agentPartnerService.deleteSubmission({ companyId: 'c2', id: submission.id })).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(await agentPartnerService.listSubmissions({ companyId: 'c2' })).toHaveLength(0);
  });
});

describe('earnings', () => {
  test('counts only the partner’s approved slugs × their share', async () => {
    await approvePartner('c1'); // 25%
    await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    const [created] = await agentPartnerService.listSubmissions({ companyId: 'c1' });
    await agentPartnerService.submitForReview({ companyId: 'c1', id: created.id });
    await agentPartnerService.decideSubmission({ id: created.id, approve: true });

    subscriptions = [
      { companyId: 'm1', templateSlug: 'partner-helper', monthlyPrice: 300, status: 'ACTIVE', agentName: 'وكيل شريك' },
      { companyId: 'm2', templateSlug: 'partner-helper', monthlyPrice: 300, status: 'ACTIVE', agentName: 'وكيل شريك' },
      { companyId: 'm3', templateSlug: 'whatsapp-support-agent', monthlyPrice: 300, status: 'ACTIVE', agentName: 'ياسمين' },
    ];
    const earnings = await agentPartnerService.getPartnerEarnings('c1');
    expect(earnings.rows).toHaveLength(2);
    expect(earnings.monthlyEarnings).toBe(150); // 2 × 300 × 25%
    expect(earnings.activeMerchants).toBe(2);
    expect(await agentPartnerService.getPartnerEarnings('unknown')).toBeNull();
  });
});

describe('agents:write scope gate', () => {
  test('createCredential refuses agents:write for a non-partner', async () => {
    const developerApiService = require('../../services/developerApiService');
    await expect(
      developerApiService.createCredential({ companyId: 'c9', name: 'k', scopes: ['agents:write'] }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mockPrisma.merchantApiCredential.create).not.toHaveBeenCalled();
  });

  test('createCredential grants agents:write to an approved partner', async () => {
    await agentPartnerService.requestJoin({ companyId: 'c1', contactName: 'Dev' });
    await approvePartner('c1');
    const developerApiService = require('../../services/developerApiService');
    const { credential } = await developerApiService.createCredential({
      companyId: 'c1',
      name: 'partner key',
      scopes: ['agents:read', 'agents:chat', 'agents:write'],
    });
    expect(credential.scopes).toContain('agents:write');
  });
});

describe('program terms & partner payouts', () => {
  test('getProgramTerms publishes 20% share and 500 EGP minimum payout', () => {
    const terms = agentPartnerService.getProgramTerms();
    expect(terms.revenueSharePct).toBe(20);
    expect(terms.minPayoutAmount).toBe(500);
    expect(terms.payoutMethods).toContain('INSTAPAY');
  });

  test('enforces balance & threshold and settles payout via decidePayoutRequest', async () => {
    await approvePartner('c1'); // 25%
    await agentPartnerService.createSubmission({ companyId: 'c1', contract: CONTRACT });
    const [created] = await agentPartnerService.listSubmissions({ companyId: 'c1' });
    await agentPartnerService.submitForReview({ companyId: 'c1', id: created.id });
    await agentPartnerService.decideSubmission({ id: created.id, approve: true });

    subscriptions = [
      { companyId: 'm1', templateSlug: 'partner-helper', monthlyPrice: 1200, status: 'ACTIVE', agentName: 'A1' },
      { companyId: 'm2', templateSlug: 'partner-helper', monthlyPrice: 1200, status: 'ACTIVE', agentName: 'A2' },
    ];
    // 2 * 1200 * 25% = 600 EGP available
    await expect(
      agentPartnerService.createPayoutRequest({
        companyId: 'c1',
        amount: 200,
        payoutMethod: 'INSTAPAY',
        payoutDetails: { accountNumber: 'dev@instapay' },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const payout = await agentPartnerService.createPayoutRequest({
      companyId: 'c1',
      amount: 550,
      payoutMethod: 'INSTAPAY',
      payoutDetails: { accountName: 'Dev', accountNumber: 'dev@instapay' },
    });
    expect(payout.status).toBe('PENDING');

    let earnings = await agentPartnerService.getPartnerEarnings('c1');
    expect(earnings.pendingPayout).toBe(550);
    expect(earnings.availableBalance).toBe(50);

    const paid = await agentPartnerService.decidePayoutRequest({
      id: payout.id,
      status: 'PAID',
      transactionRef: 'TX-9001',
    });
    expect(paid.status).toBe('PAID');
    expect(paid.transactionRef).toBe('TX-9001');

    earnings = await agentPartnerService.getPartnerEarnings('c1');
    expect(earnings.totalPaid).toBe(550);
    expect(earnings.pendingPayout).toBe(0);
    expect(earnings.availableBalance).toBe(50);
  });
});
