let mockPrisma;
let companyRow;
let settingsRow;
let revisions;
let revisionSeq;
let callOrder;
const mockExecuteWithRetry = jest.fn(async (operation) => operation());

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
  executeWithRetry: (...args) => mockExecuteWithRetry(...args),
}));
jest.mock('../../services/redisCacheService', () => ({ del: jest.fn(async () => 1) }));
jest.mock('../../controller/storefrontHtmlController', () => ({
  invalidateCompanyStorefrontHtmlCache: jest.fn(),
}));

const {
  storefrontThemeCatalogService,
} = require('../../services/storefrontThemeCatalogService');
const service = require('../../services/storefrontDesignService');
const rules = require('../../services/storefrontDesignRules');

const MANIFESTS = [
  { id: 'modern-minimal', name: 'Modern Minimal', description: 'قالب عام', sourceFile: 'modern-minimal.json', preview: { colors: [] }, pageStats: {} },
  { id: 'bold-fashion', name: 'Bold Fashion', description: 'قالب أزياء', sourceFile: 'bold-fashion.json', preview: { colors: [] }, pageStats: {} },
  { id: 'elegant-luxe', name: 'Elegant Luxe', description: 'قالب فخم', sourceFile: 'elegant-luxe.json', preview: { colors: [] }, pageStats: {} },
];

const APPS = {
  'modern-minimal': { id: 'app-mm', slug: 'modern-minimal', name: 'Modern Minimal', description: 'قالب عام', monthlyPrice: 0, yearlyPrice: 0, pricingModel: 'FREE', isActive: true, isPublic: true, trialDays: 0, features: { preview: { colors: [] } } },
  'bold-fashion': { id: 'app-bf', slug: 'bold-fashion', name: 'Bold Fashion', description: 'قالب أزياء', monthlyPrice: 500, yearlyPrice: 0, pricingModel: 'SUBSCRIPTION', isActive: true, isPublic: true, trialDays: 0, features: { preview: { colors: [] } } },
  'elegant-luxe': { id: 'app-el', slug: 'elegant-luxe', name: 'Elegant Luxe', description: 'قالب فخم', monthlyPrice: 0, yearlyPrice: 0, pricingModel: 'FREE', isActive: true, isPublic: true, trialDays: 0, features: { preview: { colors: [] } } },
};

const parseSettings = () => JSON.parse(companyRow.settings || '{}');

const buildPrisma = () => ({
  company: {
    findUnique: jest.fn(async ({ where }) =>
      where.id === companyRow.id ? { ...companyRow } : null),
    update: jest.fn(async ({ where, data }) => {
      if (where.id !== companyRow.id) throw new Error('cross-company update');
      callOrder.push('company.update');
      companyRow = { ...companyRow, settings: data.settings };
      return { ...companyRow };
    }),
  },
  storefrontSettings: {
    findUnique: jest.fn(async ({ where }) =>
      settingsRow && settingsRow.companyId === where.companyId
        ? { ...settingsRow, designTokens: JSON.parse(JSON.stringify(settingsRow.designTokens)) }
        : null),
    upsert: jest.fn(async ({ where, update, create }) => {
      callOrder.push('settings.upsert');
      if (settingsRow && settingsRow.companyId === where.companyId) {
        settingsRow = { ...settingsRow, ...update };
        return settingsRow;
      }
      settingsRow = { companyId: where.companyId, ...create };
      return settingsRow;
    }),
  },
  marketplaceApp: {
    findUnique: jest.fn(async ({ where }) => APPS[where.slug] || null),
    findMany: jest.fn(async ({ where }) => {
      const slugs = where?.slug?.in || Object.keys(APPS);
      return slugs.map((slug) => APPS[slug]).filter(Boolean);
    }),
    upsert: jest.fn(),
  },
  companyApp: {
    findUnique: jest.fn(async () => null),
    findMany: jest.fn(async () => []),
    create: jest.fn(),
    update: jest.fn(),
  },
  themeRelease: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) },
  user: { findMany: jest.fn(async () => []) },
  storefrontSettingsRevision: {
    findFirst: jest.fn(async ({ where, orderBy } = {}) => {
      let list = revisions.filter((r) => !where?.companyId || r.companyId === where.companyId);
      if (orderBy?.revisionNumber === 'desc') list.sort((a, b) => b.revisionNumber - a.revisionNumber);
      return list[0] || null;
    }),
    findMany: jest.fn(async ({ where, orderBy, skip, take } = {}) => {
      let list = revisions.filter((r) => !where?.companyId || r.companyId === where.companyId);
      if (where?.id?.in) list = list.filter((r) => where.id.in.includes(r.id));
      if (orderBy?.revisionNumber === 'desc') list.sort((a, b) => b.revisionNumber - a.revisionNumber);
      if (skip) list = list.slice(skip);
      if (take) list = list.slice(0, take);
      return list.map((r) => ({ ...r }));
    }),
    create: jest.fn(async ({ data }) => {
      callOrder.push('revision.create');
      const record = {
        id: `rev_${++revisionSeq}`,
        createdAt: new Date(),
        ...data,
      };
      revisions.push(record);
      return record;
    }),
    deleteMany: jest.fn(async ({ where }) => {
      const ids = new Set(where?.id?.in || []);
      const before = revisions.length;
      revisions = revisions.filter((r) => !ids.has(r.id));
      return { count: before - revisions.length };
    }),
  },
});

const expectDesignError = async (promise, status, code) => {
  let caught;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeTruthy();
  expect(caught.status).toBe(status);
  expect(caught.code).toBe(code);
  return caught;
};

describe('storefrontDesignService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    callOrder = [];
    revisionSeq = 0;
    revisions = [];
    companyRow = { id: 'cmp_1', name: 'Sofy', currency: 'EGP', settings: '{}' };
    settingsRow = { companyId: 'cmp_1', designTokens: { themeId: 'modern-minimal' } };
    mockPrisma = buildPrisma();

    jest.spyOn(storefrontThemeCatalogService, 'ensureCatalogSynced').mockResolvedValue(undefined);
    jest.spyOn(storefrontThemeCatalogService, 'syncCatalogForRead').mockResolvedValue(undefined);
    jest.spyOn(storefrontThemeCatalogService, 'loadCatalogManifests').mockResolvedValue(MANIFESTS);
    jest.spyOn(storefrontThemeCatalogService, 'purchaseThemeForCompany');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('merchant draft is never overwritten silently (409 DRAFT_EXISTS)', async () => {
    companyRow.settings = JSON.stringify({
      themeDraft: {
        themeId: 'modern-minimal',
        customTokens: { themeId: 'modern-minimal', colors: { primary: '0 0% 0%' } },
        startedAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    const error = await expectDesignError(
      service.updateDraft({ companyId: 'cmp_1', body: { colors: { background: '#ffffff' } } }),
      409,
      'DRAFT_EXISTS'
    );
    expect(error.themeId).toBe('modern-minimal');
    expect(error.updatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(parseSettings().themeDraft.themeId).toBe('modern-minimal');
    expect(parseSettings().themeDraft.source).toBeUndefined();
  });

  test('continue keeps merchant draft theme and base when explicitly requested', async () => {
    companyRow.settings = JSON.stringify({
      themeDraft: {
        themeId: 'elegant-luxe',
        customTokens: { themeId: 'elegant-luxe', colors: { primary: '0 0% 0%' } },
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    const result = await service.updateDraft({
      companyId: 'cmp_1',
      body: { onExistingDraft: 'continue', colors: { background: '#ffffff' } },
    });
    expect(result.draft.themeId).toBe('elegant-luxe');
    const draft = parseSettings().themeDraft;
    expect(draft.source).toBe('agent-on-merchant');
    expect(draft.baseHash).toBeTruthy();
    expect(draft.customTokens.colors.primary).toBe('0 0% 0%');
    expect(draft.customTokens.colors.background).toBe('0 0% 100%');

    // Continuing it does not make the merchant's work the agent's to throw away.
    await expectDesignError(service.deleteDraft({ companyId: 'cmp_1' }), 409, 'DRAFT_NOT_AGENT');
    await expectDesignError(
      service.updateDraft({ companyId: 'cmp_1', body: { themeId: 'modern-minimal' } }),
      409,
      'DRAFT_EXISTS'
    );
    expect(parseSettings().themeDraft.customTokens.colors.primary).toBe('0 0% 0%');
    await service.updateDraft({ companyId: 'cmp_1', body: { shape: { borderRadius: 8 } } });
    expect(parseSettings().themeDraft.source).toBe('agent-on-merchant');
  });

  test('a live edit made after the draft keeps blocking publish until the draft is replaced', async () => {
    await service.updateDraft({ companyId: 'cmp_1', body: { colors: { background: '#fefefe' } } });
    settingsRow.designTokens = { themeId: 'modern-minimal', announcement: 'merchant edit' };

    const resaved = await service.updateDraft({ companyId: 'cmp_1', body: { shape: { borderRadius: 8 } } });
    await expectDesignError(
      service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: resaved.draft.updatedAt }),
      409,
      'LIVE_CHANGED'
    );
    expect(settingsRow.designTokens.announcement).toBe('merchant edit');

    const replaced = await service.updateDraft({
      companyId: 'cmp_1',
      body: { onExistingDraft: 'replace', colors: { background: '#fefefe' } },
    });
    await service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: replaced.draft.updatedAt });
    expect(settingsRow.designTokens.announcement).toBe('merchant edit');
    expect(settingsRow.designTokens.colors.background).toBe('0 0% 99.61%');
  });

  test('draft save keeps live tokens untouched and preserves unknown merchant keys', async () => {
    settingsRow.designTokens = {
      themeId: 'modern-minimal',
      header: { logo: '/logo.png' },
      snapshots: [{ id: 's1' }],
      futureMerchantKey: { keep: true },
    };
    const liveBefore = JSON.stringify(settingsRow.designTokens);
    const result = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { background: '#fefefe' }, dryRun: false },
    });
    expect(result.draft.themeId).toBe('modern-minimal');
    expect(JSON.stringify(settingsRow.designTokens)).toBe(liveBefore);
    const draft = parseSettings().themeDraft;
    expect(draft.source).toBe('agent');
    expect(draft.baseHash).toBeTruthy();
    expect(draft.customTokens.header).toEqual({ logo: '/logo.png' });
    expect(draft.customTokens.snapshots).toEqual([{ id: 's1' }]);
    expect(draft.customTokens.futureMerchantKey).toEqual({ keep: true });
    expect(draft.customTokens.colors.background).toBe('0 0% 99.61%');
  });

  test('dryRun validates and returns diff without saving', async () => {
    const result = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { primary: '#336699' }, dryRun: true },
    });
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(result.draft.updatedAt).toBeNull();
    expect(result.changes.some((c) => c.label === 'colors.primary')).toBe(true);
    expect(result.editorPath).toContain('draft=1');
  });

  test('low contrast colour is rejected with Arabic errors and nothing saved', async () => {
    const error = await expectDesignError(
      service.updateDraft({
        companyId: 'cmp_1',
        body: { colors: { foreground: '#c8c8c8', background: '#ffffff' } },
      }),
      422,
      'DESIGN_INVALID'
    );
    expect(error.errors.some((msg) => msg.includes('تباين'))).toBe(true);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
    expect(parseSettings().themeDraft).toBeUndefined();
  });

  test('old invalid page content does not block a colour change', async () => {
    settingsRow.designTokens = {
      themeId: 'modern-minimal',
      pageOverrides: { home: { sections: [{ type: 'mystery-legacy-section' }] } },
    };
    const result = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { primary: '#123456' } },
    });
    expect(result.draft.updatedAt).toBeTruthy();
    const draft = parseSettings().themeDraft;
    expect(draft.customTokens.colors.primary).toBe(rules.parseColorInput('#123456').hsl);
    expect(draft.customTokens.pageOverrides.home.sections[0].type).toBe('mystery-legacy-section');
  });

  test('draft validation rejects unknown section/key, checkout page, javascript link and essential loss', async () => {
    const error = await expectDesignError(
      service.updateDraft({
        companyId: 'cmp_1',
        body: {
          sectionOps: [
            { op: 'add', page: 'home', type: 'unknown-section' },
            { op: 'add', page: 'home', type: 'hero-banner', settings: { nope: 'x' } },
            { op: 'remove', page: 'checkout', index: 0, expectType: 'checkout-form' },
            { op: 'add', page: 'home', type: 'hero-banner', settings: { ctaLink: 'javascript:alert(1)' } },
            { op: 'remove', page: 'shop', index: 2, expectType: 'product-grid' },
          ],
        },
      }),
      422,
      'DESIGN_INVALID'
    );
    expect(error.errors.join(' ')).toContain('إتمام الطلب');
    expect(error.errors.some((msg) => msg.includes('https://'))).toBe(true);
    expect(error.errors.some((msg) => msg.includes('الحقول المتاحة'))).toBe(true);
    expect(error.errors.some((msg) => msg.includes('أساسي'))).toBe(true);
    expect(mockPrisma.company.update).not.toHaveBeenCalled();
  });

  test('publish same theme: records previous revision first, writes tokens, clears draft', async () => {
    const liveTokens = {
      themeId: 'modern-minimal',
      merchantKey: { keep: true },
      colors: { background: '0 0% 100%' },
    };
    settingsRow.designTokens = JSON.parse(JSON.stringify(liveTokens));
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { background: '#f5f5f5' } },
    });
    callOrder = [];
    const published = await service.publishDraft({
      companyId: 'cmp_1',
      userId: 'user_1',
      draftUpdatedAt: draftResult.draft.updatedAt,
    });
    expect(published).toMatchObject({ published: true, themeId: 'modern-minimal' });
    expect(published.previousRevisionId).toBe('rev_1');
    expect(callOrder).toEqual(['revision.create', 'settings.upsert', 'revision.create', 'company.update']);
    expect(revisions[0].snapshot.designTokens).toEqual(liveTokens);
    expect(revisions[0].companyId).toBe('cmp_1');
    expect(revisions[1].note).toBe('store designer agent');
    expect(revisions[1].snapshot.designTokens.colors.background).toBe(rules.parseColorInput('#f5f5f5').hsl);
    expect(revisions[1].snapshot.designTokens.merchantKey).toEqual({ keep: true });
    expect(settingsRow.designTokens.merchantKey).toEqual({ keep: true });
    expect(settingsRow.designTokens.colors.background).toBe(rules.parseColorInput('#f5f5f5').hsl);
    expect(parseSettings().themeDraft).toBeUndefined();
  });

  test('LIVE_CHANGED blocks publish when merchant edited live store', async () => {
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { background: '#fafafa' } },
    });
    settingsRow.designTokens = { themeId: 'modern-minimal', header: { logo: '/new.png' } };
    await expectDesignError(
      service.publishDraft({
        companyId: 'cmp_1',
        draftUpdatedAt: draftResult.draft.updatedAt,
      }),
      409,
      'LIVE_CHANGED'
    );
    expect(revisions).toHaveLength(0);
    expect(settingsRow.designTokens.header).toEqual({ logo: '/new.png' });
  });

  test('DRAFT_CHANGED and DRAFT_NOT_AGENT block publish', async () => {
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { colors: { background: '#fafafa' } },
    });
    await expectDesignError(
      service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: 'wrong-time' }),
      409,
      'DRAFT_CHANGED'
    );
    const parsed = parseSettings();
    delete parsed.themeDraft.source;
    companyRow.settings = JSON.stringify(parsed);
    await expectDesignError(
      service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: draftResult.draft.updatedAt }),
      409,
      'DRAFT_NOT_AGENT'
    );
    await expectDesignError(
      service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: draftResult.draft.updatedAt }),
      409,
      'DRAFT_NOT_AGENT'
    );
  });

  test('NO_DRAFT and DELETE draft ownership rules', async () => {
    await expectDesignError(
      service.publishDraft({ companyId: 'cmp_1', draftUpdatedAt: 'x' }),
      404,
      'NO_DRAFT'
    );
    expect(await service.deleteDraft({ companyId: 'cmp_1' })).toEqual({ cleared: true });

    companyRow.settings = JSON.stringify({
      themeDraft: { themeId: 'modern-minimal', customTokens: {}, updatedAt: 't' },
    });
    await expectDesignError(service.deleteDraft({ companyId: 'cmp_1' }), 409, 'DRAFT_NOT_AGENT');

    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { onExistingDraft: 'replace', colors: { background: '#fafafa' } },
    });
    expect(draftResult.draft.updatedAt).toBeTruthy();
    expect(await service.deleteDraft({ companyId: 'cmp_1' })).toEqual({ cleared: true });
    expect(parseSettings().themeDraft).toBeUndefined();
  });

  test('paid theme can be drafted but publish returns 402 with price and never purchases', async () => {
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { themeId: 'bold-fashion' },
    });
    expect(draftResult.requiresPurchase).toBe(true);
    expect(draftResult.price).toBe(500);
    const error = await expectDesignError(
      service.publishDraft({
        companyId: 'cmp_1',
        draftUpdatedAt: draftResult.draft.updatedAt,
      }),
      402,
      'THEME_PURCHASE_REQUIRED'
    );
    expect(error.price).toBe(500);
    expect(storefrontThemeCatalogService.purchaseThemeForCompany).not.toHaveBeenCalled();
    expect(mockPrisma.companyApp.create).not.toHaveBeenCalled();
    expect(settingsRow.designTokens.themeId).toBe('modern-minimal');
  });

  test('publish theme switch applies theme, writes draft tokens and clears draft', async () => {
    const applySpy = jest.spyOn(storefrontThemeCatalogService, 'applyThemeForCompany').mockResolvedValue({
      settings: { designTokens: { themeId: 'elegant-luxe' } },
    });
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { themeId: 'elegant-luxe', colors: { primary: '#123456' } },
    });
    expect(draftResult.requiresPurchase).toBe(false);
    const published = await service.publishDraft({
      companyId: 'cmp_1',
      userId: 'user_1',
      draftUpdatedAt: draftResult.draft.updatedAt,
    });
    expect(published.themeId).toBe('elegant-luxe');
    expect(applySpy).toHaveBeenCalledWith('elegant-luxe', {
      companyId: 'cmp_1',
      resetPages: false,
      releaseId: '',
      presetId: '',
    });
    expect(settingsRow.designTokens.themeId).toBe('elegant-luxe');
    expect(settingsRow.designTokens.colors.primary).toBe(rules.parseColorInput('#123456').hsl);
    expect(parseSettings().themeDraft).toBeUndefined();
    expect(revisions.some((r) => r.note === 'store designer agent')).toBe(true);
  });

  test('rolls previous tokens back when token write fails after theme switch', async () => {
    const liveTokens = { themeId: 'modern-minimal', keep: 'yes' };
    settingsRow.designTokens = JSON.parse(JSON.stringify(liveTokens));
    jest.spyOn(storefrontThemeCatalogService, 'applyThemeForCompany').mockResolvedValue({});
    const draftResult = await service.updateDraft({
      companyId: 'cmp_1',
      body: { themeId: 'elegant-luxe' },
    });
    const realUpsert = mockPrisma.storefrontSettings.upsert.getMockImplementation();
    let writes = 0;
    mockPrisma.storefrontSettings.upsert.mockImplementation(async (args) => {
      writes += 1;
      if (writes === 1) throw new Error('disk full');
      return realUpsert(args);
    });
    await expectDesignError(
      service.publishDraft({
        companyId: 'cmp_1',
        draftUpdatedAt: draftResult.draft.updatedAt,
      }),
      500,
      'PUBLISH_FAILED'
    );
    expect(mockPrisma.storefrontSettings.upsert).toHaveBeenCalledTimes(2);
    expect(mockPrisma.storefrontSettings.upsert.mock.calls[1][0].update.designTokens).toEqual(liveTokens);
    expect(settingsRow.designTokens).toEqual(liveTokens);
    expect(revisions).toHaveLength(1);
  });

  test('GET design state returns effective hex colours, truncated sections and revisions', async () => {
    settingsRow.designTokens = {
      themeId: 'modern-minimal',
      colors: { background: '#ffffff' },
      pageOverrides: {
        home: {
          sections: [
            {
              type: 'hero-banner',
              variant: 'centered',
              settings: { title: 'ط'.repeat(260), highlights: [{ label: 'a', value: 'b' }] },
            },
          ],
        },
      },
    };
    for (let i = 0; i < 7; i += 1) {
      revisions.push({
        id: `rev_${i + 1}`,
        companyId: 'cmp_1',
        revisionNumber: i + 1,
        snapshot: {},
        createdAt: new Date(),
      });
    }
    const state = await service.getDesignState({ companyId: 'cmp_1', page: 'home' });
    expect(state.themeId).toBe('modern-minimal');
    expect(state.themeName).toBe('Modern Minimal');
    expect(state.colors.background).toBe('#ffffff');
    expect(state.colors.primary).toBe('#1a1a1a');
    expect(state.typography.headingFont).toContain('IBM Plex Sans Arabic');
    expect(state.shape.borderRadius).toBe('1rem');
    expect(Object.keys(state.pages)).toEqual(['home']);
    expect(state.pages.home.source).toBe('custom');
    expect(state.pages.home.sections[0]).toMatchObject({
      index: 0,
      type: 'hero-banner',
      label: 'البنر الرئيسي',
      variant: 'centered',
    });
    // One page comes whole so it can be edited; all pages together are shortened.
    expect(state.pages.home.sections[0].settings.title.length).toBe(260);
    expect(state.pages.home.sections[0].settings.highlights).toEqual([{ label: 'a', value: 'b' }]);
    expect(state.revisions).toHaveLength(5);
    expect(state.revisions[0].revisionNumber).toBe(7);
    expect(state.draft).toBeNull();

    const shopState = await service.getDesignState({ companyId: 'cmp_1' });
    expect(shopState.pages.home.sections[0].settings.title.length).toBe(200);
    expect(shopState.pages.home.sections[0].settings.highlights).toBe('[1 items]');
    expect(shopState.pages.shop.source).toBe('theme');
    expect(shopState.pages.shop.sections.some((s) => s.type === 'product-grid')).toBe(true);
  });

  test('view=draft returns draft tokens and draft metadata', async () => {
    settingsRow.designTokens = { themeId: 'modern-minimal', colors: { background: '#f0f0f0' } };
    await service.updateDraft({ companyId: 'cmp_1', body: { colors: { background: '#ffffff' } } });
    const state = await service.getDesignState({ companyId: 'cmp_1', view: 'draft', page: 'home' });
    expect(state.colors.background).toBe('#ffffff');
    expect(state.draft).toMatchObject({ themeId: 'modern-minimal', source: 'agent' });
    expect(state.draft.updatedAt).toBeTruthy();
  });

  test('searchThemes: Arabic-tolerant search, ranking, free filter and limit cap', async () => {
    const items = [
      { themeId: 'a', name: 'قالب ملابس', description: 'أزياء راقية', highlights: [], preview: { colors: ['24 26% 16%'] }, monthlyPrice: 0, currency: 'EGP', pricingModel: 'FREE', isActive: true, isPublic: true, isCurrentTheme: false, isOwned: false, requiresPurchase: false },
      { themeId: 'b', name: 'قالب', description: 'هدايا', highlights: ['عروض'], preview: { colors: [] }, monthlyPrice: 0, currency: 'EGP', pricingModel: 'FREE', isActive: true, isPublic: true, isCurrentTheme: true, isOwned: false, requiresPurchase: false },
      { themeId: 'c', name: 'بوتيك الأناقة', description: 'أزياء', highlights: [], preview: { colors: ['#112233'] }, monthlyPrice: 500, currency: 'EGP', pricingModel: 'ONE_TIME', isActive: true, isPublic: true, isCurrentTheme: false, isOwned: false, requiresPurchase: true },
    ];
    jest.spyOn(storefrontThemeCatalogService, 'getCompanyCatalog').mockResolvedValue(items);
    const ranked = await service.searchThemes({ companyId: 'cmp_1', query: 'قالب ازياء' });
    expect(ranked[0].themeId).toBe('a');
    expect(ranked.map((i) => i.themeId)).toContain('b');
    expect(ranked[0].colors).toEqual(['#33271e']);
    expect(ranked[1].isCurrent).toBe(true);

    const arabicVariant = await service.searchThemes({ companyId: 'cmp_1', query: 'الاناقه' });
    expect(arabicVariant.map((i) => i.themeId)).toEqual(['c']);

    const freeOnly = await service.searchThemes({ companyId: 'cmp_1', free: 'true' });
    expect(freeOnly.every((i) => i.price === 0)).toBe(true);
    expect(freeOnly.some((i) => i.themeId === 'c')).toBe(false);

    const many = Array.from({ length: 20 }, (_, i) => ({ ...items[0], themeId: `t${i}` }));
    jest.spyOn(storefrontThemeCatalogService, 'getCompanyCatalog').mockResolvedValue(many);
    expect(await service.searchThemes({ companyId: 'cmp_1', limit: 99 })).toHaveLength(15);
  });

  test('listSections filters by page and returns full entry by type', () => {
    const homeSections = service.listSections({ page: 'home' });
    const types = homeSections.map((s) => s.type);
    expect(types).toContain('hero-banner');
    expect(types).not.toContain('product-info');
    expect(homeSections.find((s) => s.type === 'hero-banner').variantCount).toBeGreaterThan(0);

    const full = service.listSections({ type: 'hero-banner' });
    expect(full.type).toBe('hero-banner');
    expect(Array.isArray(full.fields)).toBe(true);
    expect(full.fields.find((f) => f.key === 'ctaLink').type).toBe('url');
    expect(full.pages).toEqual([]);

    expect(() => service.listSections({ type: 'nope' })).toThrow(/غير موجود/);
    expect(() => service.listSections({ page: 'checkout' })).toThrow(/غير صالحة/);
  });

  test('theme switch clean start keeps merchant keys and drops page overrides via normalizeThemeDesignTokens', async () => {
    settingsRow.designTokens = {
      themeId: 'modern-minimal',
      merchantHeader: { logo: 'x' },
      pageOverrides: { home: { sections: [{ type: 'heading' }] } },
      typography: { fontFamily: 'Cairo' },
      colors: { primary: '#000000' },
    };
    const result = await service.updateDraft({
      companyId: 'cmp_1',
      body: { themeId: 'elegant-luxe' },
    });
    const draft = parseSettings().themeDraft;
    expect(draft.themeId).toBe('elegant-luxe');
    expect(draft.customTokens.merchantHeader).toEqual({ logo: 'x' });
    expect(draft.customTokens.pageOverrides).toBeUndefined();
    const lexTheme = await service.resolveThemeDefinition('elegant-luxe');
    expect(draft.customTokens.colors.primary).toBe(rules.formatHsl(rules.parseHslTriplet(lexTheme.theme.tokens.colors.primary)));
    expect(result.changes.some((c) => c.label === 'themeId' && c.after === 'elegant-luxe')).toBe(true);
  });

  test('a store with its sections saved under `pages` is edited from those sections', async () => {
    const sections = [{ type: 'promo-strip' }, { type: 'hero-banner', settings: { title: 'قديم' } }];
    settingsRow = { companyId: 'cmp_1', designTokens: { themeId: 'modern-minimal', pages: { home: { sections } } } };

    const state = await service.getDesignState({ companyId: 'cmp_1', page: 'home' });
    expect(state.pages.home.sections.map((s) => s.type)).toEqual(['promo-strip', 'hero-banner']);

    await service.updateDraft({
      companyId: 'cmp_1',
      body: { sectionOps: [{ op: 'remove', page: 'home', index: 0, expectType: 'promo-strip' }] },
    });
    const { customTokens } = parseSettings().themeDraft;
    expect(customTokens.pageOverrides.home.sections).toHaveLength(1);
    expect(customTokens.pages.home.sections).toHaveLength(1);
    expect(settingsRow.designTokens.pages.home.sections).toHaveLength(2);
  });

  test('a theme kept in the database is read at the version the store uses, and a switch to it keeps its release', async () => {
    const release = (id, type) => ({ id, slug: 'db-theme', status: 'PUBLISHED', themeJson: { id: 'db-theme', name: 'DB', tokens: {}, pages: { home: { sections: [{ type }] } } } });
    const releases = { rel_old: release('rel_old', 'promo-strip'), rel_new: release('rel_new', 'hero-banner') };
    mockPrisma.themeRelease.findFirst.mockImplementation(async ({ where }) => releases[where.id] || null);
    storefrontThemeCatalogService.loadCatalogManifests.mockResolvedValue([
      ...MANIFESTS,
      { id: 'db-theme', releaseId: 'rel_new', name: 'DB', description: 'x', preview: { colors: [] }, pageStats: {} },
    ]);

    await service.updateDraft({ companyId: 'cmp_1', body: { themeId: 'db-theme' } });
    expect(parseSettings().themeDraft.customTokens.themeReleaseId).toBe('rel_new');

    settingsRow = { companyId: 'cmp_1', designTokens: { themeId: 'db-theme', themeReleaseId: 'rel_old' } };
    const state = await service.getDesignState({ companyId: 'cmp_1', view: 'live', page: 'home' });
    expect(state.pages.home.sections.map((s) => s.type)).toEqual(['promo-strip']);
  });
});
