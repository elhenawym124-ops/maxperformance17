'use strict';

/**
 * @module devSandboxService
 * @description Creates and manages isolated Developer Sandbox Stores (Dev Stores)
 * so independent Theme Developers (THEME_DEVELOPER) and App Partners can test
 * themes, OAuth apps, API keys, metafields, and webhooks without touching live
 * merchant production accounts.
 */

const crypto = require('crypto');
const tenantContext = require('./tenantContext');

const MAX_ACTIVE_SANDBOX_STORES = 3;
const SANDBOX_PRESETS = ['starter-retail', 'fashion-boutique', 'empty'];
const SANDBOX_TRIAL_DAYS = 90;

let _sandboxTableEnsured = false;

const getPrisma = async () => {
  const { getSharedPrismaClientAsync } = require('./sharedDatabase');
  return getSharedPrismaClientAsync();
};

const httpError = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

const normalizeSlug = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

async function ensureSandboxTables(prisma) {
  if (_sandboxTableEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_sandbox_stores" (
        "id" TEXT PRIMARY KEY,
        "ownerUserId" TEXT NOT NULL,
        "companyId" TEXT NOT NULL UNIQUE,
        "storeName" TEXT NOT NULL,
        "slug" TEXT NOT NULL UNIQUE,
        "purpose" TEXT NOT NULL DEFAULT 'THEME_AND_APP_DEV',
        "preset" TEXT NOT NULL DEFAULT 'starter-retail',
        "seededProducts" INTEGER NOT NULL DEFAULT 0,
        "seededOrders" INTEGER NOT NULL DEFAULT 0,
        "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "developer_sandbox_stores_ownerUserId_status_idx" ON "developer_sandbox_stores"("ownerUserId", "status")`,
    );
    _sandboxTableEnsured = true;
  } catch (err) {
    console.warn('[DEV-SANDBOX] table ensure skipped:', err?.message);
  }
}

const serializeSandbox = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    companyId: row.companyId,
    storeName: row.storeName,
    slug: row.slug,
    purpose: row.purpose || 'THEME_AND_APP_DEV',
    preset: row.preset || 'starter-retail',
    seededProducts: Number(row.seededProducts || 0),
    seededOrders: Number(row.seededOrders || 0),
    status: row.status || 'ACTIVE',
    storefrontUrl: `https://${row.slug}.maxp.online/shop`,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

const PRESET_PRODUCTS = {
  'starter-retail': [
    {
      name: 'ساعة ذكية كلاسيك برو',
      nameEn: 'Classic Smart Watch Pro',
      price: 1850,
      comparePrice: 2200,
      stock: 42,
      sku: 'SBX-WTCH-01',
      description: 'منتج تجريبي لاختبار صفحات القالب والـ Checkout وواجهات الـ API.',
    },
    {
      name: 'حقيبة ظهر عملية مقاومة للماء',
      nameEn: 'Waterproof Commuter Backpack',
      price: 920,
      comparePrice: 1150,
      stock: 30,
      sku: 'SBX-BAG-02',
      description: 'منتج تجريبي لاختبار سلة التسوق وتصنيفات المتجر.',
    },
    {
      name: 'سماعة لاسلكية عازلة للضوضاء',
      nameEn: 'Wireless ANC Earbuds',
      price: 1290,
      comparePrice: null,
      stock: 55,
      sku: 'SBX-AUD-03',
      description: 'منتج تجريبي لاختبار المخزون والخصومات والويب هوك.',
    },
  ],
  'fashion-boutique': [
    {
      name: 'فستان كتان صيفي ناعم',
      nameEn: 'Soft Summer Linen Dress',
      price: 1450,
      comparePrice: 1750,
      stock: 25,
      sku: 'SBX-FSH-01',
      description: 'تصميم تجريبي لمتاجر الأزياء ومعاينة الأنماط المتعددة.',
    },
    {
      name: 'بليزر كاجوال بقصة حديثة',
      nameEn: 'Modern Tailored Blazer',
      price: 2100,
      comparePrice: 2450,
      stock: 18,
      sku: 'SBX-FSH-02',
      description: 'منتج أزياء تجريبي لاختبار الفلاتر والمقاسات في القالب.',
    },
    {
      name: 'شال قطني مطرز يدوياً',
      nameEn: 'Embroidered Cotton Shawl',
      price: 490,
      comparePrice: null,
      stock: 60,
      sku: 'SBX-FSH-03',
      description: 'إكسسوار تجريبي لاختبار المنتجات المرتبطة والتقييمات.',
    },
  ],
};

async function seedSandboxCatalog(prisma, companyId, preset = 'starter-retail') {
  if (preset === 'empty') return { seededProducts: 0, seededOrders: 0 };

  let seededProducts = 0;
  let seededOrders = 0;

  try {
    await tenantContext.run(companyId, async () => {
      if (prisma.category?.findFirst && prisma.category?.create && prisma.product?.create) {
        const catSlug = 'sandbox-featured';
        let cat = await prisma.category.findFirst({
          where: { companyId, slug: catSlug },
          select: { id: true },
        });
        if (!cat) {
          cat = await prisma.category.create({
            data: {
              companyId,
              name: preset === 'fashion-boutique' ? 'أزياء موسمية (تجريبي)' : 'تشكيلة المطور (تجريبي)',
              slug: catSlug,
              description: 'تصنيف تجريبي تم إنشاؤه تلقائياً لمتجر التطوير Sandbox.',
              isActive: true,
            },
          });
        }

        const samples = PRESET_PRODUCTS[preset] || PRESET_PRODUCTS['starter-retail'];
        for (const item of samples) {
          const existingProd = prisma.product.findFirst
            ? await prisma.product.findFirst({
                where: { companyId, sku: item.sku },
                select: { id: true },
              })
            : null;
          if (!existingProd) {
            await prisma.product.create({
              data: {
                companyId,
                categoryId: cat.id,
                name: item.name,
                nameEn: item.nameEn,
                description: item.description,
                sku: item.sku,
                price: item.price,
                comparePrice: item.comparePrice,
                stock: item.stock,
                isActive: true,
                isFeatured: true,
              },
            });
            seededProducts += 1;
          }
        }
      }

      if (prisma.customer?.create && prisma.order?.create) {
        const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
        const customer = await prisma.customer.create({
          data: {
            companyId,
            firstName: 'عميل',
            lastName: 'تجريبي',
            email: `demo-${suffix.toLowerCase()}@sandbox.maxp.local`,
            phone: `010000${crypto.randomInt(10000, 99999)}`,
          },
        });
        await prisma.order.create({
          data: {
            companyId,
            customerId: customer.id,
            orderNumber: `SBX-${suffix}`,
            subtotal: 1850,
            total: 1850,
            currency: 'EGP',
            status: 'PENDING',
            paymentStatus: 'PENDING',
            paymentMethod: 'CASH',
            customerName: 'عميل تجريبي',
            customerPhone: customer.phone,
            notes: 'طلب تجريبي مبدئي لاختبار الإضافات والويب هوك.',
          },
        });
        seededOrders += 1;
      }
    });
  } catch (err) {
    console.warn('[DEV-SANDBOX] seed warning:', err?.message);
  }

  return { seededProducts, seededOrders };
}

async function listSandboxStores(ownerUserId) {
  if (!ownerUserId) return [];
  const prisma = await getPrisma();
  await ensureSandboxTables(prisma);
  const rows = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.findMany({
      where: { ownerUserId: String(ownerUserId), status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    }),
  );
  return rows.map(serializeSandbox);
}

async function createSandboxStore({
  ownerUserId,
  storeName,
  slugPrefix = '',
  preset = 'starter-retail',
  purpose = 'THEME_AND_APP_DEV',
}) {
  if (!ownerUserId) {
    throw httpError(401, 'AUTH_REQUIRED', 'يجب تسجيل الدخول لإنشاء متجر تطوير');
  }
  const cleanName = String(storeName || '').trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw httpError(400, 'SANDBOX_NAME_REQUIRED', 'اسم متجر التطوير يجب أن يكون حرفين على الأقل');
  }
  const cleanPreset = SANDBOX_PRESETS.includes(preset) ? preset : 'starter-retail';

  const prisma = await getPrisma();
  await ensureSandboxTables(prisma);

  const activeCount = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.count({
      where: { ownerUserId: String(ownerUserId), status: 'ACTIVE' },
    }),
  );
  if (activeCount >= MAX_ACTIVE_SANDBOX_STORES) {
    throw httpError(
      400,
      'SANDBOX_LIMIT_REACHED',
      `الحد الأقصى هو ${MAX_ACTIVE_SANDBOX_STORES} متاجر تطوير نشطة لكل مطور. أرشف أحد المتاجر أولاً.`,
    );
  }

  const baseSlug = normalizeSlug(slugPrefix || cleanName) || 'studio';
  const rand = crypto.randomBytes(3).toString('hex');
  const uniqueSlug = `dev-${baseSlug}-${rand}`.slice(0, 56);
  const publicCode = `DEV-${rand.toUpperCase()}`;
  const sandboxEmail = `sandbox-${uniqueSlug}@dev.maxp.local`;
  const trialStartedAt = new Date();
  const trialEndsAt = new Date(Date.now() + SANDBOX_TRIAL_DAYS * 24 * 60 * 60 * 1000);

  const created = await tenantContext.bypass(async () =>
    await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: cleanName,
          slug: uniqueSlug,
          publicCode,
          email: sandboxEmail,
          currency: 'EGP',
          isActive: true,
          trialModeEnabled: true,
          trialStartedAt,
          trialEndsAt,
          notes: 'Developer Sandbox Store (MaxP Partners)',
          settings: JSON.stringify({
            isDeveloperSandbox: true,
            ownerUserId: String(ownerUserId),
            createdAt: trialStartedAt.toISOString(),
          }),
        },
      });

      if (tx.userCompany?.upsert) {
        await tx.userCompany.upsert({
          where: {
            userId_companyId: { userId: String(ownerUserId), companyId: company.id },
          },
          update: { role: 'OWNER', isActive: true },
          create: {
            userId: String(ownerUserId),
            companyId: company.id,
            role: 'OWNER',
            isActive: true,
            isDefault: false,
          },
        });
      }

      const row = await tx.developerSandboxStore.create({
        data: {
          ownerUserId: String(ownerUserId),
          companyId: company.id,
          storeName: cleanName,
          slug: uniqueSlug,
          purpose: String(purpose || 'THEME_AND_APP_DEV').slice(0, 40),
          preset: cleanPreset,
          seededProducts: 0,
          seededOrders: 0,
          status: 'ACTIVE',
        },
      });

      return row;
    }),
  );

  // Initialize storefront theme + default pages safely (non-fatal)
  try {
    const {
      initializeSaasTheme,
      initializeDefaultStorePages,
      initializeDefaultApps,
    } = require('../utils/initializeCompanyDefaults');
    await tenantContext.run(created.companyId, async () => {
      await initializeSaasTheme(created.companyId, {});
      await initializeDefaultStorePages(created.companyId);
      await initializeDefaultApps(created.companyId, {
        specialtyAppSlugs: ['store', 'order-workflow'],
        trialDays: SANDBOX_TRIAL_DAYS,
        source: 'dev-sandbox',
      });
    });
  } catch (initErr) {
    console.warn('[DEV-SANDBOX] theme/apps default init skipped:', initErr?.message);
  }

  const seeded = await seedSandboxCatalog(prisma, created.companyId, cleanPreset);
  const updated = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.update({
      where: { id: created.id },
      data: {
        seededProducts: seeded.seededProducts,
        seededOrders: seeded.seededOrders,
      },
    }),
  );

  return serializeSandbox(updated);
}

async function reseedSandboxStore(ownerUserId, sandboxId) {
  const prisma = await getPrisma();
  await ensureSandboxTables(prisma);
  const existing = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.findFirst({
      where: { id: String(sandboxId), ownerUserId: String(ownerUserId), status: 'ACTIVE' },
    }),
  );
  if (!existing) {
    throw httpError(404, 'SANDBOX_NOT_FOUND', 'متجر التطوير غير موجود');
  }

  const seeded = await seedSandboxCatalog(
    prisma,
    existing.companyId,
    existing.preset === 'empty' ? 'starter-retail' : existing.preset,
  );
  const updated = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.update({
      where: { id: existing.id },
      data: {
        seededProducts: existing.seededProducts + seeded.seededProducts,
        seededOrders: existing.seededOrders + seeded.seededOrders,
      },
    }),
  );
  return serializeSandbox(updated);
}

async function archiveSandboxStore(ownerUserId, sandboxId) {
  const prisma = await getPrisma();
  await ensureSandboxTables(prisma);
  const existing = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.findFirst({
      where: { id: String(sandboxId), ownerUserId: String(ownerUserId), status: 'ACTIVE' },
    }),
  );
  if (!existing) return false;

  await tenantContext.bypass(async () =>
    await prisma.$transaction(async (tx) => {
      await tx.developerSandboxStore.update({
        where: { id: existing.id },
        data: { status: 'ARCHIVED' },
      });
      if (tx.userCompany?.updateMany) {
        await tx.userCompany.updateMany({
          where: { userId: String(ownerUserId), companyId: existing.companyId },
          data: { isActive: false },
        });
      }
      if (tx.company?.updateMany) {
        await tx.company.updateMany({
          where: { id: existing.companyId },
          data: { isActive: false },
        });
      }
    }),
  );
  return true;
}

async function isSandboxCompanyId(companyId) {
  if (!companyId) return false;
  const prisma = await getPrisma();
  await ensureSandboxTables(prisma);
  if (typeof prisma?.developerSandboxStore?.findUnique !== 'function') return false;
  const row = await tenantContext.bypass(async () =>
    await prisma.developerSandboxStore.findUnique({
      where: { companyId: String(companyId) },
      select: { status: true },
    }),
  );
  return row?.status === 'ACTIVE';
}

module.exports = {
  MAX_ACTIVE_SANDBOX_STORES,
  SANDBOX_PRESETS,
  ensureSandboxTables,
  listSandboxStores,
  createSandboxStore,
  reseedSandboxStore,
  archiveSandboxStore,
  isSandboxCompanyId,
};
