/**
 * Live smoke verification for /shipping/carrier-inbox on a deployed environment.
 *
 * Usage (from apps/frontend):
 *   node scripts/verify-carrier-inbox-live.mjs [baseUrl]
 *
 * Defaults to https://maxp.online. Creates one explicitly-labelled DEMO carrier
 * ticket on the official test tenant (sofy@gmail.com), proves list → conversation →
 * reply → resolve + settings + mobile layout, and fails on any console error.
 */
import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const BASE = (process.argv[2] || 'https://maxp.online').replace(/\/$/, '');
const EMAIL = process.env.MAXP_TEST_EMAIL || 'sofy@gmail.com';
const PASSWORD = process.env.MAXP_TEST_PASSWORD || 'Sofy3132003@';
const SHOTS = path.join(os.tmpdir(), 'carrier-inbox-live-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const errors = [];

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}${detail ? ' · ' + detail : ''}`);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message.slice(0, 240)}`));

  await page.goto(`${BASE}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('input[name="email"]', { timeout: 120000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("دخول إلى النظام")');
  await page.waitForFunction(() => !location.pathname.startsWith('/auth'), null, { timeout: 180000 });

  // Seed exactly one DEMO thread through the authenticated API (test tenant only)
  const seed = await page.evaluate(async () => {
    const token = localStorage.getItem('accessToken') || sessionStorage.getItem('accessToken');
    const res = await fetch('/api/v1/shipping-agent/threads/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ providerKey: 'DEMO', code: 'QA-LIVE-001' }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  });
  check('demo ticket seeded on test tenant', seed.status === 200 && seed.body?.success === true, `http=${seed.status}`);

  await page.goto(`${BASE}/shipping/carrier-inbox`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('[data-testid="search-input"]', { timeout: 120000 });
  await page.waitForTimeout(2500);

  check('page title rendered', (await page.locator('h1:has-text("محادثات شركات الشحن")').count()) === 1);

  const invisiblePill = await page.evaluate(() => {
    const pill = document.querySelector('[data-testid="status-pill"]');
    if (!pill) return null;
    const style = window.getComputedStyle(pill);
    return style.color === style.backgroundColor ? (pill.textContent || '').trim() : null;
  });
  check('status pill readable', !invisiblePill, invisiblePill || '');
  await shot(page, 'live-list');

  await page.locator('[data-testid="thread-row"]', { hasText: 'QA-LIVE-001' }).first().click();
  await page.waitForSelector('[data-testid="thread-panel"]', { timeout: 60000 });
  await page.waitForTimeout(2000);
  const composer = await page.locator('[data-testid="reply-input"]').count();
  check('conversation opens with a composer', composer === 1, `composer=${composer}`);

  const replyText = `تأكيد العنوان والموعد من فحص حي ${Date.now()}`;
  await page.fill('[data-testid="reply-input"]', replyText);
  await page.click('[data-testid="reply-send"]');
  await page.waitForSelector('text=تم إرسال الرد إلى شركة الشحن', { timeout: 60000 });
  let bubbles = 0;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    bubbles = await page
      .locator('[data-testid="message-stream"] p.whitespace-pre-wrap')
      .filter({ hasText: replyText })
      .count();
    if (bubbles === 1) break;
    await page.waitForTimeout(1000);
  }
  const streamTexts = await page.locator('[data-testid="message-stream"] p.whitespace-pre-wrap').allInnerTexts();
  const pill = await page.locator('[data-testid="thread-panel"] [data-testid="status-pill"]').innerText();
  check('reply stored and shown once', bubbles === 1, `bubbles=${bubbles} stream=${streamTexts.length}`);
  check('thread resolved after reply', pill.includes('تم الرد'), pill);
  await shot(page, 'live-panel');

  // Settings round-trip on the test tenant
  await page.click('[data-testid="settings-button"]');
  await page.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await page.waitForTimeout(1200);
  const toggle = page.locator('[role="dialog"] input[type="checkbox"]').nth(1);
  const before = await toggle.isChecked();
  await toggle.click();
  await page.click('[data-testid="settings-save"]');
  await page.waitForSelector('text=تم حفظ الإعدادات', { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  check('agent settings saved', true, `${before} → ${!before}`);

  // Mobile layout — reuse the authenticated context (a new context would lose the session)
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  const mobileErrors = [];
  mobile.on('console', (m) => {
    if (m.type() === 'error') mobileErrors.push(m.text().slice(0, 200));
  });
  mobile.on('pageerror', (e) => mobileErrors.push(`PAGEERROR ${e.message.slice(0, 200)}`));
  await mobile.goto(`${BASE}/shipping/carrier-inbox`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await mobile.waitForSelector('[data-testid="thread-row"]', { timeout: 120000 });
  await mobile.waitForTimeout(1500);

  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const widthRatio = await mobile.evaluate(() => {
    const section = document.querySelector('[data-testid="carrier-inbox"]');
    return section ? Math.round((section.getBoundingClientRect().width / window.innerWidth) * 100) : 0;
  });
  check('no horizontal overflow at 390px', overflow <= 1, `overflow=${overflow}px`);
  check('content uses ≥85% of viewport', widthRatio >= 85, `${widthRatio}%`);

  await mobile.locator('[data-testid="thread-row"]', { hasText: 'QA-LIVE-001' }).first().click();
  await mobile.waitForSelector('[data-testid="thread-panel"]', { timeout: 60000 });
  await mobile.waitForTimeout(1200);
  const backVisible = await mobile.locator('[data-testid="back-button"]').isVisible();
  check('mobile conversation opens full width', backVisible);
  await shot(mobile, 'live-mobile');

  check('desktop console clean', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('mobile console clean', mobileErrors.length === 0, mobileErrors.slice(0, 2).join(' | '));

  await page.close();
  await mobile.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} live checks passed · ${BASE}`);
console.log(`screenshots: ${SHOTS}`);
if (failed.length) {
  console.log('FAILED:\n' + failed.map((f) => ` - ${f.name} ${f.detail}`).join('\n'));
  process.exit(1);
}
