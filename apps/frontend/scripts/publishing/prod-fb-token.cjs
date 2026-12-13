/**
 * Read-only: which Facebook token path would be used for this company.
 * node scripts/publishing/prod-fb-token.cjs
 */
const path = require('path');
const { chromium } = require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));

const APP = (process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${APP}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 60000 });
  await page.locator('#email').fill(process.env.TEST_EMAIL);
  await page.locator('#password').fill(process.env.TEST_PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForFunction(() => !window.location.pathname.startsWith('/auth/login'), null, { timeout: 60000 });

  const out = await page.evaluate(async () => {
    const token = localStorage.getItem('accessToken') || sessionStorage.getItem('accessToken') || '';
    const call = async (url) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' });
      let json = null;
      try { json = await res.json(); } catch (_) {}
      return { status: res.status, json };
    };
    return {
      suStatus: await call('/api/v1/facebook-system-user/status'),
      suPages: await call('/api/v1/facebook-system-user/pages'),
      fbPages: await call('/api/v1/integrations/facebook/pages'),
    };
  });

  const slim = (obj) => JSON.stringify(obj).slice(0, 1800);
  console.log('--- system-user /status', out.suStatus.status);
  console.log(slim(out.suStatus.json));
  console.log('\n--- system-user /pages', out.suPages.status);
  console.log(slim(out.suPages.json));
  console.log('\n--- integration /facebook/pages', out.fbPages.status);
  console.log(slim(out.fbPages.json));

  await browser.close();
})();
