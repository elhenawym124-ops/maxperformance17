/**
 * Production browser check — واجهة ربط الوكالة بالخزينة على تينانت حقيقي.
 *
 * - Login عبر API ثم `POST /auth/switch-company/:id` لتوكن مقيّد بالشركة.
 * - حقن التوكن في localStorage قبل تحميل التطبيق (addInitScript).
 * - يفتح `/agency?tab=invoices` على الإنتاج ويفحص: الشيب، شارة الانتظار،
 *   زرار الترحيل، حوار السياسة، 390px، وأخطاء console.
 * - **مفيش ضغط على "ترحيل"** — صفر حركة فلوس.
 * - Fixture مؤقت (عميل + دفعة 1) بيتحذف نهائيًا، وبعدها تحقق إن العدادات رجعت.
 *
 * env: TEST_EMAIL, TEST_PASSWORD, TARGET_COMPANY_ID, TARGET_COMPANY_SLUG, PROD_BASE
 */

const path = require('path');
const fs = require('fs');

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

const BASE = process.env.PROD_BASE || 'https://maxp.online';
const EMAIL = process.env.TEST_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD;
const COMPANY_ID = process.env.TARGET_COMPANY_ID || '';
const EXPECT_SLUG = process.env.TARGET_COMPANY_SLUG || '';
const SHOTS = path.join(__dirname, '..', '..', '..', '..', '.tmp', 'shots');

const results = [];
function check(id, label, ok, extra) {
  results.push({ id, label, ok: Boolean(ok) });
  const suffix = extra === undefined ? '' : ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`;
  console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${label}${suffix}`);
  return Boolean(ok);
}

const unwrap = (body) => body?.data ?? body;
const MONTH = new Date().toISOString().slice(0, 7);
const TODAY = new Date().toISOString().slice(0, 10);
const STAMP = Date.now();
const TEST_NAME = `QA-BROWSER-${STAMP}`;

const fixture = { token: '', initialMode: null, clientId: null, paymentId: null, policyChanged: false };

async function api(method, apiPath, body, token) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (COMPANY_ID) headers['x-company-id'] = COMPANY_ID;
  const res = await fetch(`${BASE}/api/v1${apiPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, body: json };
}

async function findArchiveEntry(clientId, prefix) {
  const archive = unwrap((await api('GET', '/agency/archive', undefined, fixture.token)).body) || {};
  const items = archive.items || [];
  return (
    items.find((e) => String(e.targetId) === String(clientId)) ||
    items.find((e) => String(e.name || '').startsWith(prefix)) ||
    null
  );
}

async function waitVisible(locator, timeout = 60000) {
  await locator.first().waitFor({ state: 'visible', timeout }).catch(() => {});
  return locator.first().isVisible().catch(() => false);
}

(async () => {
  if (!EMAIL || !PASSWORD || !COMPANY_ID || !EXPECT_SLUG) {
    console.error('مطلوب: TEST_EMAIL, TEST_PASSWORD, TARGET_COMPANY_ID, TARGET_COMPANY_SLUG');
    process.exit(2);
  }
  const playwright = loadPlaywright();
  if (!playwright?.chromium) {
    console.error('Playwright مش متسطّب — شغّل من apps/frontend');
    process.exit(2);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  let browser;

  try {
    const login = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
    fixture.token = unwrap(login.body)?.token || login.body?.token || login.body?.accessToken || '';
    check('S.01', 'login', Boolean(fixture.token), login.status);
    if (!fixture.token) throw new Error('login failed');

    const switched = await api('POST', `/auth/switch-company/${COMPANY_ID}`, {}, fixture.token);
    const scopedToken = unwrap(switched.body)?.token;
    check('S.02', 'scoped company token', Boolean(scopedToken), switched.status);
    if (!scopedToken) throw new Error('switch-company failed');
    fixture.token = scopedToken;

    const current = await api('GET', '/companies/current', undefined, scopedToken);
    const company = unwrap(current.body) || {};
    check('S.03', 'right tenant (write guard)', company.slug === EXPECT_SLUG, { slug: company.slug });
    if (company.slug !== EXPECT_SLUG) throw new Error('wrong tenant — aborting');

    // baseline + fixture (SUGGEST = zero money)
    const policy = unwrap((await api('GET', '/agency/finance/policy', undefined, scopedToken)).body) || {};
    fixture.initialMode = policy.policy?.mode ?? 'OFF';
    const baselineCollections = unwrap((await api('GET', '/agency/finance/collections', undefined, scopedToken)).body) || {};
    const baselineArchive = unwrap((await api('GET', '/agency/archive', undefined, scopedToken)).body) || {};
    const baseline = {
      collections: baselineCollections.summary?.count ?? 0,
      archive: (baselineArchive.items || []).length,
    };
    check('S.04', 'policy OFF before the test', fixture.initialMode === 'OFF', fixture.initialMode);

    const clientRes = await api(
      'POST',
      '/agency/clients',
      { name: TEST_NAME, pricingModel: 'RETAINER', baseRetainer: 1, status: 'LEAD', notes: 'QA browser fixture' },
      scopedToken,
    );
    fixture.clientId = unwrap(clientRes.body)?.id || null;
    check('S.05', 'fixture client created', Boolean(fixture.clientId), clientRes.status);
    if (!fixture.clientId) throw new Error('client fixture failed');

    const putPolicy = await api(
      'PUT',
      '/agency/finance/policy',
      { mode: 'SUGGEST', defaultTreasuryAccountId: (policy.treasuryAccounts || [])[0]?.id || null },
      scopedToken,
    );
    fixture.policyChanged = true;
    check('S.06', 'policy SUGGEST set', unwrap(putPolicy.body)?.policy?.mode === 'SUGGEST', putPolicy.status);

    const payRes = await api(
      'POST',
      `/agency/clients/${fixture.clientId}/payments`,
      { month: MONTH, amount: 1, method: 'CASH', kind: 'INVOICE', date: TODAY, reference: 'QA-BROWSER', note: 'fixture' },
      scopedToken,
    );
    fixture.paymentId = unwrap(payRes.body)?.id || null;
    check('S.07', 'fixture payment pending (no money)', payRes.body?.treasury?.status === 'PENDING_CONFIRM', payRes.body?.treasury);

    // ── المتصفح
    browser = await playwright.chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    await context.addInitScript(
      ([access]) => {
        localStorage.setItem('accessToken', access);
        localStorage.setItem('token', access);
        sessionStorage.setItem('accessToken', access);
      },
      [scopedToken],
    );
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

    const heading = page.getByRole('heading', { name: /كشوف حساب وفواتير الوكالة/ });
    const chip = page.getByRole('button', { name: /الخزينة:/ });
    const pendingBadge = page.getByText(/بانتظار الترحيل/);

    await page.goto(`${BASE}/agency?tab=invoices`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    let rendered = await waitVisible(heading, 120000);
    if (!rendered) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
      rendered = await waitVisible(heading, 120000);
    }
    check('B.01', 'invoices tab renders on production', rendered);

    const chipVisible = await waitVisible(chip, 60000);
    check('B.02', 'treasury mode chip visible', chipVisible);
    const chipText = ((await chip.first().textContent().catch(() => '')) || '').trim();
    check('B.03', 'chip reflects SUGGEST + pending count', /اقتراح/.test(chipText), chipText);

    check('B.04', 'pending badge visible', await waitVisible(pendingBadge, 30000));
    check(
      'B.05',
      'confirm button present (never clicked)',
      await page.getByRole('button', { name: 'ترحيل للخزينة' }).first().isVisible().catch(() => false),
    );
    await page.screenshot({ path: path.join(SHOTS, 'prod-agency-invoices-desktop.png') });

    if (chipVisible) {
      await chip.first().click();
      const dialogTitle = page.getByText('الربط مع الخزينة');
      check('B.06', 'policy dialog opens', await waitVisible(dialogTitle, 30000));
      await page.screenshot({ path: path.join(SHOTS, 'prod-agency-finance-dialog.png') });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitVisible(heading, 90000);
    await page.waitForTimeout(2000);
    check('B.07', 'renders on mobile 390px', await heading.first().isVisible().catch(() => false));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    check('B.08', 'no horizontal overflow at 390px', !overflow);
    await page.screenshot({ path: path.join(SHOTS, 'prod-agency-invoices-mobile.png') });

    const relevant = consoleErrors.filter(
      (e) => !/favicon|ResizeObserver|ERR_ABORTED|React DevTools|Download the React/i.test(e),
    );
    check('B.09', 'no console errors', relevant.length === 0, relevant.slice(0, 3));
    await context.close();
    browser = null;

    // ── تنظيف
    const delPay = await api('DELETE', `/agency/clients/${fixture.clientId}/payments/${fixture.paymentId}`, undefined, scopedToken);
    fixture.paymentId = null;
    check('C.01', 'fixture payment deleted', delPay.status === 200, delPay.status);
    const delClient = await api('DELETE', `/agency/clients/${fixture.clientId}`, undefined, scopedToken);
    check('C.02', 'fixture client archived', delClient.status === 200, delClient.status);
    const entry = await findArchiveEntry(fixture.clientId, TEST_NAME);
    if (entry) check('C.03', 'fixture purged from archive', (await api('DELETE', `/agency/archive/${entry.id}`, undefined, scopedToken)).status === 200);
    fixture.clientId = null;
    const restore = await api('PUT', '/agency/finance/policy', { mode: fixture.initialMode }, scopedToken);
    fixture.policyChanged = false;
    check('C.04', 'policy restored', unwrap(restore.body)?.policy?.mode === fixture.initialMode, restore.status);

    // ── تحقق عدم الأثر
    const finalCollections = unwrap((await api('GET', '/agency/finance/collections', undefined, scopedToken)).body) || {};
    const finalArchive = unwrap((await api('GET', '/agency/archive', undefined, scopedToken)).body) || {};
    check('D.01', 'collections back to baseline', finalCollections.summary?.count === baseline.collections, {
      before: baseline.collections,
      after: finalCollections.summary?.count,
    });
    check('D.02', 'still zero posted money', finalCollections.summary?.postedCount === 0, finalCollections.summary?.postedCount);
    check('D.03', 'archive back to baseline', (finalArchive.items || []).length === baseline.archive, {
      before: baseline.archive,
      after: (finalArchive.items || []).length,
    });
    check('D.04', 'policy back to original', unwrap((await api('GET', '/agency/finance/policy', undefined, scopedToken)).body)?.policy?.mode === 'OFF', 'OFF');
  } catch (err) {
    console.error('\n❌ PROD BROWSER ERROR:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (browser) await browser.close();
      if (fixture.paymentId && fixture.clientId) {
        await api('DELETE', `/agency/clients/${fixture.clientId}/payments/${fixture.paymentId}`, undefined, fixture.token);
        fixture.paymentId = null;
      }
      if (fixture.clientId) {
        await api('DELETE', `/agency/clients/${fixture.clientId}`, undefined, fixture.token);
        const entry = await findArchiveEntry(fixture.clientId, TEST_NAME);
        if (entry) await api('DELETE', `/agency/archive/${entry.id}`, undefined, fixture.token);
        fixture.clientId = null;
      }
      if (fixture.policyChanged) await api('PUT', '/agency/finance/policy', { mode: fixture.initialMode || 'OFF' }, fixture.token);
    } catch (cleanupErr) {
      console.error('⚠️ cleanup error:', cleanupErr.message);
    }
    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    failed.forEach((f) => console.log(`  - FAILED [${f.id}] ${f.label}`));
    if (failed.length) process.exitCode = 1;
  }
})();
