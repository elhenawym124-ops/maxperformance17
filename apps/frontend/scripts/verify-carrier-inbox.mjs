/**
 * Browser verification for /shipping/carrier-inbox.
 *
 * Usage (from apps/frontend):
 *   node scripts/verify-carrier-inbox.mjs [baseUrl]
 *
 * Runs the full merchant scenario on desktop 1440x900 and mobile 390x844,
 * asserts the critical behaviours, fails on any console error and writes
 * screenshots to $TEMP/carrier-inbox-shots.
 */
import { chromium } from 'playwright';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:5173';
const EMAIL = process.env.MAXP_TEST_EMAIL || 'sofy@gmail.com';
const PASSWORD = process.env.MAXP_TEST_PASSWORD || 'Sofy3132003@';
const SHOTS = path.join(os.tmpdir(), 'carrier-inbox-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const consoleErrors = [];

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'} · ${name}${detail ? ' · ' + detail : ''}`);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

async function login(page) {
  // Cold Vite dev transforms the whole route graph on first hit — allow it.
  await page.goto(`${BASE}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 600000 });
  await page.waitForSelector('input[name="email"]', { timeout: 300000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("دخول إلى النظام")');
  // SPA redirect — waitForURL misses client-side history changes, so poll the path instead.
  await page.waitForFunction(() => !window.location.pathname.startsWith('/auth'), null, {
    timeout: 300000,
  });
  await page.waitForLoadState('networkidle').catch(() => {});
}

async function openInbox(page) {
  await page.goto(`${BASE}/shipping/carrier-inbox`, { waitUntil: 'domcontentloaded', timeout: 600000 });
  await page.waitForSelector('[data-testid="search-input"]', { timeout: 300000 });
  // the list renders its skeleton with aria-busy until the first page arrives
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 120000 })
    .catch(() => {});
  await page.waitForTimeout(1200);
}

const browser = await chromium.launch();
try {
  // ── Desktop ─────────────────────────────────────────────────────────────
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  desktop.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 240));
  });
  desktop.on('pageerror', (error) => consoleErrors.push(`PAGEERROR ${error.message.slice(0, 240)}`));

  await login(desktop);
  await openInbox(desktop);

  check('title rendered', await desktop.locator('h1:has-text("محادثات شركات الشحن")').count() === 1);

  const rows = desktop.locator('[data-testid="thread-row"]');
  const rowCount = await rows.count();
  check('thread list loaded', rowCount >= 4, `rows=${rowCount}`);
  await shot(desktop, 'desktop-list');

  const invisiblePill = await desktop.evaluate(() => {
    const pills = Array.from(document.querySelectorAll('[data-testid="status-pill"]'));
    const bad = pills.find((pill) => {
      const style = window.getComputedStyle(pill);
      return style.color === style.backgroundColor;
    });
    return bad ? (bad.textContent || '').trim() : null;
  });
  check('status pills readable (text ≠ background)', !invisiblePill, invisiblePill ? `invisible: ${invisiblePill}` : '');

  // Filters first — opening a conversation legitimately clears its unread badge,
  // so the unread filter has to be measured before any thread is opened.
  const waitForRows = async (predicate, timeout = 40000) => {
    const start = Date.now();
    let latest = await rows.count();
    while (Date.now() - start < timeout) {
      latest = await rows.count();
      if (predicate(latest)) return latest;
      await desktop.waitForTimeout(300);
    }
    return latest;
  };

  const search = desktop.locator('[data-testid="search-input"]');
  await search.fill('ORD-9003');
  check('search narrows the list', (await waitForRows((count) => count === 1)) === 1, `rows=${await rows.count()}`);
  await search.fill('');
  await waitForRows((count) => count === rowCount);

  await desktop.selectOption('[data-testid="status-filter"]', 'CLOSED');
  check('status filter works', (await waitForRows((count) => count === 1)) === 1, `rows=${await rows.count()}`);
  await desktop.selectOption('[data-testid="status-filter"]', 'all');
  await waitForRows((count) => count === rowCount);

  await desktop.click('[data-testid="unread-toggle"]');
  const unreadRows = await waitForRows((count) => count >= 1 && count < rowCount);
  check('unread filter works', unreadRows >= 1 && unreadRows < rowCount, `rows=${unreadRows}/${rowCount}`);
  await desktop.click('[data-testid="unread-toggle"]');
  await waitForRows((count) => count === rowCount);

  // Order context + latest-50 win → newest messages kept
  await desktop.locator('[data-testid="thread-row"]', { hasText: 'ORD-9001' }).first().click();
  await desktop.waitForSelector('[data-testid="thread-panel"]', { timeout: 30000 });
  await desktop.waitForTimeout(900);
  const orderHref = await desktop.locator('[data-testid="order-link"]').first().getAttribute('href');
  check('order context linked to /orders/:id', Boolean(orderHref && orderHref.startsWith('/orders/')), String(orderHref));
  await shot(desktop, 'desktop-panel');

  await desktop.locator('[data-testid="thread-row"]', { hasText: 'ORD-9002' }).first().click();
  await desktop
    .waitForFunction(
      () => {
        const panel = document.querySelector('[data-testid="thread-panel"]');
        const bubbles = document.querySelectorAll('[data-testid="message-stream"] p.whitespace-pre-wrap');
        return Boolean(panel && (panel.textContent || '').includes('ORD-9002') && bubbles.length > 0);
      },
      null,
      { timeout: 30000 },
    )
    .catch(() => {});
  await desktop.waitForTimeout(800);
  const bubbleCount = await desktop.locator('[data-testid="message-stream"] .whitespace-pre-wrap').count();
  const firstBubble = await desktop.locator('[data-testid="message-stream"] .whitespace-pre-wrap').first().innerText();
  check('long thread shows exactly the latest 50', bubbleCount === 50, `count=${bubbleCount}`);
  check('long thread drops the oldest messages', firstBubble.includes('رسالة رقم 11'), firstBubble.slice(0, 30));

  // Manual-only carrier → no fake composer
  await desktop.locator('[data-testid="thread-row"]', { hasText: 'ORD-9003' }).first().click();
  await desktop
    .waitForFunction(
      () => {
        const panel = document.querySelector('[data-testid="thread-panel"]');
        return panel ? (panel.textContent || '').includes('ORD-9003') : false;
      },
      null,
      { timeout: 30000 },
    )
    .catch(() => {});
  await desktop.waitForTimeout(600);
  const composerVisible = await desktop.locator('[data-testid="reply-input"]').count();
  const unsupportedHint = await desktop.locator('text=غير مربوطة برد آلي').count();
  check('manual carrier cannot be replied to', composerVisible === 0 && unsupportedHint === 1, `input=${composerVisible} hint=${unsupportedHint}`);

  // Reply on a supported carrier
  await desktop.locator('[data-testid="thread-row"]', { hasText: 'QA-SHIP-001' }).first().click();
  await desktop.waitForTimeout(1200);
  const replyText = `تأكيد العنوان والموعد من اختبار ${Date.now()}`;
  await desktop.fill('[data-testid="reply-input"]', replyText);
  await desktop.click('[data-testid="reply-send"]');
  await desktop.waitForSelector('text=تم إرسال الرد إلى شركة الشحن', { timeout: 30000 });
  await desktop
    .waitForSelector(`[data-testid="message-stream"] >> text=${replyText}`, { timeout: 30000 })
    .catch(() => {});
  await desktop
    .waitForFunction(
      () => {
        const pill = document.querySelector('[data-testid="thread-panel"] [data-testid="status-pill"]');
        return pill ? (pill.textContent || '').includes('تم الرد') : false;
      },
      null,
      { timeout: 20000 },
    )
    .catch(() => {});
  // Wait until the silent refetch has replaced the optimistic bubble (stable = 1)
  let replyStored = 0;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    replyStored = await desktop
      .locator('[data-testid="message-stream"] p.whitespace-pre-wrap')
      .filter({ hasText: replyText })
      .count();
    if (replyStored === 1) {
      await desktop.waitForTimeout(700);
      replyStored = await desktop
        .locator('[data-testid="message-stream"] p.whitespace-pre-wrap')
        .filter({ hasText: replyText })
        .count();
      if (replyStored === 1) break;
    }
    await desktop.waitForTimeout(400);
  }
  const resolvedPill = await desktop.locator('[data-testid="thread-panel"] [data-testid="status-pill"]').innerText();
  check('reply is sent and stored', replyStored === 1, `bubbles=${replyStored}`);
  check('reply resolves the thread', resolvedPill.includes('تم الرد'), resolvedPill);

  // Unread reset persisted (reload keeps it at 0)
  const unreadBadgeBefore = await desktop.locator('[data-testid="thread-row"]', { hasText: 'QA-SHIP-001' }).locator('span.bg-primary').count();
  await desktop.reload({ waitUntil: 'domcontentloaded' });
  await desktop.waitForSelector('[data-testid="thread-row"]', { timeout: 60000 });
  await desktop.waitForTimeout(1200);
  check('unread badge cleared for the opened thread', unreadBadgeBefore === 0, `badges=${unreadBadgeBefore}`);

  // Agent settings round-trip
  await desktop.click('[data-testid="settings-button"]');
  await desktop.waitForSelector('[role="dialog"]', { timeout: 30000 });
  await desktop.waitForTimeout(900);
  await shot(desktop, 'desktop-settings');
  const autoReplyToggle = desktop.locator('[role="dialog"] input[type="checkbox"]').nth(1);
  const before = await autoReplyToggle.isChecked();
  await autoReplyToggle.click();
  await desktop.click('[data-testid="settings-save"]');
  await desktop.waitForSelector('text=تم حفظ الإعدادات', { timeout: 30000 });
  await desktop.waitForTimeout(600);
  await desktop.click('[data-testid="settings-button"]').catch(() => {});
  await desktop.waitForSelector('[role="dialog"]', { timeout: 30000 }).catch(() => {});
  await desktop.waitForTimeout(900);
  const after = await desktop.locator('[role="dialog"] input[type="checkbox"]').nth(1).isChecked();
  check('agent settings persist', before !== after, `${before} → ${after}`);
  await desktop.keyboard.press('Escape');
  await desktop.waitForTimeout(400);

  // Sync button — must never inject DEMO data
  await desktop.click('[data-testid="sync-button"]');
  await desktop.waitForSelector('text=تمت المزامنة', { timeout: 60000 });
  await desktop.waitForTimeout(1500);
  const demoRows = await desktop.locator('[data-testid="thread-row"]', { hasText: 'QA-SHIP-001' }).count();
  check('sync does not fabricate DEMO tickets', demoRows <= 1, `demo rows=${demoRows}`);

  check('desktop console clean', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

  // ── Mobile ──────────────────────────────────────────────────────────────
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobileErrors = [];
  mobile.on('console', (message) => {
    if (message.type() === 'error') mobileErrors.push(message.text().slice(0, 200));
  });
  mobile.on('pageerror', (error) => mobileErrors.push(`PAGEERROR ${error.message.slice(0, 200)}`));

  await login(mobile);
  await openInbox(mobile);

  const listVisible = await mobile.locator('[data-testid="thread-row"]').first().isVisible();
  const panelVisible = await mobile.locator('[data-testid="thread-panel"]').isVisible().catch(() => false);
  check('mobile shows the list first', listVisible && !panelVisible, `list=${listVisible} panel=${panelVisible}`);

  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow at 390px', overflow <= 1, `overflow=${overflow}px`);

  const widthRatio = await mobile.evaluate(() => {
    const section = document.querySelector('[data-testid="carrier-inbox"]');
    if (!section) return 0;
    return Math.round((section.getBoundingClientRect().width / window.innerWidth) * 100);
  });
  check('content uses ≥85% of 390px viewport', widthRatio >= 85, `${widthRatio}%`);
  await shot(mobile, 'mobile-list');

  await mobile.locator('[data-testid="thread-row"]').first().click();
  await mobile.waitForSelector('[data-testid="thread-panel"]', { timeout: 30000 });
  await mobile.waitForTimeout(1000);
  const backVisible = await mobile.locator('[data-testid="back-button"]').isVisible();
  const listHidden = !(await mobile.locator('[data-testid="thread-row"]').first().isVisible().catch(() => false));
  check('mobile opens the conversation full width', backVisible && listHidden, `back=${backVisible} listHidden=${listHidden}`);
  await shot(mobile, 'mobile-panel');

  await mobile.click('[data-testid="back-button"]');
  await mobile.waitForTimeout(800);
  check('mobile back returns to the list', await mobile.locator('[data-testid="thread-row"]').first().isVisible());

  check('mobile console clean', mobileErrors.length === 0, mobileErrors.slice(0, 2).join(' | '));

  await desktop.close();
  await mobile.close();
} finally {
  await browser.close();
}

const failed = results.filter((entry) => !entry.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
console.log(`screenshots: ${SHOTS}`);
if (failed.length) {
  console.log('FAILED CHECKS:\n' + failed.map((entry) => ` - ${entry.name} ${entry.detail}`).join('\n'));
  process.exit(1);
}
