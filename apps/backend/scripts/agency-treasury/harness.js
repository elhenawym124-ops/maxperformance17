/**
 * Agency ↔ Treasury test harness (shared helpers).
 *
 * بيانات الدخول بتتقرأ من البيئة فقط — ممنوع أي باسورد في الكود أو في git.
 *   MAXP_TEST_EMAIL, MAXP_TEST_PASSWORD, MAXP_TEST_COMPANY_ID
 *   MAXP_API_BASE (default http://127.0.0.1:3007), MAXP_UI_BASE (اختياري)
 *
 * الباسورد موجود محلياً في: .opencode/memory/saved-accounts.md
 */

const path = require('path');
const { getSharedPrismaClient } = require(path.join(__dirname, '..', '..', 'services', 'sharedDatabase'));

const cfg = {
  apiBase: process.env.MAXP_API_BASE || 'http://127.0.0.1:3007',
  uiBase: process.env.MAXP_UI_BASE || '',
  email: process.env.MAXP_TEST_EMAIL || '',
  password: process.env.MAXP_TEST_PASSWORD || '',
  companyId: process.env.MAXP_TEST_COMPANY_ID || '',
};

const AGENCY_SLUG = 'marketing-agency-pro';

function requireConfig() {
  const missing = [];
  if (!cfg.email) missing.push('MAXP_TEST_EMAIL');
  if (!cfg.password) missing.push('MAXP_TEST_PASSWORD');
  if (!cfg.companyId) missing.push('MAXP_TEST_COMPANY_ID');
  if (missing.length) {
    console.error(`❌ متغيرات ناقصة: ${missing.join(', ')}`);
    console.error('   مثال (PowerShell):');
    console.error('   $env:MAXP_TEST_EMAIL="sofy@gmail.com"; $env:MAXP_TEST_PASSWORD="..."; $env:MAXP_TEST_COMPANY_ID="..."');
    console.error('   البيانات الرسمية في: .opencode/memory/saved-accounts.md');
    process.exit(2);
  }
}

async function api(method, apiPath, body, token) {
  const res = await fetch(`${cfg.apiBase}/api/v1${apiPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body: json };
}

async function login() {
  const res = await api('POST', '/auth/login', { email: cfg.email, password: cfg.password });
  const token =
    res.body?.token || res.body?.accessToken || res.body?.data?.token || res.body?.data?.accessToken || '';
  if (!token) {
    throw new Error(`login failed (status=${res.status}): ${JSON.stringify(res.body).slice(0, 240)}`);
  }
  return token;
}

function makeChecker() {
  const results = [];
  const check = (id, label, ok, extra) => {
    results.push({ id, label, ok: Boolean(ok) });
    const suffix = extra === undefined ? '' : ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`;
    console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${label}${suffix}`);
    return Boolean(ok);
  };
  const summary = () => {
    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    failed.forEach((f) => console.log(`  - FAILED [${f.id}] ${f.label}`));
    return { total: results.length, passed: results.length - failed.length, failed };
  };
  return { check, summary, results };
}

/**
 * Fixtures: marketplace app + install + treasury account، مع استرجاع كامل بعدين.
 * أي فشل في التنظيف بيُطبع ومش بيخفي نتيجة الاختبار.
 */
async function withFixture(prisma, { balance = 5000 } = {}, fn) {
  const snapshot = { settings: undefined, appIds: [], companyAppIds: [], accountId: null };
  try {
    const company = await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
    snapshot.settings = company?.settings ?? null;

    let app = await prisma.marketplaceApp.findFirst({ where: { slug: AGENCY_SLUG } });
    if (!app) {
      app = await prisma.marketplaceApp.create({
        data: {
          slug: AGENCY_SLUG,
          name: 'Marketing Agency',
          description: 'test fixture',
          monthlyPrice: 0,
          yearlyPrice: 0,
          pricingModel: 'FREE',
          category: 'marketing',
          isActive: true,
          isPublic: true,
        },
      });
      snapshot.appIds.push(app.id);
    }

    const existingInstall = await prisma.companyApp.findUnique({
      where: { companyId_appId: { companyId: cfg.companyId, appId: app.id } },
    });
    if (!existingInstall) {
      const install = await prisma.companyApp.create({
        data: {
          companyId: cfg.companyId,
          appId: app.id,
          status: 'ACTIVE',
          activePricingModel: 'FREE',
          settings: JSON.stringify({ general: { enabled: true }, bypassExpiry: true }),
        },
      });
      snapshot.companyAppIds.push(install.id);
    }

    const account = await prisma.treasuryAccount.create({
      data: {
        companyId: cfg.companyId,
        name: 'E2E agency bridge',
        type: 'CASH',
        balance,
        isActive: true,
        isDefault: true,
      },
    });
    snapshot.accountId = account.id;

    return await fn({ account, snapshot });
  } finally {
    try {
      if (snapshot.accountId) {
        await prisma.treasuryTransaction.deleteMany({ where: { treasuryAccountId: snapshot.accountId } });
        await prisma.treasuryAccount.delete({ where: { id: snapshot.accountId } }).catch(() => {});
      }
      if (snapshot.settings === null) {
        await prisma.company.update({ where: { id: cfg.companyId }, data: { settings: null } });
      } else if (snapshot.settings !== undefined) {
        await prisma.company.update({ where: { id: cfg.companyId }, data: { settings: snapshot.settings } });
      }
      for (const id of snapshot.companyAppIds) await prisma.companyApp.delete({ where: { id } }).catch(() => {});
      for (const id of snapshot.appIds) await prisma.marketplaceApp.delete({ where: { id } }).catch(() => {});
      console.log('🧹 cleanup done');
    } catch (err) {
      console.error('⚠️ cleanup failed:', err.message);
    }
  }
}

/** حذف كل آثار دفعة اختبارية (سجلات مالية + حركات الخزينة). */
async function purgePayment(prisma, paymentId) {
  await prisma.financialPosting.deleteMany({ where: { companyId: cfg.companyId, sourceId: paymentId } });
  await prisma.treasuryTransaction.deleteMany({ where: { companyId: cfg.companyId, referenceId: paymentId } });
}

/**
 * تدقيق مالي (قراءة فقط): كل حركة تحصيل لها سجل، وكل سجل له حركة، والمجاميع متساوية،
 * ومفيش فلوس في الخزينة مصدرها دفعة اختفت من بيانات الوكالة (حذف نهائي/أرشفة قديمة).
 * بترجع { mismatches, details, stats }.
 */
async function reconcile(prisma, companyId = cfg.companyId, { settingsRaw = null } = {}) {
  const details = [];
  const postings = await prisma.financialPosting.findMany({
    where: {
      companyId,
      sourceType: { in: ['AGENCY_CLIENT_PAYMENT', 'AGENCY_PAYMENT_REVERSAL'] },
    },
    select: { id: true, sourceType: true, sourceId: true, status: true, amount: true },
  });
  const ledger = await prisma.treasuryTransaction.findMany({
    where: {
      companyId,
      referenceType: { in: ['AGENCY_CLIENT_PAYMENT', 'AGENCY_PAYMENT', 'AGENCY_PAYMENT_REVERSAL'] },
    },
    select: { id: true, type: true, amount: true, referenceId: true, referenceType: true },
  });

  // الدفعات المعروفة (نشطة + مؤرشفة) — عشان نكشف الفلوس اللي مصدرها اتشال نهائي
  let rawSettings = settingsRaw;
  if (!rawSettings && prisma.company) {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    rawSettings = company?.settings || null;
  }
  let agencyData = {};
  try {
    const parsed = typeof rawSettings === 'string' ? JSON.parse(rawSettings || '{}') : rawSettings || {};
    agencyData = parsed.agencyData || {};
  } catch (_) {
    agencyData = {};
  }
  const knownPaymentIds = new Set();
  for (const client of Array.isArray(agencyData.clients) ? agencyData.clients : []) {
    for (const payment of Array.isArray(client.payments) ? client.payments : []) {
      if (payment?.id) knownPaymentIds.add(String(payment.id));
    }
  }
  for (const entry of Array.isArray(agencyData.archive) ? agencyData.archive : []) {
    if (entry?.type === 'payment' && entry.data?.id) knownPaymentIds.add(String(entry.data.id));
    if (entry?.type === 'client' && entry.data) {
      for (const payment of Array.isArray(entry.data.payments) ? entry.data.payments : []) {
        if (payment?.id) knownPaymentIds.add(String(payment.id));
      }
    }
  }

  const postedCollections = new Map();
  const postedReversals = new Map();
  for (const p of postings) {
    if (p.status !== 'POSTED') continue;
    const bucket = p.sourceType === 'AGENCY_CLIENT_PAYMENT' ? postedCollections : postedReversals;
    bucket.set(p.sourceId, (bucket.get(p.sourceId) || 0) + Number(p.amount));
  }

  const ledgerCollections = new Map();
  const ledgerReversals = new Map();
  for (const row of ledger) {
    const bucket = row.type === 'COLLECTION' ? ledgerCollections : ledgerReversals;
    bucket.set(row.referenceId, (bucket.get(row.referenceId) || 0) + Math.abs(Number(row.amount)));
  }

  const allIds = new Set([...postedCollections.keys(), ...postedReversals.keys(), ...ledgerCollections.keys(), ...ledgerReversals.keys()]);
  for (const id of allIds) {
    const pIn = postedCollections.get(id) || 0;
    const pOut = postedReversals.get(id) || 0;
    const lIn = ledgerCollections.get(id) || 0;
    const lOut = ledgerReversals.get(id) || 0;
    if (Math.abs(pIn - lIn) > 0.009) {
      details.push(`تحصيل بلا حركة/بمبلغ مختلف: ${id} (posting=${pIn} ledger=${lIn})`);
    }
    if (Math.abs(pOut - lOut) > 0.009) {
      details.push(`عكس بلا حركة/بمبلغ مختلف: ${id} (posting=${pOut} ledger=${lOut})`);
    }
    const net = Math.round((pIn - pOut) * 100) / 100;
    if (net !== 0 && !knownPaymentIds.has(String(id))) {
      details.push(`فلوس في الخزينة مصدرها دفعة مش موجودة في الوكالة: ${id} (net=${net})`);
    }
  }

  const totalIn = [...postedCollections.values()].reduce((a, b) => a + b, 0);
  const totalOut = [...postedReversals.values()].reduce((a, b) => a + b, 0);

  return {
    mismatches: details.length,
    details,
    stats: {
      postings: postings.length,
      ledgerRows: ledger.length,
      knownPayments: knownPaymentIds.size,
      postedIn: Math.round(totalIn * 100) / 100,
      postedOut: Math.round(totalOut * 100) / 100,
      net: Math.round((totalIn - totalOut) * 100) / 100,
    },
  };
}

module.exports = {
  cfg,
  AGENCY_SLUG,
  requireConfig,
  api,
  login,
  makeChecker,
  withFixture,
  purgePayment,
  reconcile,
  getPrisma: () => getSharedPrismaClient(),
};
