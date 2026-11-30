/**
 * Production smoke test for /publishing — READ ONLY (never publishes).
 * Usage:
 *   $env:TEST_EMAIL="qa@example.com"; $env:TEST_PASSWORD="***"
 *   node scripts/publishing/prod-smoke.cjs
 *
 * Optional: $env:APP_URL (default https://maxp.online)
 */

const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));

const APP = (process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');
const EMAIL = process.env.TEST_EMAIL || '';
const PASSWORD = process.env.TEST_PASSWORD || '';
const SHOTS = path.join(__dirname, 'shots-prod');

let passed = 0;
const failures = [];
function check(label, ok, extra = '') {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`  FAIL  ${label}${extra ? ` -> ${extra}` : ''}`);
  }
}

async function main() {
  if (!EMAIL || !PASSWORD) {
    console.error('محتاج TEST_EMAIL و TEST_PASSWORD في البيئة.');
    process.exit(2);
  }
  fs.mkdirSync(SHOTS, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
  });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message.slice(0, 200)));

  const apiFailures = [];
  page.on('response', (r) => {
    const url = r.url();
    if (url.includes('/api/v1/social-publishing') && r.status() >= 400) {
      apiFailures.push(`${r.status()} ${r.request().method()} ${url.replace(APP, '')}`);
    }
  });

  console.log(`=== Production smoke: ${APP}/publishing ===`);

  console.log('\n[1] تسجيل الدخول');
  await page.goto(`${APP}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const emailInput = page.locator('#email');
  const formReady = await emailInput.waitFor({ state: 'visible', timeout: 60000 }).then(() => true).catch(() => false);
  check('فورم الدخول ظاهر', formReady, page.url());
  if (!formReady) {
    await browser.close();
    process.exit(1);
  }
  await emailInput.fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  const loggedIn = await page
    .waitForFunction(() => !window.location.pathname.startsWith('/auth/login'), null, { timeout: 60000 })
    .then(() => true)
    .catch(() => false);
  check('تم تسجيل الدخول', loggedIn, page.url());
  if (!loggedIn) {
    const err = (await page.locator('body').innerText()).slice(0, 200).replace(/\n+/g, ' | ');
    console.log('  [login page says]', err);
    await page.screenshot({ path: path.join(SHOTS, 'login-failed.png') });
    await browser.close();
    process.exit(1);
  }

  console.log('\n[2] الراوت + تحميل الصفحة');
  await page.goto(`${APP}/publishing`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const heading = page.locator('h1:has-text("إدارة النشر")');
  const pageReady = await heading.waitFor({ state: 'visible', timeout: 60000 }).then(() => true).catch(() => false);
  check('الصفحة فتحت من غير رجوع للدخول', pageReady, page.url());
  if (!pageReady) {
    await page.screenshot({ path: path.join(SHOTS, 'page-failed.png') });
    console.log('  [body]', (await page.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' | '));
    await browser.close();
    process.exit(1);
  }
  await page.waitForTimeout(3000);

  console.log('\n[3] الوجهات من التكاملات الحقيقية');
  const body = await page.locator('body').innerText();
  check('قسم قنوات النشر موجود', body.includes('قنوات النشر'));
  const platforms = ['فيسبوك', 'إنستجرام', 'تيك توك', 'يوتيوب', 'تلجرام', 'واتساب'];
  const shown = platforms.filter((p) => body.includes(p));
  check('6 منصات ظاهرة', shown.length === 6, `ظهر ${shown.length}: ${shown.join(', ')}`);
  const boxCount = await page.locator('label:has(input[type="checkbox"])').count();
  console.log(`  [info] عدد الوجهات القابلة للاختيار: ${boxCount}`);
  const disabledBlock = await page.locator('text=/لا توجد (قناة|حساب|صفحة|رقم|قنوات)/').count();
  console.log(`  [info] منصات معطلة برسالة سبب: ${disabledBlock}`);

  console.log('\n[4] التحقق من المدخلات (بدون أي نشر)');
  const publishButton = page.locator('button:has-text("نشر الآن")').first();
  check('زر النشر معطّل والفورم فاضي', await publishButton.isDisabled());
  await page.locator('#publishing-body').fill('اختبار تحقق — لن يتم النشر');
  await page.waitForTimeout(300);
  check('لسه معطّل بدون وجهة مختارة', await publishButton.isDisabled());
  check(
    'رسالة "اختر قناة" ظاهرة',
    (await page.locator('text=اختر قناة نشر واحدة على الأقل').count()) > 0
  );
  await page.locator('#publishing-body').fill('');
  await page.waitForTimeout(200);

  console.log('\n[5] جدول المنشورات + الدرج');
  const rows = await page.locator('article').count();
  console.log(`  [info] عدد صفوف المنشورات الظاهرة: ${rows}`);
  if (rows > 0) {
    await page.locator('article button').first().click();
    await page.waitForTimeout(1500);
    const drawerText = await page.locator('body').innerText();
    check('الدرج بيفتح ويعرض تفاصيل وجهات', drawerText.length > body.length);
    await page.screenshot({ path: path.join(SHOTS, 'drawer.png'), fullPage: false });
    await page.keyboard.press('Escape').catch(() => {});
  } else {
    console.log('  [info] مفيش منشورات — الدرج اتحقق منه في اختبار محلي');
  }

  console.log('\n[6] الموبايل 390px');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  check('مفيش تمرير أفقي', overflow.scrollWidth <= overflow.clientWidth + 2, JSON.stringify(overflow));
  await page.screenshot({ path: path.join(SHOTS, 'mobile-390.png'), fullPage: true });

  console.log('\n[7] شبكة + كونسول');
  check('مفيش فشل في endpoints النشر', apiFailures.length === 0, apiFailures.slice(0, 5).join(' | '));
  const relevant = consoleErrors.filter(
    (t) => !/favicon|ResizeObserver|DevTools|WebSocket|websocket|aria-|third-party|Failed to load resource/i.test(t)
  );
  check('مفيش أخطاء كونسول', relevant.length === 0, relevant.slice(0, 3).join(' | '));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, 'desktop.png'), fullPage: true });

  await browser.close();
  console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
  console.log(`screenshots: ${SHOTS}`);
  if (failures.length) {
    console.log(failures.map((f) => ` - ${f}`).join('\n'));
    process.exit(1);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error('UNCAUGHT', error);
  process.exit(1);
});
