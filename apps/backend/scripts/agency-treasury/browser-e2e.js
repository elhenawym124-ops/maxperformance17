/**
 * Browser E2E (Playwright) — شاشة فواتير الوكالة + حوار الربط + الموبايل.
 *
 *   set MAXP_UI_BASE=http://127.0.0.1:3001   (vite dev)  أو  dist على نفس الباك إند
 *   node scripts/agency-treasury/browser-e2e.js
 *
 * لو الواجهة مش متاحة أو Playwright مش متسطّب → SKIP مع خروج 0 (مش فشل).
 */

const path = require('path');
const fs = require('fs');
const {
  cfg,
  requireConfig,
  api,
  login,
  makeChecker,
  withFixture,
  purgePayment,
  getPrisma,
} = require('./harness');

const SHOTS = path.join(__dirname, '..', '..', '..', '.tmp', 'shots');
const MONTH = new Date().toISOString().slice(0, 7);
const DAY = new Date().toISOString().slice(0, 10);

function loadPlaywright() {
  const candidates = [
    path.join(__dirname, '..', '..', '..', 'frontend', 'node_modules', 'playwright'),
    path.join(__dirname, '..', '..', 'node_modules', 'playwright'),
    path.join(__dirname, '..', '..', '..', 'node_modules', 'playwright'),
    'playwright',
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (_) {
      /* next */
    }
  }
  return null;
}

async function uiReachable(base) {
  try {
    const res = await fetch(base, { method: 'GET' });
    return res.ok;
  } catch (_) {
    return false;
  }
}

(async () => {
  requireConfig();
  const uiBase = cfg.uiBase;
  if (!uiBase) {
    console.log('SKIP: MAXP_UI_BASE مش متحدد — شغّل vite على 3001 وحطه في المتغير.');
    return;
  }
  if (!(await uiReachable(uiBase))) {
    console.log(`SKIP: الواجهة ${uiBase} مش شغالة.`);
    return;
  }
  const playwright = loadPlaywright();
  if (!playwright?.chromium) {
    console.log('SKIP: Playwright مش متسطّب.');
    return;
  }

  fs.mkdirSync(SHOTS, { recursive: true });
  const prisma = getPrisma();
  const { check, summary } = makeChecker();
  let browser;
  const created = { clientId: null, paymentId: null };

  try {
    const token = await login();

    await withFixture(prisma, { balance: 2000 }, async ({ account }) => {
      await api('PUT', '/agency/finance/policy', { mode: 'SUGGEST', defaultTreasuryAccountId: account.id }, token);

      const clientRes = await api('POST', '/agency/clients', { name: `UI ${Date.now()}`, pricingModel: 'RETAINER', baseRetainer: 3000 }, token);
      created.clientId = clientRes.body?.data?.id;
      const payRes = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: MONTH, amount: 1500, method: 'CASH', date: DAY }, token);
      created.paymentId = payRes.body?.data?.id;
      check('B.01', 'fixture payment pending', payRes.body?.treasury?.status === 'PENDING_CONFIRM', payRes.body?.treasury?.status);

      browser = await playwright.chromium.launch();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });
      page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

      await page.goto(`${uiBase}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.evaluate(([access]) => {
        localStorage.setItem('accessToken', access);
        localStorage.setItem('token', access);
      }, [token]);

      await page.goto(`${uiBase}/agency?tab=invoices`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const heading = page.getByRole('heading', { name: /كشوف حساب وفواتير الوكالة/ }).first();
      await heading.waitFor({ state: 'visible', timeout: 120000 }).catch(() => {});
      check('B.02', 'invoices tab renders', await heading.isVisible().catch(() => false));

      check('B.03', 'treasury mode chip visible', await page.getByRole('button', { name: /الخزينة:/ }).first().isVisible().catch(() => false));

      const pendingBadge = page.getByText(/بانتظار الترحيل/).first();
      await pendingBadge.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
      check('B.04', 'pending badge visible', await pendingBadge.isVisible().catch(() => false));

      const confirmBtn = page.getByRole('button', { name: 'ترحيل للخزينة' }).first();
      const hasConfirm = await confirmBtn.isVisible().catch(() => false);
      check('B.05', 'confirm button present', hasConfirm);
      await page.screenshot({ path: path.join(SHOTS, 'agency-invoices-desktop-pending.png') });

      if (hasConfirm) {
        await confirmBtn.click();
        await page.waitForTimeout(3500);
      }
      check('B.06', 'posted chip appears', await page.getByText(/في الخزينة/).first().isVisible().catch(() => false));

      const balance = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('B.07', 'balance increased to 3500', balance === 3500, `balance=${balance}`);
      await page.screenshot({ path: path.join(SHOTS, 'agency-invoices-desktop-posted.png') });

      if (await page.getByRole('button', { name: /الخزينة:/ }).first().isVisible().catch(() => false)) {
        await page.getByRole('button', { name: /الخزينة:/ }).first().click();
        await page.waitForTimeout(1200);
        check('B.08', 'policy dialog opens', await page.getByText('الربط مع الخزينة').first().isVisible().catch(() => false));
        await page.screenshot({ path: path.join(SHOTS, 'agency-finance-policy-dialog.png') });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      }

      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.getByRole('heading', { name: /كشوف حساب وفواتير الوكالة/ }).first().waitFor({ state: 'visible', timeout: 90000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
      check('B.09', 'no horizontal overflow at 390px', !overflow);
      check('B.10', 'invoices tab renders on mobile', await heading.isVisible().catch(() => false));
      await page.screenshot({ path: path.join(SHOTS, 'agency-invoices-mobile.png') });

      const errors = consoleErrors.filter((e) => !/favicon|ResizeObserver|ERR_BLOCKED|net::ERR_ABORTED|React DevTools/i.test(e));
      check('B.11', 'no console errors', errors.length === 0, errors.slice(0, 3));

      await context.close();
    });
  } catch (err) {
    console.error('\n❌ Browser E2E crashed:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (browser) await browser.close();
      if (created.paymentId) await purgePayment(prisma, created.paymentId);
      if (created.clientId && cfg.email) {
        // الوكالة بتحذف العميل من الإعدادات؛ الـ snapshot بيرجّع كل حاجة في التنظيف
      }
      await prisma.$disconnect().catch(() => {});
    } catch (_) {
      /* ignore */
    }
  }

  const result = summary();
  if (result.failed.length) process.exitCode = 1;
})();
