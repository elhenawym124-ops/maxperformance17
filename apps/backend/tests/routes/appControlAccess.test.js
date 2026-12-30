const express = require('express');
const request = require('supertest');

const mockPrisma = { companyApp: { findFirst: jest.fn() }, userCompany: { findUnique: jest.fn() } };
let mockUser;
const mockHandlers = () => new Proxy({}, { get: (_, name) => (name === '__esModule' ? undefined : (req, res) => res.json({ reached: name })) });
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../utils/verifyToken', () => {
  const { hasPermission } = jest.requireActual('../../services/permissionService');
  return {
    authenticateToken: (req, res, next) => { req.user = mockUser; next(); },
    optionalAuth: (req, res, next) => next(),
    requireCompanyAccess: (req, res, next) => next(),
    requireRole: (roles, permission) => (req, res, next) =>
      req.user.role === 'SUPER_ADMIN' || roles.includes(req.user.role) || hasPermission(req.user.userPermissions, permission)
        ? next() : res.status(403).json({ code: 'INSUFFICIENT_PERMISSIONS' }),
  };
});
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (req, res, next) => next() }));
jest.mock('../../middleware/rateLimiter', () => ({ createRateLimiter: () => (req, res, next) => next() }));
jest.mock('../../middleware/subdomainMiddleware', () => ({ extractSubdomainMiddleware: (req, res, next) => next() }));
jest.mock('../../controller/marketplaceController', () => mockHandlers());
jest.mock('../../controller/storefrontThemeCatalogController', () => mockHandlers());
jest.mock('../../controller/themeMarketplaceController', () => mockHandlers());
jest.mock('../../controller/companyAppsController', () => mockHandlers());
jest.mock('../../controller/storefrontSettingsController', () => mockHandlers());
jest.mock('../../controller/postPurchaseOfferController', () => mockHandlers());
jest.mock('../../controller/promotionSettingsController', () => mockHandlers());
jest.mock('../../controller/tiktokEventsController', () => mockHandlers());
jest.mock('../../controller/snapchatEventsController', () => mockHandlers());

const app = express();
app.use(express.json());
app.use('/marketplace', require('../../routes/marketplaceRoutes'));
app.use('/my-apps', require('../../routes/companyAppsRoutes'));
app.use('/storefront-settings', require('../../routes/storefrontSettingsRoutes'));
app.use('/post-purchase-offer', require('../../routes/postPurchaseOfferRoutes'));
app.use('/promotion-settings', require('../../routes/promotionSettingsRoutes'));
app.use('/tiktok', require('../../routes/tiktokEventsRoutes'));
app.use('/snapchat', require('../../routes/snapchatEventsRoutes'));

const as = (role, ...userPermissions) => { mockUser = { id: 'u1', companyId: 'c1', role, userPermissions }; };
const call = async (route, body = {}) => {
  const [method, path] = route.split(' ');
  return (await request(app)[method.toLowerCase()](path).send(body)).status;
};

const APPS = [
  'POST /marketplace/apps/x/install', 'POST /marketplace/apps/x/uninstall',
  'POST /marketplace/bundles/x/subscribe', 'POST /marketplace/bundles/x/checkout', 'POST /marketplace/themes/t/purchase',
  'PUT /my-apps/a/settings', 'POST /my-apps/a/upgrade', 'DELETE /my-apps/a',
  'POST /storefront-settings/theme-catalog/t/purchase', 'POST /storefront-settings/platform-gateway/request',
  'DELETE /storefront-settings/platform-gateway/request',
  'POST /storefront-settings/revisions/r/restore',
];
const DESIGN = [
  'POST /marketplace/themes/t/draft', 'DELETE /marketplace/themes/draft', 'POST /marketplace/themes/t/apply',
  'POST /storefront-settings/theme-catalog/t/draft', 'DELETE /storefront-settings/theme-catalog/draft',
  'POST /storefront-settings/theme-catalog/t/activate',
];
const OFFERS = ['PUT /post-purchase-offer', 'POST /promotion-settings', 'PUT /promotion-settings', 'POST /promotion-settings/reset'];

const TRACKING = [
  ...['pixels', 'pixels/1/test', 'create-pixel', 'test-facebook-pixel', 'test-facebook-capi', 'send-test-event', 'check-token-permissions']
    .map((path) => `POST /storefront-settings/${path}`),
  'PUT /storefront-settings/pixels/1', 'DELETE /storefront-settings/pixels/1',
  ...['tiktok', 'snapchat'].flatMap((name) => [`POST /${name}/configs`, `PATCH /${name}/configs/1`, `DELETE /${name}/configs/1`, `POST /${name}/configs/1/test`]),
];

beforeEach(() => mockPrisma.companyApp.findFirst.mockReset().mockResolvedValue(null));

describe.each(APPS)('%s', (route) => {
  it('is for the owner, the admin, the agents and roles granted the settings', async () => {
    for (const role of ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'AI_SERVICE']) { as(role); expect(await call(route)).toBe(200); }
    as('custom', 'settings.manage'); expect(await call(route)).toBe(200);
    for (const role of ['MANAGER', 'AGENT', 'custom']) { as(role, 'settings.view', 'storefront.theme'); expect(await call(route)).toBe(403); }
  });
});

describe.each(DESIGN)('%s', (route) => {
  it('also takes the theme permission', async () => {
    as('OWNER'); expect(await call(route)).toBe(200);
    as('designer', 'storefront.theme'); expect(await call(route)).toBe(200);
    as('AGENT', 'products.view'); expect(await call(route)).toBe(403);
  });
});

describe.each(OFFERS)('%s', (route) => {
  it('follows the coupons', async () => {
    as('MANAGER'); expect(await call(route)).toBe(200);
    as('marketer', 'marketing.coupons'); expect(await call(route)).toBe(200);
    as('AGENT', 'products.view'); expect(await call(route)).toBe(403);
  });
});

describe.each(TRACKING)('%s', (route) => {
  it('is for management and the marketing team', async () => {
    for (const role of ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'AI_SERVICE']) { as(role); expect(await call(route)).toBe(200); }
    for (const permission of ['marketing.campaigns', 'facebook.ads', 'settings.manage']) { as('custom', permission); expect(await call(route)).toBe(200); }
    as('AGENT', 'products.view', 'settings.view', 'storefront.theme'); expect(await call(route)).toBe(403);
  });
});

it('lets the courier fleet settings follow their own permission, for that app only', async () => {
  as('dispatcher', 'courier.settings.manage');
  expect(await call('PUT /my-apps/a/settings')).toBe(403);
  mockPrisma.companyApp.findFirst.mockResolvedValue({ id: 'a' });
  expect(await call('PUT /my-apps/a/settings')).toBe(200);
  expect(mockPrisma.companyApp.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { id: 'a', companyId: 'c1', app: { slug: { in: ['internal-courier-fleet'] } } },
  }));
});

describe('PUT /storefront-settings', () => {
  const save = (body) => call('PUT /storefront-settings', body);

  it('keeps payment for those who manage the settings', async () => {
    as('designer', 'storefront.theme');
    expect(await save({ designTokens: {} })).toBe(200);
    for (const key of ['walletPaymentSettings', 'enabledPaymentMethods', 'paymentGatewayConfig']) {
      expect(await save({ designTokens: {}, [key]: {} })).toBe(403);
    }
    as('AGENT'); expect(await save({ themeId: 'x' })).toBe(403); expect(await save({})).toBe(403);
    as('OWNER'); expect(await save({ walletPaymentSettings: {} })).toBe(200);
  });

  it('leaves the ads pages saving their tracking ids', async () => {
    as('buyer', 'marketing.campaigns');
    expect(await save({ facebookPixelId: '1', pixelTrackPurchase: true, capiTrackSearch: true, eventMatchQualityTarget: 8, hashUserData: true })).toBe(200);
    expect(await save({ clarityProjectId: 'x', clarityApiToken: 'y' })).toBe(200);
    expect(await save({ facebookPixelId: '1', themeId: 'x' })).toBe(403);
    for (const key of ['tiktokPixelId', 'snapPixelId', 'snapTrackSearch', 'gtmContainerId', 'googleAnalyticsMeasurementId', 'googleAdsEnabled']) {
      as('buyer', 'marketing.campaigns'); expect(await save({ [key]: 'x' })).toBe(200);
      as('MANAGER'); expect(await save({ [key]: 'x' })).toBe(200);
      as('designer', 'storefront.theme'); expect(await save({ [key]: 'x', themeId: 'x' })).toBe(403);
    }
  });

  it('lets the offers page hide the top bar', async () => {
    as('marketer', 'marketing.coupons');
    expect(await save({ hideUtilityBar: true })).toBe(200);
    expect(await save({ hideUtilityBar: true, themeId: 'x' })).toBe(403);
  });
});

it('has no address that wipes the store settings', async () => {
  as('OWNER');
  expect(await call('POST /storefront-settings/reset')).toBe(404);
});

it('leaves reading open', async () => {
  as('AGENT');
  for (const route of ['GET /my-apps', 'GET /marketplace/themes', 'GET /storefront-settings', 'GET /post-purchase-offer', 'GET /promotion-settings']) {
    expect(await call(route)).toBe(200);
  }
});
