/**
 * MESSAGING-BUNDLE-COMPONENTS-1
 *
 * باقة المراسلة 999 (messaging-bundle) كانت ناقصة تطبيقين:
 * الصندوق الموحد (unified-inbox) وانستجرام (instagram-business).
 *
 * التست ده بيثبت:
 * 1) كتالوج السوق — المصدر الوحيد لتعريف الباقة — فيه التطبيقين وكل الـ appSlugs موجودة وفعّالة.
 * 2) مسار الترقية المدفوعة (messaging-upgrade) بيفعّل التطبيقين فعلاً على الشركة،
 *    مش بس بيتكتبوا في الوصف.
 */

let mockPrisma;

function createPrismaMock() {
  const prisma = {
    platformSubscription: { findUnique: jest.fn(), upsert: jest.fn() },
    companyWallet: { findUnique: jest.fn(), update: jest.fn() },
    billingHistory: { create: jest.fn() },
    transaction: { create: jest.fn() },
    marketplaceApp: { findMany: jest.fn() },
    companyApp: { upsert: jest.fn() },
  };
  prisma.$transaction = jest.fn(async (operation) => operation(prisma));
  return prisma;
}

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: async (operation) => operation(),
}));

jest.mock('../../services/whatsapp/WhatsAppNotificationService', () => ({
  sendSubscriptionRenewedNotification: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../services/platformPartner.service', () => ({
  distributeCommissions: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../services/kashierService', () => ({ createPaymentSession: jest.fn() }));
jest.mock('../../services/aiServiceAdminClient', () => ({ spawnAgent: jest.fn() }));
jest.mock('../../utils/getDefaultAgentTemplate', () => ({
  getDefaultAgentTemplateSlug: jest.fn(),
  buildDefaultAgentConfig: jest.fn(),
}));
jest.mock('../../utils/webhookGuard', () => ({
  verifyWebhookSecret: jest.fn(),
  warnIfUnconfiguredInProduction: jest.fn(),
}));
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }), { virtual: true });

const platformSubscriptionController = require('../../controller/platformSubscriptionController');
const { marketplaceCatalogService } = require('../../services/catalog/marketplaceCatalogService');

const MESSAGING_BUNDLE_SLUG = 'messaging-bundle';
const REQUIRED_APP_SLUGS = ['unified-inbox', 'instagram-business'];

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('messaging-bundle composition (MESSAGING-BUNDLE-COMPONENTS-1)', () => {
  beforeEach(() => {
    mockPrisma = createPrismaMock();
    jest.clearAllMocks();
  });

  it('catalog bundle includes unified-inbox and instagram-business, all apps installed-able', async () => {
    const bundle = await marketplaceCatalogService.getBundleBySlug(MESSAGING_BUNDLE_SLUG, {
      onlyActive: true,
    });

    expect(bundle).toBeTruthy();
    expect(Number(bundle.monthlyPrice)).toBe(999);
    expect(bundle.appSlugs).toEqual(expect.arrayContaining(REQUIRED_APP_SLUGS));

    for (const slug of bundle.appSlugs) {
      // بلا isActive/isPublic ماركت بليس سابسكرايب بيرفض الباقة كلها (400 missing apps)
      const app = await marketplaceCatalogService.getAppBySlug(slug, {
        onlyActive: true,
        onlyPublic: true,
      });
      expect(app).toBeTruthy();
    }
  });

  it('paid upgrade (messaging-upgrade) activates both apps on the company', async () => {
    mockPrisma.platformSubscription.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      monthlyFee: 0,
      nextBillingDate: null,
    });
    mockPrisma.companyWallet.findUnique.mockResolvedValue({
      id: 'wallet-1',
      balance: 5000,
      currency: 'EGP',
    });
    mockPrisma.billingHistory.create.mockResolvedValue({ id: 'bill-1' });
    mockPrisma.companyWallet.update.mockResolvedValue({});
    mockPrisma.transaction.create.mockResolvedValue({});
    mockPrisma.platformSubscription.upsert.mockResolvedValue({});
    mockPrisma.companyApp.upsert.mockResolvedValue({});
    mockPrisma.marketplaceApp.findMany.mockImplementation(async ({ where }) =>
      (where?.slug?.in || []).map((slug) => ({ id: `app-${slug}`, slug })),
    );

    const req = {
      user: { companyId: 'company-1', email: 'owner@test.local', phone: '01000000000' },
      headers: {},
    };
    const res = makeRes();

    await platformSubscriptionController.messagingUpgrade(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body?.success).toBe(true);

    const requestedSlugs = mockPrisma.marketplaceApp.findMany.mock.calls[0][0].where.slug.in;
    expect(requestedSlugs).toEqual(expect.arrayContaining(REQUIRED_APP_SLUGS));

    const activatedSlugs = mockPrisma.companyApp.upsert.mock.calls.map(
      ([args]) => args.create.appId,
    );
    for (const slug of REQUIRED_APP_SLUGS) {
      expect(activatedSlugs).toContain(`app-${slug}`);
    }
  });
});
