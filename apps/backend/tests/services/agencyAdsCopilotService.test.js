const {
  validateSpendSafetyGuard,
  buildDigestFromClients,
  executeClientAdAction,
  executePendingActions,
} = require('../../services/agencyAdsCopilotService');
const { assertCompanyAccess } = require('../../services/agencyBlueprintService');

describe('agencyAdsCopilotService', () => {
  test('enforces Spend Safety Guardrail (±25% auto cap unless explicitly confirmed)', () => {
    const safeScale = validateSpendSafetyGuard({
      actionType: 'UPDATE_BUDGET',
      currentDailyBudget: 500,
      newDailyBudget: 600, // +20%
    });
    expect(safeScale.allowed).toBe(true);

    const blockedJump = validateSpendSafetyGuard({
      actionType: 'UPDATE_BUDGET',
      currentDailyBudget: 500,
      newDailyBudget: 800, // +60%
      confirmedByAdmin: false,
    });
    expect(blockedJump.allowed).toBe(false);
    expect(blockedJump.code).toBe('SPEND_GUARDRAIL_EXCEEDED');
    expect(blockedJump.requiresConfirmation).toBe(true);

    const confirmedJump = validateSpendSafetyGuard({
      actionType: 'UPDATE_BUDGET',
      currentDailyBudget: 500,
      newDailyBudget: 800,
      confirmedByAdmin: true,
    });
    expect(confirmedJump.allowed).toBe(true);
  });

  test('builds prioritized numbered WhatsApp digest across On-Platform and Off-Platform clients', () => {
    const digest = buildDigestFromClients([
      {
        id: 'c1',
        name: 'سوان',
        status: 'active',
        linkedCompanyId: 'comp_swan',
        adAccountId: 'act_111',
        currentSpend: 900,
        monthlyOrders: 0,
        monthlySales: 0,
      },
      {
        id: 'c2',
        name: 'فلورا (Off-Platform)',
        status: 'active',
        linkedCompanyId: null,
        adAccountId: 'act_222',
        currentSpend: 1000,
        monthlyOrders: 12,
        monthlySales: 5200,
        targetRoas: 3.0,
      },
    ]);

    expect(digest.totalClientsEvaluated).toBe(2);
    expect(digest.actions.length).toBe(2);
    // CRITICAL bleeding client must come first (#1)
    expect(digest.actions[0].index).toBe(1);
    expect(digest.actions[0].clientId).toBe('c1');
    expect(digest.actions[0].actionType).toBe('PAUSE');
    // SCALE opportunity comes second (#2)
    expect(digest.actions[1].index).toBe(2);
    expect(digest.actions[1].clientId).toBe('c2');
    expect(digest.actions[1].actionType).toBe('UPDATE_BUDGET');
    expect(digest.whatsappDigestText).toContain('[1] 🔴');
    expect(digest.whatsappDigestText).toContain('[2] 🟢');
  });

  test('attaches live Meta campaignId and currentDailyBudget onto numbered actions for 1-reply execution', () => {
    const digest = buildDigestFromClients([
      {
        id: 'c1',
        name: 'سوان',
        status: 'active',
        adAccountId: 'act_111',
        currentSpend: 1200,
        monthlyOrders: 0,
        monthlySales: 0,
        liveCampaigns: [
          { id: 'camp_bleed_99', name: 'كوتشي أبيض', dailyBudget: 400, spend: 1200, purchases: 0 },
        ],
      },
      {
        id: 'c2',
        name: 'فلورا',
        status: 'active',
        adAccountId: 'act_222',
        currentSpend: 1000,
        monthlyOrders: 10,
        monthlySales: 5000,
        targetRoas: 3.0,
        liveCampaigns: [
          { id: 'camp_win_77', name: 'بلاك فرايداي', dailyBudget: 500, spend: 1000, purchases: 10 },
        ],
      },
    ]);

    expect(digest.actions[0].campaignId).toBe('camp_bleed_99');
    expect(digest.actions[0].campaignName).toBe('كوتشي أبيض');
    expect(digest.actions[0].currentDailyBudget).toBe(400);
    expect(digest.actions[1].campaignId).toBe('camp_win_77');
    expect(digest.actions[1].currentDailyBudget).toBe(500);
    expect(digest.whatsappDigestText).toContain('كوتشي أبيض');
    expect(digest.whatsappDigestText).toContain('من 500 إلى 600');
  });

  test('rejects executing ad action on a client not belonging to the agency (cross-tenant isolation)', async () => {
    const fakePrisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            agencyData: {
              clients: [{ id: 'cli_mine', name: 'My Client', adAccountId: 'act_1' }],
            },
          }),
        }),
      },
    };

    await expect(
      executeClientAdAction({
        agencyCompanyId: 'comp_agency',
        clientId: 'cli_foreign',
        userId: 'u_1',
        userRole: 'COMPANY_ADMIN',
        actionType: 'PAUSE',
        campaignId: 'camp_1',
        prisma: fakePrisma,
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('executePendingActions handles expired TTL, double-execution guard, and ALERT skip', async () => {
    const expiredPrisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            agencyData: {
              pendingCopilotActions: {
                expiresAt: new Date(Date.now() - 60000).toISOString(),
                actions: [{ index: 1, clientId: 'c1', clientName: 'سوان', actionType: 'PAUSE' }],
              },
            },
          }),
        }),
      },
    };
    const expiredRes = await executePendingActions({
      agencyCompanyId: 'comp_agency',
      indices: [1],
      userId: 'u_1',
      userRole: 'OWNER',
      prisma: expiredPrisma,
    });
    expect(expiredRes.success).toBe(false);
    expect(expiredRes.code).toBe('PENDING_ACTIONS_EXPIRED');

    const activePrisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            agencyData: {
              pendingCopilotActions: {
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
                actions: [
                  { index: 1, clientId: 'c1', clientName: 'سوان', actionType: 'PAUSE', executedAt: '2026-12-25T10:00:00Z' },
                  { index: 2, clientId: 'c2', clientName: 'فلورا', actionType: 'ALERT', executedAt: null },
                ],
              },
            },
          }),
        }),
      },
    };
    const res = await executePendingActions({
      agencyCompanyId: 'comp_agency',
      indices: [1, 2],
      userId: 'u_1',
      userRole: 'OWNER',
      prisma: activePrisma,
    });
    expect(res.results).toHaveLength(2);
    expect(res.results[0].skipped).toBe(true);
    expect(res.results[0].reasonAr).toContain('مسبقاً');
    expect(res.results[1].skipped).toBe(true);
    expect(res.whatsappReceiptText).toContain('سوان');
    expect(res.whatsappReceiptText).toContain('فلورا');
  });

  test('AI_SERVICE assertCompanyAccess blocks unlinked companies and allows verified portfolio links', async () => {
    const fakePrisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          settings: JSON.stringify({
            agencyData: {
              clients: [{ id: 'c1', linkedCompanyId: 'comp_linked' }],
            },
          }),
        }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'admin_1' }]),
      },
      userCompany: {
        findFirst: jest.fn().mockResolvedValue({ role: 'OWNER' }),
      },
    };

    await expect(
      assertCompanyAccess({
        userId: 'ai-service',
        userRole: 'AI_SERVICE',
        agencyCompanyId: 'comp_agency',
        targetCompanyId: 'comp_stranger',
        prisma: fakePrisma,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      assertCompanyAccess({
        userId: 'ai-service',
        userRole: 'AI_SERVICE',
        agencyCompanyId: 'comp_agency',
        targetCompanyId: 'comp_linked',
        prisma: fakePrisma,
      })
    ).resolves.toBe(true);
  });
});
