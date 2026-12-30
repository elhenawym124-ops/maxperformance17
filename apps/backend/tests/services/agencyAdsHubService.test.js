const agencyAdsHub = require('../../services/agencyAdsHubService');

function makeMockPrisma(initialClients = [], token = 'agency_bm_token') {
  let settingsObj = {
    agencyData: {
      clients: JSON.parse(JSON.stringify(initialClients)),
      copilotAuditLog: [],
    },
  };
  const companyRow = () => ({
    id: 'agency_1',
    currency: 'EGP',
    facebookAdsAccessToken: token,
    facebookUserAccessToken: null,
    settings: JSON.stringify(settingsObj),
  });

  const tx = {
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async () => [{ id: 'agency_1' }]),
    company: {
      findUnique: jest.fn(async ({ where }) => {
        if (where.id === 'agency_1') return companyRow();
        if (where.id === 'linked_swan') {
          return { facebookAdsAccessToken: 'linked_client_token', facebookUserAccessToken: null };
        }
        return null;
      }),
      update: jest.fn(async ({ data }) => {
        settingsObj = JSON.parse(data.settings);
        return companyRow();
      }),
    },
  };

  return {
    ...tx,
    $transaction: jest.fn(async (cb) => cb(tx)),
    getState: () => settingsObj.agencyData,
  };
}

describe('agencyAdsHubService', () => {
  test('normalizes and updates per-client adProfile across Meta/TikTok/Google/Snapchat', async () => {
    const prisma = makeMockPrisma([
      { id: 'cli_off', name: 'Noor Cosmetics', status: 'active', adAccountId: '123456789' },
    ]);

    const initial = await agencyAdsHub.getClientAdProfile({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_off',
      prisma,
    });
    expect(initial.mode).toBe('OFF_PLATFORM');
    expect(initial.platforms.meta.adAccountId).toBe('act_123456789');
    expect(initial.browserProfileId).toBe('client-cli_off');

    const updated = await agencyAdsHub.updateClientAdProfile({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_off',
      patch: {
        brand: { brandName: 'Noor', websiteUrl: 'https://noor.shop', dialect: 'egyptian' },
        platforms: {
          meta: { pageId: 'pg_99', pixelId: 'px_11' },
          tiktok: { advertiserId: 'tt_777' },
          google: { customerId: '123-456-7890' },
        },
        guardrails: { targetCpa: 120, targetRoas: 3.5, maxDailyBudget: 1500, maxBudgetChangePct: 20 },
      },
      prisma,
    });

    expect(updated.brand.websiteUrl).toBe('https://noor.shop');
    expect(updated.platforms.meta.adAccountId).toBe('act_123456789');
    expect(updated.platforms.tiktok.advertiserId).toBe('tt_777');
    expect(updated.platforms.google.customerId).toBe('123-456-7890');
    expect(updated.guardrails.maxDailyBudget).toBe(1500);
  });

  test('creates Off-Platform ad draft with UTM attribution, blocks over-cap budget, and publishes to Meta PAUSED', async () => {
    const prisma = makeMockPrisma([
      {
        id: 'cli_off',
        name: 'Noor Cosmetics',
        status: 'active',
        adAccountId: 'act_555000',
        adProfile: {
          brand: { brandName: 'Noor', websiteUrl: 'https://noor.shop/serum' },
          guardrails: { maxDailyBudget: 800, maxBudgetChangePct: 25 },
        },
      },
    ]);

    await expect(
      agencyAdsHub.createClientAdDraft({
        agencyCompanyId: 'agency_1',
        clientId: 'cli_off',
        platform: 'meta',
        campaignName: 'Serum Launch',
        dailyBudget: 1200,
        primaryText: 'سيروم طبيعي',
        headline: 'خصم 20%',
        prisma,
      }),
    ).rejects.toMatchObject({ code: 'MAX_DAILY_BUDGET_EXCEEDED' });

    const draft = await agencyAdsHub.createClientAdDraft({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_off',
      platform: 'meta',
      campaignName: 'Serum Launch',
      dailyBudget: 500,
      primaryText: 'سيروم طبيعي',
      headline: 'خصم 20%',
      destinationUrl: 'https://noor.shop/serum?product_id=42&variant=red',
      prisma,
    });
    expect(draft.status).toBe('DRAFT');
    expect(draft.destinationUrl).toContain('product_id=42');
    expect(draft.destinationUrl).toContain('variant=red');
    expect(draft.destinationUrl).toContain('utm_source=meta');

    // Rejects unsafe URL scheme
    await expect(
      agencyAdsHub.createClientAdDraft({
        agencyCompanyId: 'agency_1',
        clientId: 'cli_off',
        platform: 'meta',
        campaignName: 'Bad Url',
        dailyBudget: 200,
        destinationUrl: 'javascript:alert(1)',
        prisma,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Real FacebookAdsService.createCampaign returns `{ success: true, campaignId, data }`
    const createCampaign = jest.fn(async () => ({ success: true, campaignId: 'meta_camp_999', data: { id: 'meta_camp_999' } }));
    const pub = await agencyAdsHub.publishClientAdDraft({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_off',
      draftId: draft.id,
      userId: 'usr_1',
      prisma,
      metaServiceFactory: () => ({ createCampaign }),
    });

    expect(pub.success).toBe(true);
    expect(pub.draft.status).toBe('PUBLISHED');
    expect(pub.draft.externalIds.campaignId).toBe('meta_camp_999');
    expect(createCampaign).toHaveBeenCalledWith(expect.objectContaining({ status: 'PAUSED', specialAdCategories: [] }));
    expect(prisma.getState().copilotAuditLog).toHaveLength(1);
  });

  test('surfaces Meta API failures from createCampaign/updateCampaign instead of writing false audit logs', async () => {
    const prisma = makeMockPrisma([
      {
        id: 'cli_fail',
        name: 'Fail Store',
        status: 'active',
        adAccountId: 'act_999888',
        adProfile: { brand: { websiteUrl: 'https://fail.shop' }, guardrails: { maxDailyBudget: 1000 } },
      },
    ]);

    const draft = await agencyAdsHub.createClientAdDraft({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_fail',
      platform: 'meta',
      campaignName: 'Fail Test',
      dailyBudget: 300,
      prisma,
    });

    await expect(
      agencyAdsHub.publishClientAdDraft({
        agencyCompanyId: 'agency_1',
        clientId: 'cli_fail',
        draftId: draft.id,
        prisma,
        metaServiceFactory: () => ({
          createCampaign: async () => ({ success: false, error: 'Ad account disabled by Meta' }),
        }),
      }),
    ).rejects.toThrow(/Ad account disabled by Meta/);

    await expect(
      agencyAdsHub.executeClientAdAction({
        agencyCompanyId: 'agency_1',
        clientId: 'cli_fail',
        actionType: 'PAUSE',
        campaignId: 'camp_404',
        prisma,
        metaServiceFactory: () => ({
          updateCampaign: async () => ({ success: false, error: { error: { message: 'Missing ads_management permission' } } }),
        }),
      }),
    ).rejects.toThrow(/Missing ads_management permission/);

    expect(prisma.getState().copilotAuditLog).toHaveLength(0);
  });

  test('enforces ±25% spend guardrail on client ad actions and builds portfolio KILL/SCALE digest', async () => {
    const prisma = makeMockPrisma([
      {
        id: 'cli_scale',
        name: 'Swan Shoes',
        linkedCompanyId: 'linked_swan',
        adAccountId: 'act_111222',
        status: 'active',
        currentSpend: 1000,
        monthlyOrders: 15,
        monthlySales: 6000,
        targetRoas: 3.0,
      },
      {
        id: 'cli_kill',
        name: 'Zero Orders Co',
        adAccountId: 'act_333444',
        status: 'active',
        currentSpend: 800,
        monthlyOrders: 0,
        monthlySales: 0,
      },
    ]);

    const digest = await agencyAdsHub.buildPortfolioAdsDigest({ agencyCompanyId: 'agency_1', days: 7, prisma });
    expect(digest.totalClientsEvaluated).toBe(2);
    expect(digest.actions[0].clientId).toBe('cli_kill');
    expect(digest.actions[0].actionType).toBe('PAUSE');
    expect(digest.actions[1].clientId).toBe('cli_scale');
    expect(digest.actions[1].actionType).toBe('UPDATE_BUDGET');

    // +50% budget jump blocked without confirmation
    const blocked = await agencyAdsHub.executeClientAdAction({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_scale',
      actionType: 'UPDATE_BUDGET',
      campaignId: 'camp_1',
      currentDailyBudget: 400,
      newDailyBudget: 600,
      confirmedByAdmin: false,
      prisma,
    });
    expect(blocked.success).toBe(false);
    expect(blocked.blockedByGuard).toBe(true);
    expect(blocked.code).toBe('SPEND_GUARDRAIL_EXCEEDED');

    // +20% jump uses linked company's Meta token and succeeds
    let usedToken = null;
    const updateCampaign = jest.fn(async () => ({ success: true }));
    const ok = await agencyAdsHub.executeClientAdAction({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_scale',
      actionType: 'UPDATE_BUDGET',
      campaignId: 'camp_1',
      currentDailyBudget: 400,
      newDailyBudget: 480,
      prisma,
      metaServiceFactory: (tok) => {
        usedToken = tok;
        return { updateCampaign };
      },
    });
    expect(ok.success).toBe(true);
    expect(usedToken).toBe('linked_client_token');
    expect(updateCampaign).toHaveBeenCalledWith('camp_1', { daily_budget: 48000 });
  });

  test('esc_f1f5c3bfa9c9: hydrates client adProfile & portfolio digest from active partner Meta assets', async () => {
    const prisma = makeMockPrisma([
      {
        id: 'cli_partner_swan',
        name: 'Swan',
        status: 'active',
        linkedCompanyId: 'linked_swan',
        partnershipId: 'part_full_75e4',
        partnershipStatus: 'ACTIVE',
      },
    ]);
    const origFindUnique = prisma.company.findUnique;
    prisma.company.findUnique = jest.fn(async (args) => {
      if (args?.where?.id === 'agency_1') {
        const base = await origFindUnique(args);
        const parsed = JSON.parse(base.settings);
        parsed.agencyData.partnerships = [
          {
            id: 'part_full_75e4',
            status: 'ACTIVE',
            agencyCompanyId: 'agency_1',
            clientCompanyId: 'linked_swan',
            approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'NONE', hr: 'NONE' },
          },
        ];
        return { ...base, settings: JSON.stringify(parsed) };
      }
      if (args?.where?.id === 'linked_swan') {
        return {
          id: 'linked_swan',
          name: 'Swan',
          slug: 'swan',
          isActive: true,
          facebookAdsAccessToken: 'swan_partner_token',
          facebookUserAccessToken: null,
          settings: JSON.stringify({
            managedByAgency: {
              partnershipId: 'part_full_75e4',
              agencyCompanyId: 'agency_1',
              status: 'ACTIVE',
              approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'NONE', hr: 'NONE' },
            },
          }),
        };
      }
      return origFindUnique(args);
    });
    prisma.facebookAdAccount = {
      findMany: jest.fn().mockResolvedValue([
        { accountId: '1655883795917522', name: 'Swan-2', currency: 'EGP', accessToken: null },
      ]),
    };
    prisma.facebookPage = {
      findMany: jest.fn().mockResolvedValue([
        { pageId: 'pg_swan_22', pageName: 'Swan', instagramAccountId: 'ig_22' },
      ]),
    };
    prisma.storefrontSettings = {
      findFirst: jest.fn().mockResolvedValue({
        facebookPixelId: 'px_swan_22',
        facebookPixelConfigs: [{ pixelId: 'px_swan_22', isPrimary: true }],
      }),
    };
    prisma.facebookProductCatalog = {
      findFirst: jest.fn().mockResolvedValue({ facebookCatalogId: 'cat_swan_22' }),
    };

    const profile = await agencyAdsHub.getClientAdProfile({
      agencyCompanyId: 'agency_1',
      clientId: 'cli_partner_swan',
      prisma,
    });
    expect(profile.platforms.meta.adAccountId).toBe('act_1655883795917522');
    expect(profile.platforms.meta.pageId).toBe('pg_swan_22');
    expect(profile.platforms.meta.pixelId).toBe('px_swan_22');
    expect(profile.platforms.meta.catalogId).toBe('cat_swan_22');
    expect(profile.hasMetaToken).toBe(true);
    expect(profile.availableMetaAccounts).toHaveLength(1);
    expect(profile.partnership.adsLevel).toBe('MANAGE_SPEND');

    const digest = await agencyAdsHub.buildPortfolioAdsDigest({
      agencyCompanyId: 'agency_1',
      days: 7,
      prisma,
      metaServiceFactory: (tok, actId) => {
        expect(tok).toBe('swan_partner_token');
        expect(actId).toBe('act_1655883795917522');
        return {
          getCampaignInsightsSummary: async () => ({
            success: true,
            data: [
              {
                campaign_id: 'camp_swan_1',
                campaign_name: 'Boots Promo',
                spend: '750.5',
                actions: [{ action_type: 'purchase', value: '5' }],
                action_values: [{ action_type: 'purchase', value: '3500' }],
              },
            ],
          }),
        };
      },
    });
    expect(digest.clientSummaries[0].adAccountId).toBe('act_1655883795917522');
    expect(digest.clientSummaries[0].spend).toBe(750.5);
    expect(digest.clientSummaries[0].orders).toBe(5);
    expect(digest.clientSummaries[0].revenue).toBe(3500);
  });
});
