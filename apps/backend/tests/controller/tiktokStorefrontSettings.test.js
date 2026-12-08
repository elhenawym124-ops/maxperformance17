'use strict';

const fs = require('fs');
const path = require('path');

const SETTINGS_SCHEMA_PATH = path.resolve(
  __dirname,
  '../../prisma/schema/settings.prisma',
);

const TIKTOK_STOREFRONT_FIELDS = [
  'tiktokPixelEnabled',
  'tiktokPixelId',
  'tiktokTrackPageView',
  'tiktokTrackViewContent',
  'tiktokTrackAddToCart',
  'tiktokTrackInitiateCheckout',
  'tiktokTrackPurchase',
  'tiktokTrackSearch',
  'tiktokTrackAddToWishlist',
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

let storedRow = null;
const modelFields = extractStorefrontSettingsModelFields();

const mockCompany = {
  id: 'comp-tt-1',
  name: 'TikTok Test Store',
  currency: 'EGP',
  slug: 'tiktok-test',
  customDomain: null,
  logo: null,
  settings: { description: 'Store' },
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

const storefrontSettingsController = require('../../controller/storefrontSettingsController');
const publicStorefrontController = require('../../controller/publicStorefrontController');

describe('TikTok Pixel Storefront Settings persistence & public delivery (Acceptance #3-b)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storedRow = {
      id: 'ss-tt-1',
      companyId: mockCompany.id,
      designTokens: { themeId: 'modern-minimal' },
      enabledPaymentMethods: '["cod"]',
      tiktokPixelEnabled: false,
      tiktokPixelId: null,
      tiktokTrackPageView: true,
      tiktokTrackViewContent: true,
      tiktokTrackAddToCart: true,
      tiktokTrackInitiateCheckout: true,
      tiktokTrackPurchase: true,
      tiktokTrackSearch: true,
      tiktokTrackAddToWishlist: false,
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
        storedRow = { id: 'ss-tt-1', ...create };
      } else if (update && Object.keys(update).length > 0) {
        storedRow = { ...storedRow, ...update };
      }
      return { ...storedRow };
    });
  });

  test('Prisma StorefrontSettings model defines all 9 TikTok Pixel columns', () => {
    const names = new Set(modelFields.map((f) => f.name));
    for (const field of TIKTOK_STOREFRONT_FIELDS) {
      expect(names.has(field)).toBe(true);
    }
  });

  test('PUT /storefront-settings persists TikTok Pixel fields -> GET auth & GET public return saved values', async () => {
    const putReq = {
      user: { companyId: mockCompany.id },
      body: {
        tiktokPixelEnabled: true,
        tiktokPixelId: 'C0TESTPIXEL99',
        tiktokTrackPageView: true,
        tiktokTrackViewContent: false,
        tiktokTrackAddToCart: true,
        tiktokTrackInitiateCheckout: true,
        tiktokTrackPurchase: true,
        tiktokTrackSearch: false,
        tiktokTrackAddToWishlist: true,
      },
    };
    const putRes = createResponse();
    await storefrontSettingsController.updateSettings(putReq, putRes);

    expect(putRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          tiktokPixelEnabled: true,
          tiktokPixelId: 'C0TESTPIXEL99',
          tiktokTrackViewContent: false,
          tiktokTrackSearch: false,
          tiktokTrackAddToWishlist: true,
        }),
      }),
    );

    const getReq = { user: { companyId: mockCompany.id } };
    const getRes = createResponse();
    await storefrontSettingsController.getSettings(getReq, getRes);

    expect(getRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          tiktokPixelEnabled: true,
          tiktokPixelId: 'C0TESTPIXEL99',
          tiktokTrackViewContent: false,
          tiktokTrackAddToWishlist: true,
        }),
      }),
    );

    const pubReq = { companyId: mockCompany.id, company: mockCompany };
    const pubRes = createResponse();
    await publicStorefrontController.getStorefrontSettings(pubReq, pubRes);

    const pubPayload = pubRes.json.mock.calls[0][0];
    expect(pubPayload.success).toBe(true);
    expect(pubPayload.data.storefrontSettings.tiktokPixelEnabled).toBe(true);
    expect(pubPayload.data.storefrontSettings.tiktokPixelId).toBe('C0TESTPIXEL99');
    expect(pubPayload.data.storefrontSettings.tiktokTrackViewContent).toBe(false);
    expect(pubPayload.data.storefrontSettings.tiktokTrackAddToWishlist).toBe(true);
  });
});
