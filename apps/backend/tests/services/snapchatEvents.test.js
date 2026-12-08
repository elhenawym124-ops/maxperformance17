'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SETTINGS_SCHEMA_PATH = path.resolve(
  __dirname,
  '../../prisma/schema/settings.prisma',
);
const SNAPCHAT_SCHEMA_PATH = path.resolve(
  __dirname,
  '../../prisma/schema/snapchat.prisma',
);

const SNAP_STOREFRONT_FIELDS = [
  'snapPixelEnabled',
  'snapPixelId',
  'snapTrackPageView',
  'snapTrackViewContent',
  'snapTrackAddToCart',
  'snapTrackInitiateCheckout',
  'snapTrackPurchase',
  'snapTrackSearch',
  'snapTrackAddWishlist',
];

function extractStorefrontSettingsModelFields() {
  const content = fs.readFileSync(SETTINGS_SCHEMA_PATH, 'utf8');
  const match = content.match(/model\s+StorefrontSettings\s*\{([\s\S]*?)\n\}/);
  if (!match) {
    throw new Error('StorefrontSettings model not found in settings.prisma');
  }
  const fields = [];
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('@@')) {
      continue;
    }
    const fieldName = trimmed.split(/\s+/)[0];
    if (fieldName) {
      fields.push({ name: fieldName });
    }
  }
  return fields;
}

const modelFields = extractStorefrontSettingsModelFields();

let storedRow = null;
const mockCompany = {
  id: 'comp-snap-1',
  name: 'Snap Test Store',
  currency: 'EGP',
  slug: 'snap-test',
  customDomain: null,
  logo: null,
  settings: { description: 'Snap Store' },
  updatedAt: new Date('2026-12-08T00:00:00.000Z'),
};

const mockPrisma = {
  _runtimeDataModel: {
    models: {
      StorefrontSettings: {
        fields: modelFields,
      },
    },
  },
  company: {
    findUnique: jest.fn(),
  },
  storefrontSettings: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
  homepageTemplate: {
    findFirst: jest.fn(),
  },
  companyApp: {
    findMany: jest.fn(),
  },
  storePromotion: {
    findFirst: jest.fn(),
  },
  storefrontThemeCatalog: {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue({ id: 'modern-minimal' }),
    findUnique: jest.fn().mockResolvedValue({ id: 'modern-minimal' }),
  },
  snapPixelConfig: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
  safeQuery: async (fn) => fn(mockPrisma),
}));

jest.mock('../../services/tenantContext', () => ({
  run: (_id, fn) => fn(),
}));

jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(true),
  del: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../services/storefrontThemeCatalogService', () => ({
  DEFAULT_STOREFRONT_THEME_ID: 'modern-minimal',
  storefrontThemeCatalogService: {
    ensureThemeSelection: jest.fn().mockResolvedValue({ ok: true }),
    getDefaultThemeId: jest.fn().mockResolvedValue('modern-minimal'),
  },
}));

jest.mock('../../services/storefrontSettingsRevisionService', () => ({
  recordRevision: jest.fn().mockResolvedValue(null),
}));

jest.mock('../../services/kashierService', () => ({
  describeCompanyGateway: jest.fn().mockResolvedValue({
    mode: 'none',
    canUseCard: false,
  }),
  getCentralGatewaySettings: jest.fn().mockResolvedValue(null),
  evaluateCompanyGateway: jest.fn().mockReturnValue({ mode: 'none' }),
}));

jest.mock('../../services/storefrontAppUsageService', () => ({
  trackStorefrontAppUsage: jest.fn(),
}));

const SnapchatEventsService = require('../../services/snapchatEventsService');
const snapchatEventsManager = require('../../services/snapchat/snapchatEventsManager');
const snapchatEventsController = require('../../controller/snapchatEventsController');
const storefrontSettingsController = require('../../controller/storefrontSettingsController');
const publicStorefrontController = require('../../controller/publicStorefrontController');

const createResponse = () => {
  const res = {
    headers: {},
    set: jest.fn((key, value) => {
      res.headers[key] = value;
      return res;
    }),
    status: jest.fn(() => res),
    json: jest.fn(() => res),
  };
  return res;
};

describe('Snapchat Conversions API v2 & Storefront Settings (Part B)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    snapchatEventsManager.clearDedupCache();

    storedRow = {
      id: 'ss-snap-1',
      companyId: mockCompany.id,
      designTokens: { themeId: 'modern-minimal' },
      enabledPaymentMethods: '["cod"]',
      snapPixelEnabled: false,
      snapPixelId: null,
      snapTrackPageView: true,
      snapTrackViewContent: true,
      snapTrackAddToCart: true,
      snapTrackInitiateCheckout: true,
      snapTrackPurchase: true,
      snapTrackSearch: true,
      snapTrackAddWishlist: false,
    };

    mockPrisma.company.findUnique.mockResolvedValue(mockCompany);
    mockPrisma.homepageTemplate.findFirst.mockResolvedValue(null);
    mockPrisma.companyApp.findMany.mockResolvedValue([]);
    mockPrisma.storePromotion.findFirst.mockResolvedValue(null);

    mockPrisma.storefrontSettings.findUnique.mockImplementation(({ select }) => {
      if (!storedRow) return null;
      if (!select) return { ...storedRow };
      const picked = {};
      for (const key of Object.keys(select)) {
        if (select[key] && key in storedRow) {
          picked[key] = storedRow[key];
        }
      }
      return picked;
    });

    mockPrisma.storefrontSettings.upsert.mockImplementation(({ update, create }) => {
      if (!storedRow) {
        storedRow = { id: 'ss-snap-1', ...create };
      } else if (update && Object.keys(update).length > 0) {
        storedRow = { ...storedRow, ...update };
      }
      return { ...storedRow };
    });
  });

  test('Prisma schemas define all 9 Snap storefront columns and SnapPixelConfig model', () => {
    const names = new Set(modelFields.map((f) => f.name));
    for (const field of SNAP_STOREFRONT_FIELDS) {
      expect(names.has(field)).toBe(true);
    }

    const snapSchema = fs.readFileSync(SNAPCHAT_SCHEMA_PATH, 'utf8');
    expect(snapSchema).toContain('model SnapPixelConfig');
    expect(snapSchema).toContain('@@map("snap_pixel_configs")');
  });

  test('Snap CAPI v2 payload shape & Bearer auth header (mock transport, zero network)', async () => {
    const transportSpy = jest.fn().mockResolvedValue({ data: { status: 'SUCCESS' } });
    const service = new SnapchatEventsService(
      '67d34640-b7a4-42a8-b821-6434d70f08a4',
      'mock-snap-bearer-value',
      'TEST_TAG_01',
      null,
      transportSpy,
    );

    const result = await service.trackPurchase(
      {
        email: 'Buyer@Example.COM ',
        phone: '+20 100-123-4567',
        ip: '198.51.100.10',
        userAgent: 'MaxP-Test-UA',
        pageUrl: 'https://swfy.maxp.online/checkout/success',
      },
      {
        orderNumber: 'ORD-5501',
        currency: 'EGP',
        total: 450.5,
        items: [
          { productId: 'prod-1', quantity: 2, price: 200 },
          { productId: 'prod-2', quantity: 1, price: 50.5 },
        ],
      },
      'evt-order-5501',
    );

    expect(result.success).toBe(true);
    expect(transportSpy).toHaveBeenCalledTimes(1);

    const [url, payload, config] = transportSpy.mock.calls[0];
    expect(url).toBe('https://tr.snapchat.com/v2/conversion');
    expect(config.headers['Content-Type']).toBe('application/json');
    expect(config.headers.Authorization).toBe('Bearer mock-snap-bearer-value');

    const expectedEmailHash = crypto
      .createHash('sha256')
      .update('buyer@example.com')
      .digest('hex');
    const expectedPhoneHash = crypto
      .createHash('sha256')
      .update('201001234567')
      .digest('hex');

    expect(payload).toMatchObject({
      pixel_id: '67d34640-b7a4-42a8-b821-6434d70f08a4',
      event_type: 'PURCHASE',
      event_conversion_type: 'WEB',
      client_dedup_id: 'evt-order-5501',
      page_url: 'https://swfy.maxp.online/checkout/success',
      hashed_email: expectedEmailHash,
      hashed_phone_number: expectedPhoneHash,
      user_agent: 'MaxP-Test-UA',
      price: '450.50',
      currency: 'EGP',
      item_ids: ['prod-1', 'prod-2'],
      number_items: '3',
      transaction_id: 'ORD-5501',
      event_tag: 'TEST_TAG_01',
    });
    expect(typeof payload.timestamp).toBe('string');
    expect(payload.hashed_ip_address).toHaveLength(64);
  });

  test('Purchase dedup: sending twice with same event_id invokes transport exactly ONCE (Acceptance #3)', async () => {
    const transportSpy = jest.fn().mockResolvedValue({ data: { status: 'SUCCESS' } });

    mockPrisma.snapPixelConfig.findFirst.mockResolvedValue({
      id: 'snap-cfg-1',
      companyId: mockCompany.id,
      pixelId: '67d34640-b7a4-42a8-b821-6434d70f08a4',
      accessToken: 'mock-capi-secret',
      apiEndpoint: null,
      testEventCode: null,
      isActive: true,
      trackPurchase: true,
    });

    const userData = {
      email: 'customer@example.com',
      phone: '01001234567',
      ip: '198.51.100.22',
      userAgent: 'TestBrowser/1.0',
    };
    const order = {
      orderNumber: 'ORD-DEDUP-1',
      currency: 'EGP',
      total: 320,
      items: [{ productId: 'sku-a', quantity: 1, price: 320 }],
    };

    const first = await snapchatEventsManager.trackPurchaseForCompany(
      mockCompany.id,
      userData,
      order,
      'order-dedup-event-100',
      { transport: transportSpy },
    );
    const second = await snapchatEventsManager.trackPurchaseForCompany(
      mockCompany.id,
      userData,
      order,
      'order-dedup-event-100',
      { transport: transportSpy },
    );

    expect(first.success).toBe(true);
    expect(second).toMatchObject({
      success: true,
      skipped: true,
      deduplicated: true,
      reason: 'duplicate_event_id',
    });
    expect(transportSpy).toHaveBeenCalledTimes(1);

    // Distinct event_id for a different order must still be dispatched
    const third = await snapchatEventsManager.trackPurchaseForCompany(
      mockCompany.id,
      userData,
      { ...order, orderNumber: 'ORD-DEDUP-2' },
      'order-dedup-event-200',
      { transport: transportSpy },
    );
    expect(third.success).toBe(true);
    expect(transportSpy).toHaveBeenCalledTimes(2);
  });

  test('Controller sanitizes accessToken on create/list', async () => {
    mockPrisma.snapPixelConfig.create.mockResolvedValue({
      id: 'cfg-new-1',
      companyId: mockCompany.id,
      pixelId: 'snap-px-1',
      pixelName: 'Main',
      accessToken: 'never-expose-this',
      isActive: true,
    });

    const req = {
      user: { companyId: mockCompany.id },
      body: {
        pixelId: 'snap-px-1',
        pixelName: 'Main',
        accessToken: 'never-expose-this',
      },
    };
    const res = createResponse();
    await snapchatEventsController.createConfig(req, res);

    const out = res.json.mock.calls[0][0];
    expect(out.success).toBe(true);
    expect(out.data.accessToken).toBeUndefined();
    expect(out.data.hasAccessToken).toBe(true);
    expect(out.data.pixelId).toBe('snap-px-1');
  });

  test('Storefront settings Snap defaults + save/read round-trip (Acceptance #2)', async () => {
    // 1) Initial GET returns defaults (enabled=false, id='', 6 toggles=true, wishlist=false)
    const getDefaultsRes = createResponse();
    await storefrontSettingsController.getSettings(
      { user: { companyId: mockCompany.id } },
      getDefaultsRes,
    );

    expect(getDefaultsRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          snapPixelEnabled: false,
          snapPixelId: '',
          snapTrackPageView: true,
          snapTrackViewContent: true,
          snapTrackAddToCart: true,
          snapTrackInitiateCheckout: true,
          snapTrackPurchase: true,
          snapTrackSearch: true,
          snapTrackAddWishlist: false,
        }),
      }),
    );

    // 2) PUT updates Snap fields
    const putRes = createResponse();
    await storefrontSettingsController.updateSettings(
      {
        user: { companyId: mockCompany.id },
        body: {
          snapPixelEnabled: true,
          snapPixelId: '67d34640-b7a4-42a8-b821-6434d70f08a4',
          snapTrackPageView: true,
          snapTrackViewContent: false,
          snapTrackAddToCart: true,
          snapTrackInitiateCheckout: false,
          snapTrackPurchase: true,
          snapTrackSearch: true,
          snapTrackAddWishlist: true,
        },
      },
      putRes,
    );
    expect(putRes.json.mock.calls[0][0].success).toBe(true);

    // 3) Auth GET returns exact saved values
    const getAfterRes = createResponse();
    await storefrontSettingsController.getSettings(
      { user: { companyId: mockCompany.id } },
      getAfterRes,
    );
    expect(getAfterRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          snapPixelEnabled: true,
          snapPixelId: '67d34640-b7a4-42a8-b821-6434d70f08a4',
          snapTrackViewContent: false,
          snapTrackInitiateCheckout: false,
          snapTrackAddWishlist: true,
        }),
      }),
    );

    // 4) Public storefront settings returns exact saved values
    const pubRes = createResponse();
    await publicStorefrontController.getStorefrontSettings(
      { companyId: mockCompany.id, company: mockCompany },
      pubRes,
    );
    const pubSettings = pubRes.json.mock.calls[0][0].data.storefrontSettings;
    expect(pubSettings.snapPixelEnabled).toBe(true);
    expect(pubSettings.snapPixelId).toBe('67d34640-b7a4-42a8-b821-6434d70f08a4');
    expect(pubSettings.snapTrackViewContent).toBe(false);
    expect(pubSettings.snapTrackAddWishlist).toBe(true);
  });
});
