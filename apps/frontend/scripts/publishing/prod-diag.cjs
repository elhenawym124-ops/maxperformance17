/**
 * Read-only diagnostic: what happened to the posts / targets on production.
 * node scripts/publishing/prod-diag.cjs
 */

const path = require('path');
const { chromium } = require(path.join(__dirname, '..', '..', 'node_modules', 'playwright'));

const APP = (process.env.APP_URL || 'https://maxp.online').replace(/\/+$/, '');

(async () => {
  const email = process.env.TEST_EMAIL;
  const password = process.env.TEST_PASSWORD;
  if (!email || !password) {
    console.error('need TEST_EMAIL / TEST_PASSWORD');
    process.exit(2);
  }

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${APP}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 60000 });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForFunction(() => !window.location.pathname.startsWith('/auth/login'), null, { timeout: 60000 });

  await page.goto(`${APP}/publishing`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.locator('h1:has-text("إدارة النشر")').waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(2000);

  const data = await page.evaluate(async () => {
    const token =
      localStorage.getItem('accessToken') ||
      sessionStorage.getItem('accessToken') ||
      localStorage.getItem('token') ||
      '';
    const call = async (url) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };
    const posts = await call('/api/v1/social-publishing/posts?limit=10');
    const targets = await call('/api/v1/social-publishing/targets');
    const stats = await call('/api/v1/social-publishing/stats');
    return { posts, targets, stats };
  });

  console.log('--- /targets', data.targets.status);
  const blocks = data.targets.json?.data || [];
  blocks.forEach((b) => {
    console.log(
      `  ${b.platform.padEnd(10)} available=${String(b.available).padEnd(5)} targets=${b.targets.length}` +
        (b.reason ? ` reason="${b.reason}"` : '') +
        (b.targets.length ? ` -> ${b.targets.map((t) => `${t.name} [${t.detail || '-'}]`).join(' | ')}` : '')
    );
  });

  console.log('--- /stats', data.stats.status, JSON.stringify(data.stats.json?.data || {}));

  console.log('--- /posts', data.posts.status);
  const posts = data.posts.json?.data || [];
  if (!posts.length) console.log('  (لا توجد منشورات)');
  posts.forEach((p) => {
    console.log(`  post ${p.id} status=${p.status} created=${p.createdAt} scheduled=${p.scheduledAt || '-'}`);
    (p.targets || []).forEach((t) => {
      console.log(
        `     - ${t.platform.padEnd(10)} ${String(t.status).padEnd(10)} attempts=${t.attempts}` +
          (t.externalId ? ` ext=${t.externalId}` : '') +
          (t.errorMessage ? `\n       ERR: ${t.errorMessage}` : '')
      );
    });
  });

  await browser.close();
})();
