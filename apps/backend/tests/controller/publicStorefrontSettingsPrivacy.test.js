'use strict';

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

const mockPrisma = {
  _runtimeDataModel: {
    models: {
      StorefrontSettings: {
        fields: [
          { name: 'supportedLanguages' },
          { name: 'designTokens' },
          { name: 'enabledPaymentMethods' },
        ],
      },
    },
  },
  homepageTemplate: {
    findFirst: jest.fn(),
  },
  company: {
    findUnique: jest.fn(),
  },
  storefrontSettings: {
    findUnique: jest.fn(),
  },
  companyApp: {
    findMany: jest.fn(),
  },
  storePromotion: {
    findFirst: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClientAsync: jest.fn(async () => mockPrisma),
  safeQuery: jest.fn(async (fn) => fn(mockPrisma)),
}));

jest.mock('../../services/redisCacheService', () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../services/storefrontThemeCatalogService', () => ({
  storefrontThemeCatalogService: {
    getDefaultThemeId: jest.fn().mockResolvedValue('modern-minimal'),
  },
}));

jest.mock('../../services/storefrontAppUsageService', () => ({
  trackStorefrontAppUsage: jest.fn(),
}));

const {
  getStorefrontSettings,
  pickPublicCompanySettings,
  PUBLIC_COMPANY_SETTINGS_ALLOWLIST,
} = require('../../controller/publicStorefrontController');

describe('publicStorefrontController — STOREFRONT-SETTINGS-LEAK-1 privacy allowlist', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.homepageTemplate.findFirst.mockResolvedValue(null);
    mockPrisma.storefrontSettings.findUnique.mockResolvedValue(null);
    mockPrisma.companyApp.findMany.mockResolvedValue([]);
    mockPrisma.storePromotion.findFirst.mockResolvedValue(null);
  });

  const buildBaseCompany = (settings) => ({
    id: 'comp-privacy-1',
    name: 'Test Brand',
    slug: 'test-brand',
    customDomain: null,
    logo: 'https://cdn.example.com/logo.png',
    currency: 'EGP',
    settings,
    updatedAt: new Date('2026-12-05T00:00:00.000Z'),
  });

  test('strips all internal/operational settings keys from public response', async () => {
    mockPrisma.company.findUnique.mockResolvedValue(
      buildBaseCompany({
        description: 'Official storefront',
        currency: 'EGP',
        agencyData: { clients: [{ name: 'Client A', phone: '01000000000' }] },
        hrPayrollPolicy: { latePenalty: 50 },
        sidebarSettings: { collapsed: true },
        onboarding: { completed: true },
        funnelAnalytics: { enabled: true },
        duplicateSettingsUpdatedBy: 'user-1',
        duplicateOrderSettings: { windowHours: 24 },
        duplicateSettingsUpdatedAt: '2026-01-01T00:00:00Z',
        educationSettings: { enabled: false },
        statusAlerts: { pending: 3 },
        turboAutomationEnabled: true,
        turboStatusMapping: { pending: 'NEW' },
        turboAiAreaResolverEnabled: true,
        turboAiAreaResolverOnCreate: false,
        shippingClassFees: { cairo: 50 },
        shippingClassMode: 'flat',
        shippingClasses: ['standard'],
        shipping_followup: { enabled: true },
        aiToolsEnabled: true,
        whatsappBirthdayAutomation: { enabled: true },
      }),
    );

    const req = { companyId: 'comp-privacy-1' };
    const res = createResponse();

    await getStorefrontSettings(req, res);

    expect(res.json).toHaveBeenCalledTimes(1);
    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);

    const returnedSettings = payload.data.company.settings;
    expect(returnedSettings).toEqual({
      description: 'Official storefront',
      currency: 'EGP',
    });

    const forbiddenKeys = [
      'agencyData',
      'hrPayrollPolicy',
      'sidebarSettings',
      'onboarding',
      'funnelAnalytics',
      'duplicateSettingsUpdatedBy',
      'duplicateOrderSettings',
      'duplicateSettingsUpdatedAt',
      'educationSettings',
      'statusAlerts',
      'turboAutomationEnabled',
      'turboStatusMapping',
      'turboAiAreaResolverEnabled',
      'turboAiAreaResolverOnCreate',
      'shippingClassFees',
      'shippingClassMode',
      'shippingClasses',
      'shipping_followup',
      'aiToolsEnabled',
      'whatsappBirthdayAutomation',
    ];
    for (const key of forbiddenKeys) {
      expect(returnedSettings).not.toHaveProperty(key);
    }

    // Storefront description derived internally via parseCompanySettings stays intact
    expect(payload.data.storefrontSettings.description).toBe('Official storefront');
    expect(payload.data.company.storePromotion).toBeNull();
  });

  test('preserves all 10 allowlisted public display keys', async () => {
    const publicDisplaySettings = {
      description: 'Store description',
      currency: 'EGP',
      language: 'ar',
      timezone: 'Africa/Cairo',
      currencySymbol: 'ج.م',
      dateFormat: 'DD/MM/YYYY',
      numberFormat: 'ar-EG',
      whatsappNumber: '+201000000000',
      supportEmail: 'support@brand.example',
      email: 'info@brand.example',
    };

    mockPrisma.company.findUnique.mockResolvedValue(
      buildBaseCompany({
        ...publicDisplaySettings,
        hrPayrollPolicy: { secretRule: true },
        sidebarSettings: { pinned: ['orders'] },
      }),
    );

    const req = { companyId: 'comp-privacy-1' };
    const res = createResponse();

    await getStorefrontSettings(req, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.data.company.settings).toEqual(publicDisplaySettings);
    expect(Object.keys(payload.data.company.settings).sort()).toEqual(
      [...PUBLIC_COMPANY_SETTINGS_ALLOWLIST].sort(),
    );
  });

  test('handles null, undefined, JSON string, malformed string, and object settings safely without throwing', async () => {
    expect(pickPublicCompanySettings(null)).toEqual({});
    expect(pickPublicCompanySettings(undefined)).toEqual({});
    expect(pickPublicCompanySettings('')).toEqual({});
    expect(pickPublicCompanySettings('{invalid-json')).toEqual({});
    expect(pickPublicCompanySettings(['not', 'an', 'object'])).toEqual({});

    expect(
      pickPublicCompanySettings(
        JSON.stringify({
          currency: 'SAR',
          language: 'ar',
          onboarding: { step: 2 },
          statusAlerts: { enabled: true },
        }),
      ),
    ).toEqual({
      currency: 'SAR',
      language: 'ar',
    });

    // End-to-end with null settings in DB
    mockPrisma.company.findUnique.mockResolvedValue(buildBaseCompany(null));
    const resNull = createResponse();
    await getStorefrontSettings({ companyId: 'comp-privacy-1' }, resNull);
    expect(resNull.json.mock.calls[0][0].data.company.settings).toEqual({});

    // End-to-end with JSON string settings in DB
    mockPrisma.company.findUnique.mockResolvedValue(
      buildBaseCompany(
        JSON.stringify({
          description: 'Stringified description',
          timezone: 'Africa/Cairo',
          agencyData: { clients: [{ email: 'private@client.example' }] },
        }),
      ),
    );
    const resString = createResponse();
    await getStorefrontSettings({ companyId: 'comp-privacy-1' }, resString);
    expect(resString.json.mock.calls[0][0].data.company.settings).toEqual({
      description: 'Stringified description',
      timezone: 'Africa/Cairo',
    });
    expect(resString.json.mock.calls[0][0].data.storefrontSettings.description).toBe(
      'Stringified description',
    );
  });

  test('never leaks agencyData or agencyData.clients anywhere in the serialized response', async () => {
    mockPrisma.company.findUnique.mockResolvedValue(
      buildBaseCompany({
        description: 'Agency Store',
        currency: 'EGP',
        agencyData: {
          clients: [
            {
              id: 'client-1',
              name: 'Confidential Client',
              phone: '01999999999',
              email: 'confidential@client.example',
              notes: 'private-agency-note-xyz',
              feePerItem: 15,
              feePerOrder: 40,
              monthlyRetainer: 5000,
              monthlySpend: 25000,
              assignedLead: 'manager@agency.example',
            },
          ],
        },
      }),
    );

    const req = { companyId: 'comp-privacy-1' };
    const res = createResponse();

    await getStorefrontSettings(req, res);

    const payload = res.json.mock.calls[0][0];
    const serialized = JSON.stringify(payload);

    expect(payload.data.company.settings.agencyData).toBeUndefined();
    expect(serialized).not.toContain('agencyData');
    expect(serialized).not.toContain('Confidential Client');
    expect(serialized).not.toContain('01999999999');
    expect(serialized).not.toContain('confidential@client.example');
    expect(serialized).not.toContain('private-agency-note-xyz');
    expect(serialized).not.toContain('monthlyRetainer');
    expect(serialized).not.toContain('assignedLead');
  });
});
