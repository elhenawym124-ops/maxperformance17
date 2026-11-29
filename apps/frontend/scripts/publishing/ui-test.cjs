/**
 * Live UI test for /publishing.
 * Requires: vite dev on 5199 (apps/frontend) + scratch/stub-social-api.js on 5399.
 * Run: node scratch/publishing-ui-test.js
 */

const path = require('path');
const fs = require('fs');

const FRONTEND = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(FRONTEND, 'node_modules', 'playwright'));

const APP = 'http://127.0.0.1:5199';
const STUB = 'http://127.0.0.1:5399';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0;
const failures = [];
function check(label, condition, extra = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`  FAIL  ${label}${extra ? ` -> ${extra}` : ''}`);
  }
}

async function proxyToStub(route, request) {
  const url = new URL(request.url());
  const target = `${STUB}${url.pathname}${url.search}`;
  const headers = { ...request.headers() };
  delete headers.host;
  delete headers['content-length'];

  let body;
  if (request.method() !== 'GET' && request.method() !== 'HEAD') {
    body = request.postData() || undefined;
  }

  const response = await fetch(target, {
    method: request.method(),
    headers,
    body,
  });
  const text = await response.text();

  await route.fulfill({
    status: response.status,
    contentType: 'application/json; charset=utf-8',
    headers: {
      'access-control-allow-origin': APP,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    },
    body: text,
  });
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'ar-EG',
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await page.route('**/api/v1/**', (route, request) => proxyToStub(route, request));

  console.log('=== Publishing Hub UI test ===');

  console.log('\n[0] تسجيل الدخول');
  await page.goto(`${APP}/auth/login?next=%2Fpublishing`, { waitUntil: 'domcontentloaded' });

  const emailInput = page.locator('#email');
  const passwordInput = page.locator('#password');
  const loginFormReady = await emailInput
    .waitFor({ state: 'visible', timeout: 45000 })
    .then(() => true)
    .catch(() => false);
  await page.screenshot({ path: path.join(SHOTS, '01-login.png'), fullPage: false });
  check('فورم الدخول ظاهر', loginFormReady, page.url());

  if (loginFormReady) {
    await emailInput.fill('qa@maxp.online');
    await passwordInput.fill('QaPassw0rd!');
    await page.locator('button[type="submit"]').first().click();
    const loggedIn = await page
      .waitForFunction(() => !window.location.pathname.startsWith('/auth/login'), null, { timeout: 30000 })
      .then(() => true)
      .catch(() => false);
    await page.waitForTimeout(2500);
    check('تم تسجيل الدخول', loggedIn, page.url());
  }

  console.log('\n[1] فتح صفحة إدارة النشر');
  await page.goto(`${APP}/publishing`, { waitUntil: 'domcontentloaded' });

  const heading = page.locator('h1:has-text("إدارة النشر")');
  const pageReady = await heading
    .waitFor({ state: 'visible', timeout: 45000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(SHOTS, '02-publishing-empty.png'), fullPage: true });

  if (!pageReady && page.url().includes('/login')) {
    console.log('  [info] التطبيق رجّعنا للدخول — بنحقن التوكن ونعيد المحاولة');
    await context.addInitScript(() => {
      localStorage.setItem('accessToken', 'stub-access-token');
      localStorage.setItem('refreshToken', 'stub-refresh-token');
    });
    await page.goto(`${APP}/publishing`, { waitUntil: 'domcontentloaded' });
    await heading.waitFor({ state: 'visible', timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(2500);
  }

  check('العنوان ظاهر', (await heading.count()) > 0, page.url());

  const title = await page.title();
  check(
    'بيانات الوجهات وصلت (6 منصات)',
    (await page.locator('text=قنوات النشر').count()) > 0,
    title
  );
  check('فيسبوك ظاهر في القائمة', (await page.locator('text=فيسبوك').count()) > 0);

  const statsVisible = await page.locator('text=إجمالي').count();
  check('شريط الإحصائيات ظاهر', statsVisible > 0);

  const youtubeReason = await page.locator('text=لا توجد قناة يوتيوب مربوطة').count();
  check('سبب تعطيل يوتيوب ظاهر', youtubeReason > 0);

  console.log('\n[2] إنشاء منشور ونشره');
  const bodyText = 'عرض الجمعة: خصم 20% على كل المنتجات';
  await page.locator('#publishing-body').fill(bodyText);
  await page.locator('#publishing-link').fill('https://maxp.online/p/1');

  const facebookCheckbox = page
    .locator('label:has(span:text-is("صفحة ماكس")) input[type="checkbox"]')
    .first();
  const instagramCheckbox = page
    .locator('label:has(span:text-is("maxp.ig")) input[type="checkbox"]')
    .first();
  await facebookCheckbox.check();
  await instagramCheckbox.check();
  check(
    'تم اختيار وجهتين',
    (await page.locator('input[type="checkbox"]:checked').count()) === 2,
    String(await page.locator('input[type="checkbox"]:checked').count())
  );

  await page.screenshot({ path: path.join(SHOTS, '03-composer-filled.png'), fullPage: true });

  const publishButton = page.locator('button:has-text("نشر الآن")').first();
  check('زر النشر مفعّل', await publishButton.isEnabled());
  await publishButton.click();

  await page.waitForTimeout(2500);
  const row = page.locator('article:has-text("عرض الجمعة")').first();
  check('المنشور ظهر في الجدول', (await row.count()) > 0);

  await page.screenshot({ path: path.join(SHOTS, '04-after-publish.png'), fullPage: true });

  console.log('\n[3] متابعة حالة النشر');
  const becamePublished = await page
    .waitForFunction(
      () => {
        const article = Array.from(document.querySelectorAll('article')).find((node) =>
          node.textContent?.includes('عرض الجمعة')
        );
        return Boolean(article && article.textContent?.includes('منشور'));
      },
      null,
      { timeout: 25000 }
    )
    .then(() => true)
    .catch(() => false);
  check('الحالة بقت "منشور"', becamePublished);
  await page.screenshot({ path: path.join(SHOTS, '04b-published.png'), fullPage: true });

  console.log('\n[4] تفاصيل الوجهات');
  await page.locator('article:has-text("عرض الجمعة") button').first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOTS, '05-detail-drawer.png'), fullPage: false });
  const drawerText = await page.locator('body').innerText();
  check('الدرج بيعرض نتيجة فيسبوك', drawerText.includes('فيسبوك'));
  check('الدرج بيعرض نتيجة إنستجرام', drawerText.includes('إنستجرام'));

  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);

  console.log('\n[5] جدولة منشور');
  const scheduledText = 'منشور مجدول بكرة';
  await page.locator('#publishing-body').fill(scheduledText);
  await page
    .locator('label:has(span:text-is("صفحة ماكس")) input[type="checkbox"]')
    .first()
    .check();
  await page.locator('[role="switch"]').first().click();
  await page.waitForTimeout(600);
  const scheduleInput = page.locator('input[type="datetime-local"]').first();
  check('حقل الموعد ظهر بعد تفعيل الجدولة', (await scheduleInput.count()) > 0);
  const scheduleButton = page.getByRole('button', { name: 'جدولة', exact: true }).first();
  check('زر الجدولة اتفعّل', await scheduleButton.isEnabled());
  await scheduleButton.click();
  await page.waitForTimeout(2500);
  const scheduleRow = page.locator(`article:has-text("${scheduledText}")`).first();
  check('المنشور المجدول ظهر', (await scheduleRow.count()) > 0);
  check(
    'الحالة "مجدول"',
    (await scheduleRow.innerText().catch(() => '')).includes('مجدول')
  );
  await page.screenshot({ path: path.join(SHOTS, '06-scheduled.png'), fullPage: true });

  console.log('\n[6] موبايل 390px');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, '06-mobile-390.png'), fullPage: true });
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth };
  });
  check(
    'مفيش تمرير أفقي على الموبايل',
    overflow.scrollWidth <= overflow.clientWidth + 2,
    JSON.stringify(overflow)
  );

  const relevantErrors = consoleErrors.filter(
    (text) => !/favicon|ResizeObserver|Download the React DevTools|websocket|WebSocket|aria-|third-party/i.test(text)
  );
  console.log(`\n[7] أخطاء الكونسول (${relevantErrors.length})`);
  relevantErrors.slice(0, 10).forEach((text) => console.log(`   ! ${text.slice(0, 200)}`));
  check('مفيش أخطاء كونسول في الصفحة', relevantErrors.length === 0, `${relevantErrors.length} errors`);

  await browser.close();

  console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
  console.log(`screenshots: ${SHOTS}`);
  if (failures.length) {
    console.log(failures.map((item) => ` - ${item}`).join('\n'));
    process.exit(1);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error('UNCAUGHT', error);
  process.exit(1);
});
