// Opens each portal app like its own user: start page, sign-in, every page of the portal, then closes and reopens it.
// The apps are test builds that open http://localhost:4793 (front.cjs), and <company>.localhost:4793 with a company code.
const path = require('path');
const { phone, root, accounts, note, sleep, adb, shell, shot, answerSystem, results, step, expect } = require('./phone.cjs');
const { _android } = require(path.join(root, 'apps/frontend/node_modules/playwright-core'));

phone.report = 'portals.md';
phone.prefix = 'portals-';
const folder = process.argv[2];

const byEmail = (who) => [['input[type=email], input[name=email]', accounts[who].email], ['input[type=password]', accounts[who].password]];
const PEOPLE = [
  { app: 'courier', who: 'courier', form: [['input[name=phone]', accounts.courier.phone], ['input[name=pin]', accounts.courier.pin]], pages: ['/courier-portal', '/courier-portal/custody'] },
  { app: 'customer', who: 'client', form: byEmail('client'), pages: ['', '/shipments', '/new', '/pickups', '/settlements', '/bulk'].map((page) => `/client-portal/shipping${page}`) },
  { app: 'parent', who: 'parent', form: byEmail('parent'), pages: ['dashboard', 'children', 'sessions', 'enrollments', 'wallet', 'buy-package'].map((page) => `/parent/${page}`), code: 't-co' },
  { app: 'portal', who: 'teacher', choice: 'المدرس', form: byEmail('teacher'), pages: ['dashboard', 'schedule', 'payments', 'availability'].map((page) => `/teacher/${page}`) },
];

(async () => {
  note(`# Portal apps, signed in, on Android ${shell('getprop ro.build.version.release').trim()}`);
  shell('settings put global hide_error_dialogs 1');
  adb('reverse', 'tcp:4793', 'tcp:4793');

  for (const { app, who, choice, form, pages, code } of PEOPLE) {
    phone.app = `online.maxp.${app}`;
    adb('install', '-r', `${folder}/${app}.apk`);
    const problems = new Set();
    let page;

    const start = async () => {
      shell(`am force-stop ${phone.app}`);
      shell(`am start -n ${phone.app}/online.maxp.portalshell.MainActivity`);
      await sleep(7000);
      await answerSystem(15, app, 2);
      const [device] = await _android.devices();
      page = await (await device.webView({ pkg: phone.app })).page();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (error) => problems.add(`page error on ${new URL(page.url()).pathname}: ${String(error).slice(0, 160)}`));
      page.on('response', (answer) => {
        if (answer.url().includes('/api/') && answer.status() >= 400) problems.add(`${answer.status()} ${answer.request().method()} ${new URL(answer.url()).pathname}`);
      });
      if (choice) await page.getByText(choice, { exact: true }).click();
    };
    const direct = async () => {
      await page.locator('#directPrimaryBtn:visible, #directFallbackBtn:visible').first().click();
      await page.waitForURL((url) => url.host === 'localhost:4793', { timeout: 40000 });
    };
    // Seconds until the page shows its content: no spinner, no grey blocks
    const filled = async () => {
      const from = Date.now();
      await page.waitForFunction(() => (document.body?.innerText || '').replace(/\s+/g, ' ').length > 40 && !document.querySelector('.animate-spin, .animate-pulse[class*="bg-"], [aria-busy=true]') && !document.body.innerText.includes('جاري التحميل'), null, { timeout: 45000 }).catch(() => {});
      return Math.round((Date.now() - from) / 1000);
    };
    const signIn = async () => {
      for (const [field, value] of form) {
        await page.locator(field).first().waitFor({ timeout: 40000 });
        await page.locator(field).first().fill(value);
      }
      await page.locator('button[type=submit]').first().click();
      await page.waitForURL((url) => !url.pathname.includes('login'), { timeout: 30000 });
      await sleep(4000);
    };

    await step(`${app}: sign in as ${who}`, async () => {
      await start();
      shot(`${app}-start`);
      await direct();
      await signIn();
      shot(`${app}-signed-in`);
      return new URL(page.url()).pathname;
    });

    await step(`${app}: every page opens`, async () => {
      const seen = [];
      for (const url of pages) {
        await page.goto(`${new URL(page.url()).origin}${url}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
        const slow = await filled();
        await sleep(2500);
        shot(`${app}${url.replaceAll('/', '-')}`);
        const here = new URL(page.url()).pathname;
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(here === url, `${url} went to ${here}`);
        seen.push(`${url.split('/').pop()}${wide > 1 ? ` (${wide}px too wide)` : ''}${slow > 8 ? ` (${slow}s to open)` : ''}`);
      }
      return seen.join(', ');
    });

    await step(`${app}: still signed in after closing the app`, async () => {
      await start();
      await direct();
      await page.waitForURL((url) => !url.pathname.includes('login'), { timeout: 25000 }).catch(() => {});
      await filled();
      await sleep(2500);
      shot(`${app}-reopened`);
      const here = new URL(page.url()).pathname;
      expect(!here.includes('login'), `asked to sign in again at ${here}`);
      return here;
    });

    if (code) {
      await step(`${app}: sign in through the company code`, async () => {
        shell(`pm clear ${phone.app}`);
        await start();
        await page.locator('#lookupInput').fill(code);
        await page.locator('#lookupBtn').click();
        await page.locator('#resultsList button').first().click();
        await page.waitForURL((url) => url.host === `${code}.localhost:4793`, { timeout: 40000 });
        await signIn();
        shot(`${app}-company-code`);
        return `${new URL(page.url()).host}${new URL(page.url()).pathname}`;
      });
      await step(`${app}: opens the saved company by itself`, async () => {
        await start();
        await page.waitForURL((url) => url.host === `${code}.localhost:4793`, { timeout: 40000 });
        await page.waitForURL((url) => !url.pathname.includes('login'), { timeout: 25000 }).catch(() => {});
        await filled();
        shot(`${app}-saved-company`);
        const here = new URL(page.url()).pathname;
        expect(!here.includes('login'), `asked to sign in again at ${here}`);
        return here;
      });
    }

    if (problems.size) note(`${app}, problems on the pages:\n${[...problems].map((problem) => `- ${problem}`).join('\n')}`);
  }

  const crashes = adb('logcat', '-d', '-b', 'crash').split('\n').filter((line) => /online\.maxp\.(courier|customer|parent|portal)/.test(line));
  note(`Crashes: ${crashes.length ? crashes.slice(0, 5).join(' | ') : 'none'}`);
  process.exit(results.every(([, passed]) => passed) ? 0 : 1);
})().catch((error) => {
  shot('stopped');
  note(`STOPPED: ${error.message}`);
  process.exit(1);
});
