const {
  renderTemplateVariables,
  mergeLayeredAgentConfig,
  computeOnboardingAuditMetrics,
  assertCompanyAccess,
} = require('../../services/agencyBlueprintService');

describe('agencyBlueprintService', () => {
  test('renders brand template placeholders cleanly', () => {
    const out = renderTemplateVariables(
      'أنت مساعد براند {{brand_name}} على المتجر {{store_url}} وحساب {{ad_account_id}}',
      { brandName: 'سوان', storeUrl: 'https://swan.maxp.online', adAccountId: 'act_123' }
    );
    expect(out).toBe('أنت مساعد براند سوان على المتجر https://swan.maxp.online وحساب act_123');
  });

  test('merges layered agent config while preserving client_overrides on Live Sync', () => {
    const baseAgent = {
      role: 'MEDIA_BUYER',
      name: 'ميديا باير {{brand_name}}',
      soul: 'خبير إعلانات {{brand_name}}',
      rules: 'أوقف أي حملة CPA فوق الهدف بـ 35%',
      allowed_tools: ['facebook_ad_get_decision', 'facebook_ad_update_status'],
      guardrails: { maxBudgetIncreasePct: 25 },
    };
    const existingAgent = {
      id: 'ag_1',
      metadata_: {
        sync_mode: 'LINKED',
        client_overrides: {
          custom_rules: 'استبعد محافظات الصعيد في الشحن',
          brand_voice: 'عامية مصرية أنثوية لطيفة',
          guardrails: { forbiddenWords: ['رخيص'] },
        },
      },
    };

    const res = mergeLayeredAgentConfig({
      baseAgent,
      existingAgent,
      blueprintId: 'bp_1',
      blueprintVersion: 2,
      brandVars: { brandName: 'فلورا' },
    });

    expect(res.skipped).toBe(false);
    expect(res.preservedOverrides).toBe(true);
    expect(res.payload.name).toBe('ميديا باير فلورا');
    expect(res.payload.rules).toContain('أوقف أي حملة CPA فوق الهدف بـ 35%');
    expect(res.payload.rules).toContain('استبعد محافظات الصعيد في الشحن');
    expect(res.payload.soul).toContain('عامية مصرية أنثوية لطيفة');
    expect(res.payload.guardrails).toEqual({
      maxBudgetIncreasePct: 25,
      forbiddenWords: ['رخيص'],
    });
    expect(res.payload.metadata_.source_blueprint_version).toBe(2);
  });

  test('skips DETACHED client agents during Live Sync push', () => {
    const res = mergeLayeredAgentConfig({
      baseAgent: { role: 'SALES', name: 'Sales' },
      existingAgent: { id: 'ag_2', metadata_: { sync_mode: 'DETACHED' } },
      blueprintId: 'bp_1',
      blueprintVersion: 3,
    });
    expect(res.skipped).toBe(true);
    expect(res.reason).toBe('DETACHED');
  });

  test('computes Day-1 onboarding audit baseline metrics accurately', () => {
    const strong = computeOnboardingAuditMetrics([
      { date: '2026-12-20', adSpend: 1000, ordersCount: 10, salesRevenue: 4000 },
      { date: '2026-12-21', adSpend: 1000, ordersCount: 10, salesRevenue: 4000 },
    ]);
    expect(strong.totalSpend).toBe(2000);
    expect(strong.baselineCpa).toBe(100);
    expect(strong.baselineRoas).toBe(4);
    expect(strong.healthStatus).toBe('STRONG');
    expect(strong.recommendedDailyBudget).toBe(300);

    const bleeding = computeOnboardingAuditMetrics([
      { date: '2026-12-20', adSpend: 800, ordersCount: 0, salesRevenue: 0 },
    ]);
    expect(bleeding.healthStatus).toBe('BLEEDING');
    expect(bleeding.recommendations.some((r) => r.includes('البكسل'))).toBe(true);
  });

  test('blocks cross-tenant access when UserCompany membership is missing or non-admin', async () => {
    const fakePrisma = {
      userCompany: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    await expect(
      assertCompanyAccess({
        userId: 'u_1',
        userRole: 'COMPANY_ADMIN',
        agencyCompanyId: 'comp_agency',
        targetCompanyId: 'comp_other',
        prisma: fakePrisma,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    fakePrisma.userCompany.findFirst.mockResolvedValue({ role: 'OWNER' });
    await expect(
      assertCompanyAccess({
        userId: 'u_1',
        userRole: 'COMPANY_ADMIN',
        agencyCompanyId: 'comp_agency',
        targetCompanyId: 'comp_other',
        prisma: fakePrisma,
      })
    ).resolves.toBe(true);
  });
});
