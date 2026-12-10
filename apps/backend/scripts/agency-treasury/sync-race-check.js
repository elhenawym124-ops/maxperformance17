/**
 * P0.5 — سباق «مزامنة الأداء» مقابل «تسجيل دفعة».
 *
 * الجزء (أ) حتمي: بيحاكي الكتابة القديمة (stale sync) ويطبّق مسار الدمج على DB حقيقي،
 *             ويثبت إن الدفعة اللي اتسجلت أثناء النافذة عاشت.
 * الجزء (ب) عشوائي: 15 زوج متزامن (دفعة + import-csv) على المسارات الحقيقية —
 *             بيكشف لو الكنترولر لسه بيكتب نسخة قديمة فوق الدفعة.
 *
 * env: MAXP_TEST_EMAIL / MAXP_TEST_PASSWORD / MAXP_TEST_COMPANY_ID (+ MAXP_API_BASE)
 * run: node scripts/agency-treasury/sync-race-check.js [--skip-http]
 */

const { cfg, requireConfig, api, login, makeChecker, getPrisma } = require('./harness');
const bridge = require('../../services/agencyFinanceBridgeService');
const { mergeSyncIntoClient } = require('../../services/agencySyncMergeService');

const MONTH = new Date().toISOString().slice(0, 7);
const DAY = new Date().toISOString().slice(0, 10);
const STAMP = Date.now();
const CLIENT_NAME = `QA-RACE-${STAMP}`;
const SKIP_HTTP = process.argv.includes('--skip-http');

const state = { token: '', clientId: null, paymentIds: [], settingsBackup: undefined };

function parseSettings(raw) {
  if (!raw) return {};
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return {};
  }
}

async function readAgencyData(prisma) {
  const company = await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
  return { settingsRaw: company?.settings ?? null, agencyData: parseSettings(company?.settings)?.agencyData || {} };
}

async function readClient(prisma, clientId) {
  const { agencyData } = await readAgencyData(prisma);
  return (agencyData.clients || []).find((c) => c.id === clientId) || null;
}

/** يكتب settings كاملة مع agencyData جوّه قفل الشركة (نفس مسار الكنترولر بعد الإصلاح). */
async function writeAgencyDataLocked(prisma, agencyData) {
  await bridge.withAgencyLock(prisma, cfg.companyId, async (tx) => {
    const company = await tx.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
    const settings = parseSettings(company?.settings);
    settings.agencyData = agencyData;
    await tx.company.update({ where: { id: cfg.companyId }, data: { settings: JSON.stringify(settings) } });
  });
}

async function csvImport(clientId) {
  const csv = [
    'Date,Campaign Name,Amount Spent,Purchases',
    `${MONTH}-01,Race,10,1`,
    `${MONTH}-02,Race,20,2`,
  ].join('\n');
  return api('POST', `/agency/clients/${clientId}/import-csv`, { csv }, state.token);
}

(async () => {
  requireConfig();
  const prisma = getPrisma();
  const { check, summary } = makeChecker();

  try {
    state.token = await login();
    const backup = await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } });
    state.settingsBackup = backup?.settings ?? null;

    const clientRes = await api(
      'POST',
      '/agency/clients',
      { name: CLIENT_NAME, pricingModel: 'RETAINER', baseRetainer: 1000, status: 'LEAD', notes: 'race fixture' },
      state.token,
    );
    state.clientId = clientRes.body?.data?.id || null;
    check('S.01', 'fixture client created', Boolean(state.clientId), clientRes.status);
    if (!state.clientId) throw new Error('client fixture failed');

    await api('PATCH', `/agency/clients/${state.clientId}/invoices/${MONTH}/status`, { isPaid: true }, state.token);

    // ─────────── الجزء (أ): إثبات حتمي لسباق stale-sync
    const staleSnapshot = await readClient(prisma, state.clientId); // «قراءة المزامنة» قبل الدفعة
    check('A.01', 'stale snapshot read before the payment', Boolean(staleSnapshot) && (staleSnapshot.payments || []).length === 0);

    const payRes = await api(
      'POST',
      `/agency/clients/${state.clientId}/payments`,
      { month: MONTH, amount: 400, method: 'CASH', kind: 'INVOICE', date: DAY, reference: 'RACE-A' },
      state.token,
    );
    const paymentId = payRes.body?.data?.id || null;
    if (paymentId) state.paymentIds.push(paymentId);
    check('A.02', 'payment recorded during the sync window', payRes.status === 201, payRes.status);

    // المزامنة تكمل على نسختها القديمة وتكتب بحقول الأداء فقط
    const syncedClient = JSON.parse(JSON.stringify(staleSnapshot));
    syncedClient.currentSpend = 900;
    syncedClient.monthlySales = 4000;
    syncedClient.monthlyOrders = 30;
    syncedClient.monthlyUnits = 35;
    syncedClient.dataSource = 'META';
    syncedClient.lastSyncedAt = new Date().toISOString();
    syncedClient.lastSyncSource = 'META';
    syncedClient.dailyLogs = [
      { id: 'dlog_race_1', date: `${MONTH}-01`, month: MONTH, adSpend: 10, salesRevenue: 0, ordersCount: 1, unitsSold: 0, source: 'META' },
      { id: 'dlog_race_2', date: `${MONTH}-02`, month: MONTH, adSpend: 20, salesRevenue: 0, ordersCount: 2, unitsSold: 0, source: 'META' },
    ];
    syncedClient.monthlyLogs = [{ month: MONTH, adSpend: 30, salesRevenue: 4000, ordersCount: 30, unitsSold: 35 }];
    syncedClient.updatedAt = new Date().toISOString();

    const { agencyData } = await readAgencyData(prisma); // طازج
    const freshClient = (agencyData.clients || []).find((c) => c.id === state.clientId);
    check('A.03', 'fresh copy already contains the payment (before merge)', (freshClient?.payments || []).length === 1);

    mergeSyncIntoClient(freshClient, syncedClient);
    await writeAgencyDataLocked(prisma, agencyData);

    const afterMerge = await readClient(prisma, state.clientId);
    check('A.04', 'payment survived the stale sync write (P0.5)', (afterMerge?.payments || []).some((p) => p.id === paymentId), {
      payments: (afterMerge?.payments || []).length,
    });
    check('A.05', 'performance was updated from the sync', afterMerge?.currentSpend === 900, afterMerge?.currentSpend);
    const monthLog = (afterMerge?.monthlyLogs || []).find((m) => m.month === MONTH);
    check('A.06', 'manual isPaid flag survived the rollup merge', monthLog?.isPaid === true, monthLog?.isPaid);
    check('A.07', 'synced month totals applied', monthLog?.adSpend === 30, monthLog?.adSpend);
    check('A.08', 'synced daily logs added', (afterMerge?.dailyLogs || []).filter((d) => String(d.source) === 'META').length === 2);

    // ─────────── الجزء (ب): إجهاد متزامن على المسارات الحقيقية
    if (!SKIP_HTTP) {
      const rounds = 15;
      const before = (await readClient(prisma, state.clientId))?.payments?.length || 0;
      const jobs = [];
      for (let i = 0; i < rounds; i += 1) {
        jobs.push(
          api(
            'POST',
            `/agency/clients/${state.clientId}/payments`,
            { month: MONTH, amount: 1 + i, method: 'CASH', kind: 'INVOICE', date: DAY, reference: `RACE-H${i}` },
            state.token,
          ).then((res) => {
            const id = res.body?.data?.id;
            if (id) state.paymentIds.push(id);
            return res.status === 201;
          }),
        );
        jobs.push(csvImport(state.clientId).then((res) => res.status === 200 || res.status === 201));
      }
      const outcomes = await Promise.all(jobs);
      const after = (await readClient(prisma, state.clientId))?.payments?.length || 0;
      check('B.01', `all ${rounds} concurrent payments landed`, after - before === rounds, {
        before,
        after,
        expected: rounds,
      });
      check('B.02', 'concurrent imports succeeded', outcomes.filter(Boolean).length >= rounds, outcomes.filter(Boolean).length);
    }
  } catch (err) {
    console.error('\n❌ RACE CHECK ERROR:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (state.paymentIds.length && state.clientId) {
        await api('DELETE', `/agency/clients/${state.clientId}`, undefined, state.token);
      }
      if (state.clientId) {
        const archive = await api('GET', '/agency/archive', undefined, state.token);
        const entry = (archive.body?.data?.items || []).find(
          (e) => String(e.targetId) === String(state.clientId) || String(e.name || '').startsWith('QA-RACE-'),
        );
        if (entry) await api('DELETE', `/agency/archive/${entry.id}`, undefined, state.token);
      }
    } catch (cleanupErr) {
      console.error('⚠️ client cleanup error:', cleanupErr.message);
    }
    try {
      if (state.settingsBackup !== undefined) {
        await prisma.company.update({ where: { id: cfg.companyId }, data: { settings: state.settingsBackup } });
      }
      await prisma.$disconnect().catch(() => {});
    } catch (cleanupErr) {
      console.error('⚠️ settings restore error:', cleanupErr.message);
    }
    const failed = summary();
    if (failed.failed.length) process.exitCode = 1;
  }
})();
