// UI smoke test against the dev renderer with its in-browser mock bridge.
// Usage: node scripts/ui-smoke.cjs  (expects `npm run dev:renderer` on :5188)
const path = require('path');
const fs = require('fs');

const playwrightPath =
  process.env.PLAYWRIGHT_PATH || 'C:/Users/mokhtar/AppData/Local/Programs/nodejs/node_modules/playwright';
const { chromium } = require(playwrightPath);

const BASE = process.env.OPS_URL || 'http://localhost:5188';
const SHOTS = path.resolve(__dirname, '../shots');
const EXECUTABLE =
  process.env.PLAYWRIGHT_EXECUTABLE ||
  'C:/Users/mokhtar/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe';
fs.mkdirSync(SHOTS, { recursive: true });

const step = (name) => console.log(`\n[STEP] ${name}`);

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1380, height: 880 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('dialog', (d) => d.accept());

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });

  step('Login page renders');
  await page.waitForSelector('#login-email');
  await page.screenshot({ path: path.join(SHOTS, '01-login.png') });

  step('Login + Today dashboard');
  await page.fill('#login-email', 'ops@codetreps.demo');
  await page.fill('#login-password', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=لوحة اليوم', { timeout: 15000 });
  await page.waitForSelector('text=خط حصص اليوم');
  await page.waitForTimeout(400);
  await page.waitForSelector('text=مهام اليوم');
  await page.waitForSelector('text=حضور مجموعات غير مسجل');
  await page.waitForSelector('text=وعود سداد مستحقة');
  await page.waitForSelector('text=متابعة الديمو داي');
  await page.waitForSelector('text=شكاوى وملاحظات مفتوحة');
  await page.screenshot({ path: path.join(SHOTS, '02-today.png') });
  const kpiText = await page.locator('section').first().innerText();
  if (!kpiText.includes('1,500')) errors.push('Today KPI missing daily collection 1,500');

  step('Demo-day follow-up drawer');
  await page.getByRole('button', { name: 'عرض', exact: true }).click();
  await page.waitForSelector('text=كريم سمير');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '02d-demo-followup.png') });
  await page.getByRole('button', { name: 'تحويل لطالب' }).first().click();
  await page.waitForSelector('#convert-package');
  await page.screenshot({ path: path.join(SHOTS, '02d1-convert-dialog.png') });
  await page.getByRole('button', { name: 'تأكيد التحويل' }).click();
  await page.waitForSelector('text=تم تحويل العميل المحتمل إلى طالب بنجاح');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '02d2-demo-converted.png') });
  await page.locator('aside').last().getByRole('button', { name: 'إغلاق' }).first().click();
  await page.waitForTimeout(300);

  step('Repeated absence follow-up');
  await page.waitForSelector('text=غياب متكرر يحتاج متابعة');
  await page.getByRole('button', { name: 'مراجعة', exact: true }).click();
  await page.waitForSelector('text=ملك أحمد');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '02e-absence-alerts.png') });
  await page.locator('aside').last().getByRole('button', { name: 'إغلاق' }).first().click();
  await page.waitForTimeout(300);

  step('Repeated absence follow-up');
  await page.waitForSelector('text=غياب متكرر يحتاج متابعة');
  await page.getByRole('button', { name: 'مراجعة', exact: true }).click();
  await page.waitForSelector('text=ملك أحمد');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '02e-absence-alerts.png') });
  await page.locator('aside').last().getByRole('button', { name: 'إغلاق' }).first().click();
  await page.waitForTimeout(300);

  step('Daily closing report');
  await page.getByRole('button', { name: 'تقرير اليوم', exact: true }).click();
  await page.waitForSelector('text=تقرير إغلاق اليوم');
  await page.waitForSelector('text=الحصص والحضور');
  await page.waitForSelector('text=مدفوعات اليوم');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '02c-daily-report.png') });
  await page.emulateMedia({ media: 'print' });
  const printState = await page.evaluate(() => {
    const root = document.querySelector('.print-root');
    const overlay = document.querySelector('.print-overlay');
    if (!root || !overlay) return { ok: false, reason: 'missing report root' };
    const box = root.getBoundingClientRect();
    const style = getComputedStyle(root);
    return {
      ok: true,
      inRoot: Boolean(document.querySelector('#root .print-root')),
      directChild: overlay.parentElement === document.body,
      display: style.display,
      visibility: style.visibility,
      height: Math.round(box.height),
    };
  });
  if (
    !printState.ok ||
    printState.inRoot ||
    !printState.directChild ||
    printState.display === 'none' ||
    printState.visibility !== 'visible' ||
    printState.height < 100
  ) {
    errors.push(`print media layout is wrong: ${JSON.stringify(printState)}`);
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, '02c1-report-print.png'), fullPage: true });
  await page.emulateMedia({ media: 'screen' });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: 'تصدير Excel (CSV)' }).click(),
  ]);
  if (!download.suggestedFilename().startsWith('education-ops-report')) {
    errors.push(`CSV export filename wrong: ${download.suggestedFilename()}`);
  }
  await page.waitForSelector('text=تم حفظ التقرير');
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: 'تصدير PDF', exact: true }).click();
  await page.waitForFunction(
    () => /education-ops-report-\d{4}-\d{2}-\d{2}\.pdf/.test(document.body.innerText),
    null,
    { timeout: 15000 }
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '02c2-daily-report-pdf.png') });
  await page.locator('.print-root').getByRole('button', { name: 'إغلاق', exact: true }).click();
  await page.waitForTimeout(300);

  step('Assign a substitute teacher');
  await page.getByRole('button', { name: 'بديل', exact: true }).first().click();
  await page.waitForSelector('#sub-teacher');
  await page.selectOption('#sub-teacher', { label: 'أحمد فتحي' });
  await page.screenshot({ path: path.join(SHOTS, '02b-substitute-dialog.png') });
  await page.getByRole('button', { name: 'إسناد البديل' }).click();
  await page.waitForSelector('text=تم إسناد أحمد فتحي');
  await page.waitForTimeout(300);

  step('Confirm a scheduled private session');
  await page.getByRole('button', { name: 'تأكيد', exact: true }).first().click();
  await page.waitForSelector('text=تم تأكيد الحصة وخصم الساعات');

  step('Group attendance drawer + save');
  await page.getByRole('button', { name: 'تسجيل الحضور' }).first().click();
  await page.waitForSelector('text=حفظ الحضور');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '03-attendance-drawer.png') });
  await page.locator('aside select, aside input[type=checkbox]').first().waitFor({ state: 'attached' }).catch(() => {});
  const drawer = page.locator('aside').last();
  // Mark the first student absent via the segmented control.
  await drawer.getByRole('button', { name: 'غائب' }).first().click();
  await drawer.locator('#att-topic').fill('مراجعة المشاريع');
  await drawer.getByRole('button', { name: 'حفظ الحضور' }).click();
  await page.waitForSelector('text=تم تسجيل المحاضرة وتوثيق الحضور والغياب بنجاح');
  await page.waitForTimeout(300);

  step('Sessions page');
  await page.getByRole('button', { name: 'الحصص', exact: true }).click();
  await page.waitForSelector('h1:has-text("الحصص")');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '04-sessions.png') });

  step('Child check-in / check-out with pickup person (today group session)');
  await page.getByRole('button', { name: 'تسجيل الحضور' }).first().click();
  await page.waitForSelector('text=الكل حاضر');
  const checkinDrawer = page.locator('aside').last();
  await checkinDrawer.getByRole('button', { name: 'تسجيل دخول' }).first().click();
  await checkinDrawer.getByRole('button', { name: 'تسجيل خروج' }).first().waitFor({ timeout: 10000 });
  await checkinDrawer.getByRole('button', { name: 'تسجيل خروج' }).first().click();
  await checkinDrawer.getByPlaceholder('اسم مستلم الطفل').fill('والدة الطالب');
  await checkinDrawer.getByRole('button', { name: 'تأكيد الخروج' }).click();
  await page.waitForSelector('text=استلم: والدة الطالب');
  await page.screenshot({ path: path.join(SHOTS, '04b-checkin-out.png') });
  await checkinDrawer.getByRole('button', { name: 'إغلاق' }).first().click();
  await page.waitForTimeout(300);

  await page.getByRole('button', { name: 'فردية', exact: true }).click();
  const rowsAfterFilter = await page.locator('main .border-b.border-line-subdued').count();
  if (rowsAfterFilter === 0) errors.push('Private filter produced no rows');

  step('Reception search + student drawer + payment');
  await page.getByRole('button', { name: 'الاستقبال', exact: true }).click();
  await page.waitForSelector('h1:has-text("الاستقبال")');
  await page.waitForSelector('text=آدم مصطفى');

  step('New student from Reception');
  await page.getByRole('button', { name: 'طالب جديد' }).click();
  await page.waitForSelector('#ns-first');
  await page.fill('#ns-first', 'نور');
  await page.fill('#ns-last', 'الشافعي');
  await page.fill('#ns-grade', 'Grade 2');
  await page.fill('#ns-guardian', 'هاني الشافعي');
  await page.fill('#ns-guardian-phone', '01001112223');
  await page.getByRole('button', { name: 'تسجيل الطالب' }).click();
  await page.waitForSelector('text=تم تسجيل الطالب نور الشافعي');
  await page.waitForSelector('text=نور الشافعي');

  await page.fill('input[aria-label="بحث عن طالب"]', 'آدم');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, '05-reception.png') });
  await page.locator('tbody tr').first().click();
  await page.waitForSelector('text=الاشتراكات النشطة');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '06-student-drawer.png') });
  const studentDrawer = page.locator('aside').last();
  await studentDrawer.getByRole('button', { name: 'ملاحظة جديدة' }).click();
  await page.waitForSelector('#issue-title');
  await page.fill('#issue-title', 'متابعة من ملف الطالب');
  await page.fill('#issue-description', 'ملاحظة مرتبطة تلقائيًا');
  await page.screenshot({ path: path.join(SHOTS, '06b-student-linked-note-dialog.png') });
  await page.getByRole('button', { name: 'حفظ الملاحظة' }).click();
  await page.waitForSelector('text=تم تسجيل الملاحظة');
  await studentDrawer.getByText('متابعة من ملف الطالب').waitFor({ timeout: 15000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '06c-student-linked-note.png') });
  await page.getByRole('button', { name: 'تحصيل دفعة' }).first().click();
  await page.waitForSelector('#pay-amount');
  await page.screenshot({ path: path.join(SHOTS, '07-payment-dialog.png') });
  await page.getByRole('button', { name: 'تسجيل الدفع' }).click();
  await page.waitForSelector('text=تم تسجيل دفعة');
  await page.waitForTimeout(400);

  step('Payments page');
  await page.getByRole('button', { name: 'التحصيل', exact: true }).click();
  await page.waitForSelector('h1:has-text("التحصيل")');
  await page.waitForSelector('text=تحصيل اليوم');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '08-payments.png') });

  step('Cashier shift open and close');
  await page.getByRole('button', { name: 'فتح وردية', exact: true }).click();
  await page.waitForSelector('#shift-opening');
  await page.fill('#shift-opening', '200');
  await page.getByRole('button', { name: 'فتح الوردية', exact: true }).click();
  await page.waitForSelector('text=تم فتح الوردية');
  await page.waitForSelector('button:has-text("إغلاق الوردية")');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '08b-shift-open.png') });
  await page.getByRole('button', { name: 'إغلاق الوردية', exact: true }).click();
  await page.waitForSelector('#shift-closing');
  await page.getByRole('button', { name: 'تأكيد الإغلاق' }).click();
  await page.waitForSelector('text=تم إغلاق الوردية');
  await page.waitForTimeout(400);

  step('Follow-ups page + collect dues');
  await page.getByRole('button', { name: 'المتابعات', exact: true }).click();
  await page.waitForSelector('h1:has-text("المتابعات")');
  await page.waitForSelector('text=مستحقات الاشتراكات');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '09-followups.png') });
  await page.getByRole('button', { name: 'تجديدات المجموعات' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '10-followups-groups.png') });
  await page.getByRole('button', { name: 'تذكير', exact: true }).first().click();
  await page.waitForSelector('text=تم إرسال 1 تذكير');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'تحصيل', exact: true }).first().click();
  await page.waitForSelector('#pay-amount');
  await page.fill('#pay-amount', '100');
  await page.getByRole('button', { name: 'تسجيل الدفع' }).click();
  await page.waitForSelector('text=تم تسجيل دفعة');
  await page.waitForTimeout(400);

  step('Payment promises: create, list, mark kept');
  await page.getByRole('button', { name: /مستحقات الاشتراكات/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'تذكير', exact: true }).first().click();
  await page.waitForSelector('text=تم إرسال تذكير السداد');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'وعد', exact: true }).first().click();
  await page.waitForSelector('#promise-amount');
  await page.fill('#promise-notes', 'وعد اختبار');
  await page.getByRole('button', { name: 'حفظ الوعد' }).click();
  await page.waitForSelector('text=تم تسجيل وعد السداد');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /وعود السداد/ }).click();
  await page.waitForSelector('text=وعد اختبار');
  await page.screenshot({ path: path.join(SHOTS, '10b-promises.png') });
  await page.getByRole('button', { name: 'تم الالتزام' }).first().click();
  await page.waitForSelector('text=تم تحديث وعد السداد');
  await page.waitForTimeout(400);

  step('Ops issues: create and resolve');
  await page.getByRole('button', { name: /شكاوى وملاحظات/ }).click();
  await page.waitForSelector('text=شكوى من تأخر رد الاستقبال');
  await page.screenshot({ path: path.join(SHOTS, '10c-issues.png') });
  await page.getByRole('button', { name: 'ملاحظة جديدة' }).click();
  await page.waitForSelector('#issue-title');
  await page.fill('#issue-title', 'متابعة اختبار');
  await page.fill('#issue-description', 'ملاحظة تجريبية');
  await page.fill('#issue-student-search', 'سلمى');
  await page.waitForSelector('button:has-text("سلمى خالد")');
  await page.getByRole('button', { name: /سلمى خالد/ }).first().click();
  await page.getByRole('button', { name: 'حفظ الملاحظة' }).click();
  await page.waitForSelector('text=تم تسجيل الملاحظة');
  await page.waitForSelector('text=متابعة اختبار');
  await page
    .locator('tbody tr')
    .filter({ hasText: 'متابعة اختبار' })
    .getByText('سلمى خالد')
    .waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '10d-issue-created.png') });
  await page.getByRole('button', { name: 'تم الحل' }).first().click();
  await page.waitForSelector('text=تم تحديث الملاحظة');
  await page.waitForTimeout(400);

  step('Minimum desktop width (1080px) layout');
  await page.setViewportSize({ width: 1080, height: 680 });
  await page.getByRole('button', { name: 'لوحة اليوم', exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '11-today-1080.png') });
  await page.setViewportSize({ width: 1380, height: 880 });

  step('Logout + not-installed gate');
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await page.waitForSelector('#login-email');
  await page.fill('#login-email', 'noeducation@codetreps.demo');
  await page.fill('#login-password', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForSelector('text=نظام إدارة المراكز التعليمية غير مفعّل');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '12-not-installed.png') });

  await browser.close();

  if (errors.length) {
    console.error('\nFAILURES:');
    for (const e of errors) console.error(' -', e);
    process.exit(1);
  }
  console.log('\nUI SMOKE PASSED — no console errors, all flows verified.');
})().catch((err) => {
  console.error('\nSMOKE FAILED:', err);
  process.exit(1);
});
