/**
 * Read-only: find the click-path to /publishing in the live sidebar.
 * node scripts/publishing/find-nav.cjs
 */
const path = require('path');
const { chromium } = require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));

const APP = (process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');
const SHOTS = path.join(__dirname, 'shots-prod');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  await page.goto(`${APP}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 60000 });
  await page.locator('#email').fill(process.env.TEST_EMAIL);
  await page.locator('#password').fill(process.env.TEST_PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForFunction(() => !window.location.pathname.startsWith('/auth/login'), null, { timeout: 60000 });
  await page.waitForTimeout(4000);

  const links = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]')).map((a) => ({
      href: a.getAttribute('href'),
      text: (a.textContent || '').trim().slice(0, 40),
    }))
  );
  console.log('--- كل لينكات السايدبار الظاهرة دلوقتي (' + links.length + ')');
  links.slice(0, 40).forEach((l) => console.log(`  ${l.href}  ::  ${l.text}`));

  const hasPublishing = links.some((l) => (l.href || '').includes('/publishing'));
  console.log('\n/publishing موجود في السايدبار الحالي؟', hasPublishing);

  // جرّب تفتح قسم التسويق من الـ rail
  const marketingButton = page.locator('button:has-text("التسويق"), a:has-text("التسويق")').first();
  if (await marketingButton.count()) {
    await marketingButton.click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(2000);
    const after = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href]'))
        .map((a) => ({ href: a.getAttribute('href'), text: (a.textContent || '').trim().slice(0, 40) }))
        .filter((l) => (l.href || '').includes('publish') || (l.text || '').includes('نشر'))
    );
    console.log('\n--- لينكات النشر بعد فتح قسم التسويق');
    after.forEach((l) => console.log(`  ${l.href}  ::  ${l.text}`));
    await page.screenshot({ path: path.join(SHOTS, 'nav-marketing.png') });
  } else {
    console.log('\nمفيش زر اسمه التسويق ظاهر في الـ rail');
    const rail = await page.evaluate(() =>
      Array.from(document.querySelectorAll('nav a, nav button, aside a, aside button'))
        .map((el) => (el.textContent || '').trim().slice(0, 24))
        .filter(Boolean)
    );
    console.log('عناصر التنقل:', JSON.stringify(rail.slice(0, 30)));
  }

  await browser.close();
})();
