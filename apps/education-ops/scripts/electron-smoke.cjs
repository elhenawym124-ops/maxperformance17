// Exercises the real packaged Electron shell over CDP: preload bridge, allowlist, real login, education-app gate.
// Usage: set OPS_TEST_EMAIL / OPS_TEST_PASSWORD, launch the packaged exe with --remote-debugging-port=9237, then run.
const path = require('path');
const fs = require('fs');

const playwrightPath =
  process.env.PLAYWRIGHT_PATH || 'C:/Users/mokhtar/AppData/Local/Programs/nodejs/node_modules/playwright';
const { chromium } = require(playwrightPath);

const CDP = process.env.OPS_CDP || 'http://127.0.0.1:9237';
const SHOTS = path.resolve(__dirname, '../shots');
fs.mkdirSync(SHOTS, { recursive: true });

const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

(async () => {
  const browser = await chromium.connectOverCDP(CDP);
  const context = browser.contexts()[0];
  const page = context.pages()[0];
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  await page.waitForSelector('#login-email', { timeout: 15000 });
  const info = await page.evaluate(async () => ({
    title: document.title,
    version: await window.maxpOps.getVersion(),
    hasBridge: typeof window.maxpOps.request === 'function',
  }));
  console.log('shell:', JSON.stringify(info));
  assert(info.hasBridge && info.title === 'MaxP Education Ops', 'preload bridge/title missing');
  await page.screenshot({ path: path.join(SHOTS, '20-electron-login.png') });

  const forbidden = await page.evaluate(() =>
    window.maxpOps.request({ method: 'GET', path: '/api/v1/auth/me' })
  );
  console.log('forbidden path:', JSON.stringify(forbidden));
  assert(forbidden.ok === false && forbidden.error === 'مسار غير مسموح', 'allowlist did not block /auth/me');

  const email = process.env.OPS_TEST_EMAIL;
  const password = process.env.OPS_TEST_PASSWORD;
  assert(email && password, 'OPS_TEST_EMAIL / OPS_TEST_PASSWORD are required');

  // Wrong password must come back as a real server-side auth error through IPC.
  await page.fill('#login-email', email);
  await page.fill('#login-password', 'definitely-not-the-password');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=البريد الإلكتروني أو كلمة المرور غير صحيحة', { timeout: 20000 });
  console.log('wrong password -> server error shown');
  await page.screenshot({ path: path.join(SHOTS, '21-electron-login-error.png') });

  // Real login for a tenant whose education-app is expired -> gate must show.
  await page.fill('#login-password', password);
  await page.click('button[type=submit]');
  await page.waitForSelector('text=نظام إدارة المراكز التعليمية غير مفعّل', { timeout: 20000 });
  const gateVisible = await page.locator('text=نظام إدارة المراكز التعليمية غير مفعّل').isVisible();
  assert(gateVisible, 'education-app gate missing');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '22-electron-gate.png') });
  console.log('real login + education-app gate OK');

  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await page.waitForSelector('#login-email', { timeout: 10000 });
  console.log('logout -> login screen OK');

  await browser.close();
  if (errors.length) throw new Error(`renderer console errors:\n${errors.join('\n')}`);
  console.log('ELECTRON SMOKE PASSED');
})().catch((err) => {
  console.error('ELECTRON SMOKE FAILED:', err.message);
  process.exit(1);
});
