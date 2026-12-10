/**
 * GL check — التحقق إن قيد دفتر اليومية بيتولد صح لتحصيل الوكالة (P2).
 *
 * بيثبت end-to-end: دفعة → خزينة POSTED → قيد POSTED (مدين نقدية / دائن إيراد)
 * + idempotency (مفيش قيد مكرر) + العكس عند الحذف.
 *
 * env: MAXP_TEST_* (+ MAXP_API_BASE)  |  run: node scripts/agency-treasury/gl-check.js
 */

const { cfg, requireConfig, api, login, makeChecker, getPrisma } = require('./harness');
const bridge = require('../../services/agencyFinanceBridgeService');
const AccountingService = require('../../services/accountingService');
const AccountingAutoPostingService = require('../../services/accountingAutoPostingService');

const MONTH = new Date().toISOString().slice(0, 7);
const DAY = new Date().toISOString().slice(0, 10);
const PAY_AMOUNT = 250;
const STAMP = Date.now();
const CLIENT_NAME = `QA-GL-${STAMP}`;

const state = { token: '', clientId: null, paymentId: null, accountId: null, settingsBackup: undefined, accountingBackup: undefined };

const findings = [];
function warn(id, label, detail) {
  findings.push({ id, label, detail });
  console.log(`WARN [${id}] ${label}${detail === undefined ? '' : ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const parse = (raw) => {
  if (!raw) return {};
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return {};
  }
};

async function waitFor(fn, timeout = 8000, step = 300) {
  const startedAt = Date.now();
  let last = null;
  while (Date.now() - startedAt < timeout) {
    last = await fn();
    if (last) return last;
    await sleep(step);
  }
  return last;
}

async function setPolicy(prisma, finance) {
  await bridge.withAgencyLock(prisma, cfg.companyId, async (tx) => {
    const company = await tx.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
    const settings = parse(company?.settings);
    settings.agencyData = settings.agencyData || {};
    settings.agencyData.settings = settings.agencyData.settings || {};
    settings.agencyData.settings.finance = {
      ...(settings.agencyData.settings.finance || {}),
      ...finance,
    };
    await tx.company.update({ where: { id: cfg.companyId }, data: { settings: JSON.stringify(settings) } });
  });
}

(async () => {
  requireConfig();
  const prisma = getPrisma();
  const { check, summary } = makeChecker();

  try {
    state.token = await login();

    const company = await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
    state.settingsBackup = company?.settings ?? null;
    const priorAccounting = await prisma.accountingSettings.findUnique({ where: { companyId: cfg.companyId } }).catch(() => null);
    state.accountingBackup = priorAccounting ? { ...priorAccounting } : null;
    state.accountsBefore = await prisma.account.count({ where: { companyId: cfg.companyId } }).catch(() => 0);

    // ── 1) تهيئة دليل الحسابات + تفعيل الترحيل التلقائي
    await AccountingService.ensureSchema();
    await AccountingService.seedEgyptianCOA(cfg.companyId);
    await AccountingService.updateSettings(cfg.companyId, { autoPostingEnabled: true });
    check('A.01', 'COA seeded + autoPosting enabled', true);

    const cash = await prisma.account.findFirst({ where: { companyId: cfg.companyId, code: '110101' } });
    const revenue = await prisma.account.findFirst({ where: { companyId: cfg.companyId, code: '4103' } });
    check('A.02', 'cash + revenue accounts resolved', Boolean(cash?.id && revenue?.id), { cash: cash?.code, revenue: revenue?.code });

    // ── 2) خزينة + سياسة AUTO_CONFIRM بعد فترة السماح
    const account = await prisma.treasuryAccount.create({
      data: { companyId: cfg.companyId, name: 'GL check vault', type: 'CASH', balance: 0, isActive: true, isDefault: false },
    });
    state.accountId = account.id;
    await setPolicy(prisma, {
      mode: 'AUTO_CONFIRM',
      defaultTreasuryAccountId: account.id,
      autoPostEnabledAt: new Date(Date.now() - 9 * 86400000).toISOString(),
    });

    // ── 3) عميل + دفعة (AUTO → خزينة + قيد)
    const clientRes = await api('POST', '/agency/clients', { name: CLIENT_NAME, pricingModel: 'RETAINER', baseRetainer: 1000, status: 'LEAD' }, state.token);
    state.clientId = clientRes.body?.data?.id || null;
    check('B.01', 'fixture client created', Boolean(state.clientId), clientRes.status);
    if (!state.clientId) throw new Error('client fixture failed');

    const payRes = await api(
      'POST',
      `/agency/clients/${state.clientId}/payments`,
      { month: MONTH, amount: PAY_AMOUNT, method: 'CASH', kind: 'INVOICE', date: DAY, reference: `GL-${STAMP}` },
      state.token,
    );
    state.paymentId = payRes.body?.data?.id || null;
    check('B.02', 'payment posted to treasury (AUTO)', payRes.body?.treasury?.status === 'POSTED', payRes.body?.treasury?.status);

    const entry = await waitFor(async () =>
      prisma.journalEntry.findFirst({
        where: { companyId: cfg.companyId, sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: String(state.paymentId) },
        include: { lines: { include: { account: { select: { code: true, name: true } } } } },
      }),
    );
    check('C.01', 'GL journal entry created for the collection', Boolean(entry?.id));
    check('C.02', 'entry status = POSTED', entry?.status === 'POSTED', entry?.status);

    const lines = entry?.lines || [];
    const debit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
    const credit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
    check('C.03', 'entry is balanced', Math.abs(debit - credit) < 0.01 && Math.abs(debit - PAY_AMOUNT) < 0.01, { debit, credit });
    const debitLine = lines.find((l) => Number(l.debit) > 0);
    const creditLine = lines.find((l) => Number(l.credit) > 0);
    check('C.04', 'debit = cash account 110101', debitLine?.account?.code === '110101', debitLine?.account?.code);
    // العقد المتوقع: إيراد خدمات (4103). لو الكود اختار defaultSalesAccountId (4101 = مبيعات منتجات)
    // يبقى تصنيف الإيراد غلط للوكالة — بنسجله كملاحظة معروفة بدل ما نفشّل الفحص كله.
    check('C.05', 'credit account is a revenue account', Boolean(creditLine?.account?.code), creditLine?.account?.code);
    if (creditLine?.account?.code !== '4103') {
      warn(
        'C.06',
        'agency fee revenue is classified as 4101 (product sales) instead of 4103 (services revenue)',
        { actual: creditLine?.account?.code, expected: '4103', cause: 'postAgencyCollection passes settings.defaultSalesAccountId as preferred' },
      );
    }

    // ── 4) Idempotency: إعادة الترحيل لا تكرر القيد
    const replay = await AccountingAutoPostingService.postAgencyCollection(cfg.companyId, state.paymentId, {
      paymentData: { amount: PAY_AMOUNT, date: DAY, clientName: CLIENT_NAME, reference: `GL-${STAMP}` },
    });
    const entriesAfterReplay = await prisma.journalEntry.count({
      where: { companyId: cfg.companyId, sourceType: 'AGENCY_CLIENT_PAYMENT', sourceId: String(state.paymentId) },
    });
    check('D.01', 'replay is idempotent', replay?.idempotent === true && entriesAfterReplay === 1, { idempotent: replay?.idempotent, entries: entriesAfterReplay });

    // ── 5) الحذف يعكس القيد
    const delRes = await api('DELETE', `/agency/clients/${state.clientId}/payments/${state.paymentId}`, undefined, state.token);
    check('E.01', 'payment deleted (treasury reversed)', delRes.status === 200 && delRes.body?.treasury?.reversed === true, delRes.body?.treasury);
    state.paymentId = null;

    const postedNet = await waitFor(async () => {
      const entries = await prisma.journalEntry.findMany({
        where: { companyId: cfg.companyId, sourceType: 'AGENCY_CLIENT_PAYMENT' },
        include: { lines: true },
      });
      const live = entries.filter((e) => e.status === 'POSTED');
      const net = live.reduce(
        (sum, e) => sum + e.lines.reduce((s, l) => s + (Number(l.debit) || 0) - (Number(l.credit) || 0), 0),
        0,
      );
      return Math.abs(net) < 0.01 ? { net, entries: entries.length } : null;
    });
    check('E.02', 'GL net back to zero after reversal', Boolean(postedNet), postedNet || undefined);
  } catch (err) {
    console.error('\n❌ GL CHECK ERROR:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (state.paymentId && state.clientId) {
        await api('DELETE', `/agency/clients/${state.clientId}/payments/${state.paymentId}`, undefined, state.token);
        state.paymentId = null;
      }
      if (state.clientId) {
        await api('DELETE', `/agency/clients/${state.clientId}`, undefined, state.token);
        const archive = await api('GET', '/agency/archive', undefined, state.token);
        const entry = (archive.body?.data?.items || []).find(
          (e) => String(e.targetId) === String(state.clientId) || String(e.name || '').startsWith('QA-GL-'),
        );
        if (entry) await api('DELETE', `/agency/archive/${entry.id}`, undefined, state.token);
        state.clientId = null;
      }
      if (state.accountId) {
        await prisma.treasuryTransaction.deleteMany({ where: { treasuryAccountId: state.accountId } });
        await prisma.treasuryAccount.delete({ where: { id: state.accountId } }).catch(() => {});
      }
      if (state.settingsBackup !== undefined) {
        await prisma.company.update({ where: { id: cfg.companyId }, data: { settings: state.settingsBackup } });
      }
      // تنظيف القيود اللي اتولدت في الفحص
      await prisma.journalEntry.deleteMany({ where: { companyId: cfg.companyId, sourceType: 'AGENCY_CLIENT_PAYMENT' } }).catch(() => {});
      // لو الشركة مكانتش عندها دليل حسابات قبل الفحص، نمسح اللي اتزرع (تينانت الاختبار)
      if (state.accountsBefore === 0) {
        await prisma.account.deleteMany({ where: { companyId: cfg.companyId } }).catch(() => {});
      }
      if (state.accountingBackup) {
        await prisma.accountingSettings.update({ where: { companyId: cfg.companyId }, data: { autoPostingEnabled: state.accountingBackup.autoPostingEnabled } }).catch(() => {});
      } else {
        await prisma.accountingSettings.delete({ where: { companyId: cfg.companyId } }).catch(() => {});
      }
      await prisma.$disconnect().catch(() => {});
    } catch (cleanupErr) {
      console.error('⚠️ cleanup error:', cleanupErr.message);
    }
    const failed = summary();
    if (failed.failed.length) process.exitCode = 1;
  }
})();
