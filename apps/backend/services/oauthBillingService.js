'use strict';

/**
 * @module oauthBillingService
 * @description Commercial monetization, atomic CompanyWallet billing, escrow ledger (85/15 split),
 * and developer payout requests for Third-Party OAuth Apps.
 */

const crypto = require('crypto');
const devSandboxService = require('./devSandboxService');
const tenantContext = require('./tenantContext');

const APP_PLATFORM_FEE_RATE = 0.15;
const APP_ESCROW_HOLD_DAYS = 14;
const APP_MIN_PAYOUT_AMOUNT = 200;
const MIN_PAID_APP_PRICE = 50;
const MAX_PAID_APP_PRICE = 50000;
const VALID_PRICING_MODELS = new Set(['FREE', 'ONE_TIME', 'MONTHLY']);
const VALID_PAYOUT_METHODS = new Set(['INSTAPAY', 'VODAFONE_CASH', 'BANK_TRANSFER']);
const VALID_PAYOUT_DECISIONS = new Set(['APPROVE', 'MARK_PAID', 'REJECT']);

let _billingTablesEnsured = false;

const getPrisma = async () => {
  const { getSharedPrismaClientAsync } = require('./sharedDatabase');
  return getSharedPrismaClientAsync();
};

const httpError = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
const roundMoney = (val) => Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

async function ensureBillingTables(prisma) {
  if (_billingTablesEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "pricingModel" TEXT NOT NULL DEFAULT 'FREE'`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "price" DOUBLE PRECISION NOT NULL DEFAULT 0`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "trialDays" INTEGER NOT NULL DEFAULT 0`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "developer_oauth_apps" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'EGP'`);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_oauth_app_charges" (
        "id" TEXT PRIMARY KEY,
        "appId" TEXT NOT NULL,
        "clientId" TEXT NOT NULL,
        "installationId" TEXT,
        "merchantCompanyId" TEXT NOT NULL,
        "developerCompanyId" TEXT,
        "developerUserId" TEXT,
        "chargeType" TEXT NOT NULL DEFAULT 'SUBSCRIPTION',
        "grossAmount" DOUBLE PRECISION NOT NULL,
        "platformFee" DOUBLE PRECISION NOT NULL,
        "developerNetAmount" DOUBLE PRECISION NOT NULL,
        "currency" TEXT NOT NULL DEFAULT 'EGP',
        "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "billingCycleEnd" TIMESTAMP(3),
        "escrowReleaseAt" TIMESTAMP(3),
        "payoutStatus" TEXT NOT NULL DEFAULT 'HOLD',
        "payoutRequestId" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "developer_oauth_app_charges_appId_merchantCompanyId_idx" ON "developer_oauth_app_charges"("appId", "merchantCompanyId")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "developer_oauth_app_charges_developerCompanyId_createdAt_idx" ON "developer_oauth_app_charges"("developerCompanyId", "createdAt")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "developer_oauth_app_charges_merchantCompanyId_status_idx" ON "developer_oauth_app_charges"("merchantCompanyId", "status")`);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "developer_oauth_payout_requests" (
        "id" TEXT PRIMARY KEY,
        "developerCompanyId" TEXT NOT NULL,
        "developerUserId" TEXT,
        "amount" DOUBLE PRECISION NOT NULL,
        "currency" TEXT NOT NULL DEFAULT 'EGP',
        "method" TEXT NOT NULL DEFAULT 'INSTAPAY',
        "accountHolder" TEXT NOT NULL DEFAULT '',
        "accountNumber" TEXT NOT NULL DEFAULT '',
        "status" TEXT NOT NULL DEFAULT 'PENDING',
        "adminNotes" TEXT NOT NULL DEFAULT '',
        "transferReference" TEXT NOT NULL DEFAULT '',
        "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "processedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "developer_oauth_payout_requests_developerCompanyId_requestedAt_idx" ON "developer_oauth_payout_requests"("developerCompanyId", "requestedAt")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "developer_oauth_payout_requests_status_idx" ON "developer_oauth_payout_requests"("status")`);
    _billingTablesEnsured = true;
  } catch (err) {
    console.warn('[OAUTH-BILLING] table ensure skipped:', err?.message);
  }
}

function normalizeAppPricing(input = {}) {
  const model = String(input.pricingModel || 'FREE').trim().toUpperCase();
  if (!VALID_PRICING_MODELS.has(model)) {
    throw httpError(400, 'INVALID_PRICING_MODEL', 'نموذج التسعير يجب أن يكون FREE أو ONE_TIME أو MONTHLY');
  }
  if (model === 'FREE') {
    return { pricingModel: 'FREE', price: 0, trialDays: 0, currency: 'EGP' };
  }
  const numericPrice = roundMoney(input.price);
  if (!Number.isFinite(numericPrice) || numericPrice < MIN_PAID_APP_PRICE || numericPrice > MAX_PAID_APP_PRICE) {
    throw httpError(
      400,
      'INVALID_APP_PRICE',
      `سعر التطبيق المدفوع يجب أن يكون بين ${MIN_PAID_APP_PRICE} و ${MAX_PAID_APP_PRICE} ج.م`,
    );
  }
  const parsedTrial = Number.parseInt(String(input.trialDays ?? 0), 10);
  const trialDays = model === 'MONTHLY' && Number.isFinite(parsedTrial)
    ? Math.max(0, Math.min(30, parsedTrial))
    : 0;
  return { pricingModel: model, price: numericPrice, trialDays, currency: 'EGP' };
}

async function buildConsentBillingInfo(prisma, app, merchantCompanyId) {
  await ensureBillingTables(prisma);
  const pricingModel = String(app?.pricingModel || 'FREE').toUpperCase();
  const price = roundMoney(app?.price || 0);
  const trialDays = Number(app?.trialDays || 0);
  const currency = app?.currency || 'EGP';

  const isOwnStore = Boolean(app?.ownerCompanyId && String(app.ownerCompanyId) === String(merchantCompanyId));
  const isSandbox = await devSandboxService.isSandboxCompanyId(merchantCompanyId);
  const isSandboxTest = isOwnStore || isSandbox;

  let existingCharge = null;
  if (prisma?.developerOAuthAppCharge?.findFirst) {
    existingCharge = await prisma.developerOAuthAppCharge.findFirst({
      where: {
        appId: String(app.id),
        merchantCompanyId: String(merchantCompanyId),
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  const requiresChargeNow =
    !isSandboxTest &&
    !existingCharge &&
    pricingModel !== 'FREE' &&
    price > 0 &&
    trialDays === 0;

  return {
    pricingModel,
    price,
    trialDays,
    currency,
    isSandboxTest,
    alreadyCharged: Boolean(existingCharge),
    requiresChargeNow,
    platformFeeRate: APP_PLATFORM_FEE_RATE,
  };
}

async function chargeMerchantOnInstall(prisma, { app, installationId, merchantCompanyId, createdByUserId = null }) {
  await ensureBillingTables(prisma);
  const billing = await buildConsentBillingInfo(prisma, app, merchantCompanyId);
  if (billing.pricingModel === 'FREE' || billing.price <= 0) {
    return null;
  }
  if (billing.isSandboxTest || billing.alreadyCharged) {
    return null;
  }

  const now = new Date();
  if (billing.trialDays > 0 && billing.pricingModel === 'MONTHLY') {
    const cycleEnd = new Date(now.getTime() + billing.trialDays * 24 * 60 * 60 * 1000);
    return prisma.developerOAuthAppCharge.create({
      data: {
        appId: String(app.id),
        clientId: String(app.clientId),
        installationId: installationId ? String(installationId) : null,
        merchantCompanyId: String(merchantCompanyId),
        developerCompanyId: app.ownerCompanyId ? String(app.ownerCompanyId) : null,
        developerUserId: app.ownerUserId ? String(app.ownerUserId) : null,
        chargeType: 'SUBSCRIPTION',
        grossAmount: 0,
        platformFee: 0,
        developerNetAmount: 0,
        currency: billing.currency,
        status: 'TRIALING',
        billingCycleEnd: cycleEnd,
        escrowReleaseAt: null,
        payoutStatus: 'HOLD',
      },
    });
  }

  const grossAmount = billing.price;
  const platformFee = roundMoney(grossAmount * APP_PLATFORM_FEE_RATE);
  const developerNetAmount = roundMoney(grossAmount - platformFee);
  const escrowReleaseAt = new Date(now.getTime() + APP_ESCROW_HOLD_DAYS * 24 * 60 * 60 * 1000);
  const billingCycleEnd = billing.pricingModel === 'MONTHLY'
    ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    : null;

  return await tenantContext.run(String(merchantCompanyId), async () =>
    await prisma.$transaction(async (tx) => {
    const wallet = await tx.companyWallet.findUnique({
      where: { companyId: String(merchantCompanyId) },
    });
    if (!wallet || Number(wallet.balance || 0) < grossAmount) {
      throw httpError(
        402,
        'INSUFFICIENT_WALLET_BALANCE',
        `رصيد محفظة المتجر غير كافٍ لتثبيت التطبيق المدفوع (${grossAmount} ${billing.currency})`,
      );
    }

    const debited = await tx.companyWallet.updateMany({
      where: { id: wallet.id, balance: { gte: grossAmount } },
      data: {
        balance: { decrement: grossAmount },
        totalSpent: { increment: grossAmount },
      },
    });
    if (!debited || debited.count === 0) {
      throw httpError(
        402,
        'INSUFFICIENT_WALLET_BALANCE',
        'رصيد محفظة المتجر غير كافٍ لإتمام التثبيت',
      );
    }

    const updatedWallet = await tx.companyWallet.findUnique({
      where: { id: wallet.id },
      select: { balance: true },
    });

    if (tx.companyWalletTransaction?.create) {
      await tx.companyWalletTransaction.create({
        data: {
          companyId: String(merchantCompanyId),
          walletId: wallet.id,
          type: 'WITHDRAW',
          reason: 'OAUTH_APP_BILLING',
          code: app.clientId,
          amount: grossAmount,
          balanceAfter: updatedWallet ? updatedWallet.balance : Number(wallet.balance) - grossAmount,
          notes: `تثبيت تطبيق OAuth: ${app.name} (${billing.pricingModel})`,
          createdBy: createdByUserId ? String(createdByUserId) : undefined,
        },
      });
    }

    return tx.developerOAuthAppCharge.create({
      data: {
        appId: String(app.id),
        clientId: String(app.clientId),
        installationId: installationId ? String(installationId) : null,
        merchantCompanyId: String(merchantCompanyId),
        developerCompanyId: app.ownerCompanyId ? String(app.ownerCompanyId) : null,
        developerUserId: app.ownerUserId ? String(app.ownerUserId) : null,
        chargeType: billing.pricingModel === 'ONE_TIME' ? 'ONE_TIME' : 'SUBSCRIPTION',
        grossAmount,
        platformFee,
        developerNetAmount,
        currency: billing.currency,
        status: 'ACTIVE',
        billingCycleEnd,
        escrowReleaseAt,
        payoutStatus: 'HOLD',
      },
    });
    }),
  );
}

async function cancelChargesForInstallation(prisma, installationId, merchantCompanyId) {
  await ensureBillingTables(prisma);
  if (typeof prisma?.developerOAuthAppCharge?.updateMany !== 'function') return;
  await prisma.developerOAuthAppCharge.updateMany({
    where: {
      installationId: String(installationId),
      merchantCompanyId: String(merchantCompanyId),
      status: { in: ['ACTIVE', 'TRIALING'] },
    },
    data: { status: 'CANCELLED' },
  });
}

function summarizeDeveloperAppLedger(charges = [], payoutRequests = [], now = new Date()) {
  const nowMs = now.getTime();
  let grossRevenue = 0;
  let platformFee = 0;
  let netEarnings = 0;
  let availableEarned = 0;
  let pendingHoldBalance = 0;

  for (const ch of charges) {
    if (ch.status === 'REFUNDED') continue;
    const gross = roundMoney(ch.grossAmount);
    const fee = roundMoney(ch.platformFee);
    const net = roundMoney(ch.developerNetAmount);
    grossRevenue = roundMoney(grossRevenue + gross);
    platformFee = roundMoney(platformFee + fee);
    netEarnings = roundMoney(netEarnings + net);
    const released = !ch.escrowReleaseAt || new Date(ch.escrowReleaseAt).getTime() <= nowMs;
    if (released && net > 0) {
      availableEarned = roundMoney(availableEarned + net);
    } else if (net > 0) {
      pendingHoldBalance = roundMoney(pendingHoldBalance + net);
    }
  }

  const pendingPayoutBalance = roundMoney(
    payoutRequests
      .filter((r) => r.status === 'PENDING' || r.status === 'APPROVED')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0),
  );
  const totalPaidOut = roundMoney(
    payoutRequests
      .filter((r) => r.status === 'PAID')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0),
  );
  const availableBalance = Math.max(
    0,
    roundMoney(availableEarned - pendingPayoutBalance - totalPaidOut),
  );

  return {
    grossRevenue,
    platformFee,
    netEarnings,
    pendingHoldBalance,
    pendingPayoutBalance,
    totalPaidOut,
    availableBalance,
    minPayoutAmount: APP_MIN_PAYOUT_AMOUNT,
    platformFeeRate: APP_PLATFORM_FEE_RATE,
    holdDays: APP_ESCROW_HOLD_DAYS,
    currency: 'EGP',
    totalCharges: charges.length,
  };
}

async function getDeveloperAppEarnings(developerCompanyId) {
  const prisma = await getPrisma();
  await ensureBillingTables(prisma);
  const [charges, payoutRequests, apps] = await Promise.all([
    prisma.developerOAuthAppCharge.findMany({
      where: { developerCompanyId: String(developerCompanyId) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.developerOAuthPayoutRequest.findMany({
      where: { developerCompanyId: String(developerCompanyId) },
      orderBy: { requestedAt: 'desc' },
      take: 50,
    }),
    prisma.developerOAuthApp.findMany({
      where: { ownerCompanyId: String(developerCompanyId) },
      select: { id: true, name: true },
    }),
  ]);
  const appMap = new Map(apps.map((a) => [a.id, a.name]));
  const summary = summarizeDeveloperAppLedger(charges, payoutRequests);
  return {
    summary,
    charges: charges.map((c) => ({
      ...c,
      appName: appMap.get(c.appId) || c.clientId,
    })),
    payoutRequests,
  };
}

async function createDeveloperAppPayoutRequest(developerCompanyId, developerUserId, payload = {}) {
  const prisma = await getPrisma();
  await ensureBillingTables(prisma);
  const { summary } = await getDeveloperAppEarnings(developerCompanyId);

  const amount = roundMoney(payload.amount);
  const method = String(payload.method || 'INSTAPAY').trim().toUpperCase();
  const accountHolder = String(payload.accountHolder || '').trim().slice(0, 120);
  const accountNumber = String(payload.accountNumber || '').trim().slice(0, 80);

  if (!VALID_PAYOUT_METHODS.has(method)) {
    throw httpError(400, 'INVALID_PAYOUT_METHOD', 'وسيلة السحب غير مدعومة');
  }
  if (!accountHolder || accountNumber.length < 4) {
    throw httpError(400, 'PAYOUT_ACCOUNT_REQUIRED', 'اسم المستفيد ورقم الحساب / المحفظة مطلوبان');
  }
  if (!Number.isFinite(amount) || amount < APP_MIN_PAYOUT_AMOUNT) {
    throw httpError(
      400,
      'PAYOUT_BELOW_MINIMUM',
      `الحد الأدنى لطلب سحب أرباح التطبيقات هو ${APP_MIN_PAYOUT_AMOUNT} ج.م`,
    );
  }
  if (amount > summary.availableBalance) {
    throw httpError(
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE',
      `الرصيد المتاح للسحب حالياً هو ${summary.availableBalance} ج.م فقط`,
    );
  }

  return prisma.developerOAuthPayoutRequest.create({
    data: {
      id: `oap_${crypto.randomBytes(8).toString('hex')}`,
      developerCompanyId: String(developerCompanyId),
      developerUserId: developerUserId ? String(developerUserId) : null,
      amount,
      currency: 'EGP',
      method,
      accountHolder,
      accountNumber,
      status: 'PENDING',
    },
  });
}

async function listSuperAdminAppPayouts({ status = '', limit = 40, offset = 0 } = {}) {
  const prisma = await getPrisma();
  await ensureBillingTables(prisma);
  const where = {};
  if (status && ['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(String(status).toUpperCase())) {
    where.status = String(status).toUpperCase();
  }
  const [items, total, recentCharges] = await Promise.all([
    prisma.developerOAuthPayoutRequest.findMany({
      where,
      orderBy: { requestedAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.developerOAuthPayoutRequest.count({ where }),
    prisma.developerOAuthAppCharge.findMany({
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
  ]);
  return { items, total, limit, offset, recentCharges };
}

async function decideSuperAdminAppPayout(payoutId, _reviewerId, { decision, adminNotes = '', transferReference = '' } = {}) {
  const prisma = await getPrisma();
  await ensureBillingTables(prisma);
  const normDecision = String(decision || '').trim().toUpperCase();
  if (!VALID_PAYOUT_DECISIONS.has(normDecision)) {
    throw httpError(400, 'INVALID_PAYOUT_DECISION', 'القرار يجب أن يكون APPROVE أو MARK_PAID أو REJECT');
  }
  const existing = await prisma.developerOAuthPayoutRequest.findUnique({
    where: { id: String(payoutId) },
  });
  if (!existing) return null;

  const statusMap = {
    APPROVE: 'APPROVED',
    MARK_PAID: 'PAID',
    REJECT: 'REJECTED',
  };
  return prisma.developerOAuthPayoutRequest.update({
    where: { id: existing.id },
    data: {
      status: statusMap[normDecision],
      adminNotes: String(adminNotes || existing.adminNotes || '').slice(0, 400),
      transferReference: String(transferReference || existing.transferReference || '').slice(0, 120),
      processedAt: new Date(),
    },
  });
}

module.exports = {
  APP_PLATFORM_FEE_RATE,
  APP_ESCROW_HOLD_DAYS,
  APP_MIN_PAYOUT_AMOUNT,
  MIN_PAID_APP_PRICE,
  MAX_PAID_APP_PRICE,
  ensureBillingTables,
  normalizeAppPricing,
  buildConsentBillingInfo,
  chargeMerchantOnInstall,
  cancelChargesForInstallation,
  summarizeDeveloperAppLedger,
  getDeveloperAppEarnings,
  createDeveloperAppPayoutRequest,
  listSuperAdminAppPayouts,
  decideSuperAdminAppPayout,
};
