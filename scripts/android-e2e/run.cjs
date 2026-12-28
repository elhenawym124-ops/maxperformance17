// Uses the employee app like a member of staff: signs in, checks in by location, prints, sends a voice message and calls.
// The app is a test build that opens http://localhost:4793 (front.cjs) instead of the live site.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { phone, root, OUT, SITE, accounts, note, sleep, adb, shell, shot, front, asked, answerSystem, results, step, expect, until, api } = require('./phone.cjs');

const { _android } = require(path.join(root, 'apps/frontend/node_modules/playwright-core'));
const { PrismaClient } = require(path.join(root, 'apps/backend/prisma/generated/postgresql_v2'));

const APP = 'online.maxp.app';
phone.app = APP;
const PHONE = '01000000000';
const db = new PrismaClient({ datasources: { db: { url: process.env.E2E_DATABASE_URL } } });

const place = async (longitude, latitude) => {
  for (let i = 0; i < 4; i++) {
    adb('emu', 'geo', 'fix', String(longitude), String(latitude));
    await sleep(700);
  }
};
const lastCall = () => db.callAttemptLog.findFirst({ where: { userId: 't-employee' }, orderBy: { createdAt: 'desc' } });

(async () => {
  note(`# Employee app, signed in, on Android ${shell('getprop ro.build.version.release').trim()}`);
  shell('settings put global hide_error_dialogs 1');
  adb('install', '-r', process.argv[2]);
  adb('reverse', 'tcp:4793', 'tcp:4793');
  adb('logcat', '-G', '16M');
  adb('logcat', '-c');
  await place(31.25, 30.06);
  const problems = new Set();
  let page;
  // A page that has just opened may be replaced while it is being taken over.
  const connect = async (label, tries = 3) => {
    try {
      await attach(label);
    } catch (error) {
      if (tries === 1) throw error;
      await sleep(5000);
      await connect(label, tries - 1);
    }
  };
  const attach = async (label) => {
    shell(`am start -n ${APP}/.MainActivity`);
    await sleep(8000);
    await answerSystem(30, label);
    const [device] = await _android.devices();
    page = await (await device.webView({ pkg: APP })).page();
    page.setDefaultTimeout(20000);
    // Playwright pretends that the page is always in front. The app has to notice when a call covers it.
    await (await page.context().newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: false });
    page.on('pageerror', (error) => problems.add(`page error: ${String(error).slice(0, 160)}`));
    page.on('response', (answer) => {
      if (answer.url().includes('/api/') && answer.status() >= 500) problems.add(`${answer.status()} ${answer.url().slice(SITE.length, SITE.length + 90)}`);
    });
  };
  await connect('start');

  const open = async (url, text) => {
    if (page.isClosed()) {
      problems.add(`the app was closed before ${url}: ${(shell(`dumpsys activity exit-info ${APP}`).match(/reason=.*/) || ['no reason given, the phone itself may have restarted'])[0].slice(0, 160)}`);
      await connect('reopened');
    }
    await page.goto(SITE + url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.getByText(text).first().waitFor({ timeout: 40000 });
    await sleep(2500);
  };
  let token;

  await step('sign in', async () => {
    await page.goto(`${SITE}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('input[type=password]').waitFor({ timeout: 60000 });
    await page.locator('input[type=email], input[name=email]').first().fill(accounts.employee.email);
    await page.locator('input[type=password]').fill(accounts.employee.password);
    await page.locator('button[type=submit]').click();
    await page.waitForURL((url) => !url.pathname.includes('login'), { timeout: 30000 });
    const answer = await api('POST', '/auth/login', null, accounts.employee);
    token = (answer.data || answer).token || (answer.data || answer).accessToken;
    await answerSystem(90, 'after-sign-in', 12); // the questions come one after the other, some of them late
    shot('signed-in');
    return `${asked.length} system screens so far`;
  });

  await step('check in from far away is refused with a clear reason', async () => {
    await place(31.25, 30.06);
    await open('/my-attendance', 'الوقت الحالي');
    await page.getByRole('button', { name: 'تسجيل حضور' }).click();
    await sleep(2000);
    await answerSystem(12, 'location');
    const attempt = await until(() => db.hrAttendanceAttempt.findFirst({ where: { userId: 't-employee' }, orderBy: { attemptedAt: 'desc' } }), 40, 'the server never heard from the app');
    await sleep(1500);
    shot('attendance-far');
    expect(attempt.result === 'GEOFENCE_FAILED', `server says ${attempt.result} at ${attempt.latitude},${attempt.longitude}`);
    return (await page.evaluate(() => (document.querySelector('[role=dialog], [data-sonner-toast]') || document.body).innerText.replace(/\s+/g, ' '))).slice(0, 160);
  });

  await step('check in at the office is recorded', async () => {
    await place(31.2358, 30.0445);
    await sleep(61000); // the page may reuse a position up to a minute old
    await place(31.2358, 30.0445);
    await open('/my-attendance', 'الوقت الحالي');
    await page.getByRole('button', { name: 'تسجيل حضور' }).click();
    const row = await until(() => db.attendance.findFirst({ where: { userId: 't-employee', checkIn: { not: null } } }), 30, 'no attendance was saved');
    await sleep(1500);
    shot('attendance-done');
    return `${row.status}, ${row.checkInMethod || row.method || ''}`;
  });

  for (const [button, name] of [['الفاتورة', 'invoice'], ['ورقة التجهيز', 'preparation-slip']]) {
    await step(`print the ${name}`, async () => {
      await open('/orders/t-order', PHONE);
      await page.getByRole('button', { name: button }).first().click();
      await until(() => front().includes('printspooler'), 25, 'the print screen did not open');
      await sleep(6000);
      shot(`print-${name}`);
      shell('input keyevent KEYCODE_BACK');
      await until(() => front().startsWith(`${APP}/`), 10, 'did not come back to the app');
    });
  }

  await step('send a voice message', async () => {
    await open('/facebook-inbox?conversationId=t-chat', 'عميل تجربة');
    await page.getByText('عميل تجربة').first().click();
    await page.getByRole('button', { name: 'تسجيل رسالة صوتية' }).first().click();
    await sleep(2000);
    await answerSystem(10, 'microphone');
    await sleep(5000);
    shot('voice-recording');
    await page.getByTitle('إرسال الفويس').click();
    const saved = await until(() => db.message.findFirst({ where: { conversationId: 't-chat', isFromCustomer: false } }), 25, 'the server never received the recording');
    const file = path.join(root, 'apps/backend/uploads/conversations', path.basename(saved.content));
    await sleep(2000);
    shot('voice-sent');
    const ffmpeg = require(path.join(root, 'apps/backend/node_modules/ffmpeg-static'));
    const [sound] = spawnSync(ffmpeg, ['-i', file], { encoding: 'utf8' }).stderr.match(/Duration: [\d:.]+|Audio: \w+/g)?.join(', ').match(/.*/) || [];
    expect(/\.(m4a|mp3)$/.test(file) && /Audio: (aac|mp3)/.test(sound), `saved as ${path.basename(file)} (${sound}), which Messenger does not play`);
    return `${path.extname(file)}, ${fs.statSync(file).size} bytes, ${sound}`;
  });

  // The emulator answers every call by itself after a moment, so "nobody answers" means hanging up before that.
  const talk = async (start, seconds) => {
    const before = (await lastCall())?.id;
    const busy = () => shell('dumpsys telephony.registry').includes('mCallState=2');
    await start();
    for (const end = Date.now() + 25000; !busy(); await sleep(100)) expect(Date.now() < end, 'the phone never dialled');
    if (seconds) {
      await sleep(3000);
      shot('calling');
      await sleep((seconds - 3) * 1000);
    }
    shell('input keyevent KEYCODE_ENDCALL');
    await until(() => !busy(), 15, 'the call did not end');
    const row = await until(async () => {
      const last = await lastCall();
      return last && last.id !== before && last.callStatus !== 'INITIATED' && last;
    }, 25, 'the result never reached the server');
    shot('call-ended');
    note(`recorded as ${row.callStatus}, ${row.durationSeconds}s, ${row.result}; the page still offers to call: ${await page.getByText('اتصل الآن').isVisible() ? 'YES' : 'no'}`);
    expect(!(await page.getByText('اتصل الآن').isVisible()), 'the page still offers to call');
    return row;
  };
  const describe = (row) => `${row.callStatus}, ${row.durationSeconds}s, ${row.result}`;

  for (const round of [1, 2, 3]) await step(`a call nobody answers, from the order on the phone, ${round}`, async () => {
    if (round > 1) await sleep(21000); // the server allows one call every 20 seconds
    await open('/orders/t-order', PHONE);
    const row = await talk(() => page.getByRole('button', { name: /اتصال بالعميل/ }).first().click(), 0);
    expect(row.callStatus === 'NO_ANSWER' && row.durationSeconds === 0, `recorded as ${describe(row)}`);
    return describe(row);
  });

  await step('an answered call, started from the computer', async () => {
    await sleep(21000);
    const row = await talk(async () => {
      const answer = await api('POST', '/telephony/initiate', token, { orderId: 't-order' });
      expect(answer.success, JSON.stringify(answer));
    }, 12);
    expect(row.callStatus === 'COMPLETED' && row.durationSeconds >= 7 && row.durationSeconds <= 14, `about 10 seconds of talk recorded as ${describe(row)}`);
    return describe(row);
  });

  await step('Back leaves the app after opening it', async () => {
    shell(`am force-stop ${APP}`);
    shell(`am start -n ${APP}/.MainActivity`);
    await sleep(20000);
    shot('opened-again');
    let presses = 0;
    for (; presses < 3 && front().startsWith(`${APP}/`); presses++) {
      shell('input keyevent KEYCODE_BACK');
      await sleep(3000);
    }
    expect(!front().startsWith(`${APP}/`), 'still open after 3 presses');
    return `${presses} presses`;
  });

  note(`## System screens a new employee sees\n${asked.map((entry) => `- ${entry.label}: ${entry.words} [${entry.top}]`).join('\n')}`);
  const crashes = adb('logcat', '-d', '-b', 'crash').split('\n').filter((line) => line.includes(APP));
  note(`Crashes: ${crashes.length ? crashes.slice(0, 5).join(' | ') : 'none'}`);
  if (problems.size) note(`Problems on the pages:\n${[...problems].map((problem) => `- ${problem}`).join('\n')}`);
  fs.writeFileSync(path.join(OUT, 'app-log.txt'), adb('logcat', '-d', '-t', '4000'));
  fs.writeFileSync(path.join(OUT, 'app-events.txt'), adb('logcat', '-d', '-s', 'MaxP_CallStateReceiver', 'MaxPTelephonyPlugin', 'Capacitor', 'Capacitor/Plugin', 'Capacitor/MaxPTelephonyPlugin', 'Capacitor/Console', 'AndroidRuntime'));
  process.exit(results.every(([, passed]) => passed) ? 0 : 1);
})().catch((error) => {
  shot('stopped');
  note(`STOPPED: ${error.message}`);
  process.exit(1);
});
