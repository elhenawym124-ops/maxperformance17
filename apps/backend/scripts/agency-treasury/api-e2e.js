/**
 * API E2E — agency ↔ treasury link (P0 + P1).
 *
 * الاستخدام:
 *   node scripts/agency-treasury/api-e2e.js
 *   (من داخل apps/backend، مع متغيرات MAXP_TEST_* — راجع harness.js)
 *
 * التغطية: 30+ فحص على المسارات الحقيقية، بما فيها الحالات السلبية،
 * والتدقيق المالي في آخر التشغيل.
 */

const {
  cfg,
  requireConfig,
  api,
  login,
  makeChecker,
  withFixture,
  purgePayment,
  reconcile,
  getPrisma,
} = require('./harness');

const MONTH = new Date().toISOString().slice(0, 7);
const DAY = new Date().toISOString().slice(0, 10);

async function main() {
  requireConfig();
  const prisma = getPrisma();
  const { check, summary } = makeChecker();

  let token = '';
  const created = { clientId: null, paymentIds: [] };

  try {
    // ── 0) بدون توكن: كل مسارات الوكالة لازم ترفض
    const unauth = await api('GET', '/agency/finance/policy');
    check('A.01', 'policy rejects anonymous request (401)', unauth.status === 401, `status=${unauth.status}`);

    token = await login();
    check('A.02', 'login works', Boolean(token));

    await withFixture(prisma, { balance: 5000 }, async ({ account }) => {
      // ── 1) السياسة الافتراضية
      const policy0 = await api('GET', '/agency/finance/policy', undefined, token);
      check('B.01', 'GET policy 200', policy0.status === 200, `status=${policy0.status}`);
      check('B.02', 'default mode = OFF', policy0.body?.data?.policy?.mode === 'OFF', policy0.body?.data?.policy?.mode);
      check('B.03', 'treasuryAppActive flag is boolean', typeof policy0.body?.data?.treasuryAppActive === 'boolean');
      check('B.04', 'treasuryAccounts is array', Array.isArray(policy0.body?.data?.treasuryAccounts));

      // ── 2) عميل اختباري
      const clientRes = await api('POST', '/agency/clients', { name: `E2E ${Date.now()}`, pricingModel: 'RETAINER', baseRetainer: 1000 }, token);
      created.clientId = clientRes.body?.data?.id;
      check('C.01', 'create client 201', clientRes.status === 201 && Boolean(created.clientId), `status=${clientRes.status}`);
      if (!created.clientId) throw new Error('client fixture failed');

      // ── 3) OFF => صفر أثر مالي
      const payOff = await api('POST', `/agency/clients/${created.clientId}/payments`, {
        month: MONTH, amount: 300, method: 'CASH', kind: 'INVOICE', date: DAY,
      }, token);
      created.paymentIds.push(payOff.body?.data?.id);
      check('D.01', 'payment saved while OFF (201)', payOff.status === 201, `status=${payOff.status}`);
      check('D.02', 'treasury response = OFF', payOff.body?.treasury?.status === 'OFF', payOff.body?.treasury);
      const rowsOff = await prisma.financialPosting.count({ where: { companyId: cfg.companyId, sourceId: payOff.body?.data?.id } });
      check('D.03', 'no financial posting row when OFF', rowsOff === 0, `rows=${rowsOff}`);

      // ── 4) تحققات الإدخال
      const badMonth = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: '2026-13-99', amount: 10 }, token);
      check('D.04', 'invalid month rejected (400)', badMonth.status === 400, `status=${badMonth.status}`);
      const zero = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: MONTH, amount: 0 }, token);
      check('D.05', 'zero amount rejected (400)', zero.status === 400, `status=${zero.status}`);
      const negative = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: MONTH, amount: -50 }, token);
      check('D.06', 'negative amount rejected (400)', negative.status === 400, `status=${negative.status}`);
      const unknownClient = await api('POST', '/agency/clients/cli_missing/payments', { month: MONTH, amount: 10 }, token);
      check('D.07', 'unknown client rejected (404)', unknownClient.status === 404, `status=${unknownClient.status}`);

      // ── 5) SUGGEST => اقتراح بدون فلوس
      const putSuggest = await api('PUT', '/agency/finance/policy', { mode: 'SUGGEST', defaultTreasuryAccountId: account.id }, token);
      check('E.01', 'PUT policy SUGGEST 200', putSuggest.status === 200 && putSuggest.body?.data?.policy?.mode === 'SUGGEST', `status=${putSuggest.status}`);

      const payPending = await api('POST', `/agency/clients/${created.clientId}/payments`, {
        month: MONTH, amount: 400, method: 'BANK', kind: 'INVOICE', date: DAY,
      }, token);
      const pendingId = payPending.body?.data?.id;
      created.paymentIds.push(pendingId);
      check('E.02', 'payment recorded as PENDING_CONFIRM', payPending.body?.treasury?.status === 'PENDING_CONFIRM', payPending.body?.treasury?.status);

      const balanceMid = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('E.03', 'balance untouched in SUGGEST', balanceMid === 5000, `balance=${balanceMid}`);

      const collections = await api('GET', `/agency/finance/collections?month=${MONTH}`, undefined, token);
      const item = (collections.body?.data?.items || []).find((i) => i.paymentId === pendingId);
      check('E.04', 'collections lists the pending item', item?.status === 'PENDING_CONFIRM', item?.status);
      check('E.05', 'collections summary counts pending', (collections.body?.data?.summary?.pendingCount || 0) >= 1, collections.body?.data?.summary);

      // ── 6) تأكيد الترحيل
      const confirmRes = await api('POST', `/agency/finance/collections/${pendingId}/confirm`, undefined, token);
      check('F.01', 'confirm 200 POSTED', confirmRes.status === 200 && confirmRes.body?.data?.status === 'POSTED', `status=${confirmRes.status}`);

      const balanceAfter = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('F.02', 'balance +400 exactly', balanceAfter === 5400, `balance=${balanceAfter}`);

      const ledgerRow = await prisma.treasuryTransaction.findFirst({ where: { treasuryAccountId: account.id, referenceId: pendingId } });
      check('F.03', 'ledger row type = COLLECTION', ledgerRow?.type === 'COLLECTION', ledgerRow?.type);
      check('F.04', 'ledger amount = 400', Number(ledgerRow?.amount) === 400, Number(ledgerRow?.amount));

      const dupConfirm = await api('POST', `/agency/finance/collections/${pendingId}/confirm`, undefined, token);
      check('F.05', 'duplicate confirm = 409 ALREADY_POSTED', dupConfirm.status === 409 && dupConfirm.body?.code === 'ALREADY_POSTED', `status=${dupConfirm.status}`);
      const balanceDup = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('F.06', 'duplicate confirm moved no money', balanceDup === 5400, `balance=${balanceDup}`);

      const voidPosted = await api('POST', `/agency/finance/collections/${pendingId}/void`, { reason: 'test' }, token);
      check('F.07', 'void after POSTED rejected (409)', voidPosted.status === 409, `status=${voidPosted.status}`);

      const confirmUnknown = await api('POST', '/agency/finance/collections/pay_does_not_exist/confirm', undefined, token);
      check('F.08', 'confirm unknown payment (404)', confirmUnknown.status === 404, `status=${confirmUnknown.status}`);

      // ── 7) الفواتير بتعرض حالة الترحيل
      const invoices = await api('GET', `/agency/invoices?month=${MONTH}`, undefined, token);
      const stmt = (invoices.body?.data?.statements || []).find((s) => s.clientId === created.clientId);
      const postedPayment = (stmt?.payments || []).find((p) => p.id === pendingId);
      check('G.01', 'statement exposes treasuryStatus=POSTED', postedPayment?.treasuryStatus === 'POSTED', postedPayment?.treasuryStatus);
      check('G.02', 'statement treasury.postedCount = 1', stmt?.treasury?.postedCount === 1, stmt?.treasury);
      check('G.03', 'invoice totals unaffected by treasury', Number(stmt?.totalAmount) > 0, stmt?.totalAmount);

      // ── 8) التدقيق المالي أثناء وجود ترحيل قائم
      const audit = await reconcile(prisma, cfg.companyId);
      check('H.01', 'reconciliation: zero mismatches', audit.mismatches === 0, audit.details.slice(0, 3));
      check('H.02', 'reconciliation: posted IN includes 400', Math.abs(audit.stats.postedIn - 400) < 0.01, audit.stats);

      // ── 9) حذف الدفعة => عكس
      const delRes = await api('DELETE', `/agency/clients/${created.clientId}/payments/${pendingId}`, undefined, token);
      check('I.01', 'delete payment 200', delRes.status === 200, `status=${delRes.status}`);
      check('I.02', 'delete returns reversed=true', delRes.body?.treasury?.reversed === true, delRes.body?.treasury);

      const balanceRev = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('I.03', 'balance restored to 5000', balanceRev === 5000, `balance=${balanceRev}`);

      const revRow = await prisma.treasuryTransaction.findFirst({
        where: { treasuryAccountId: account.id, referenceId: pendingId, type: 'COLLECTION_REVERSAL' },
      });
      check('I.04', 'COLLECTION_REVERSAL row exists (-400)', revRow && Number(revRow.amount) === -400, revRow ? Number(revRow.amount) : null);

      const auditAfter = await reconcile(prisma, cfg.companyId);
      check('I.05', 'reconciliation after reversal = 0 mismatches', auditAfter.mismatches === 0, auditAfter.details.slice(0, 3));
      check('I.06', 'reconciliation net back to 0', Math.abs(auditAfter.stats.net) < 0.01, auditAfter.stats);

      // ── 10) VOID على اقتراح قائم
      const payVoid = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: MONTH, amount: 150, method: 'CASH', date: DAY }, token);
      const voidId = payVoid.body?.data?.id;
      created.paymentIds.push(voidId);
      const voidRes = await api('POST', `/agency/finance/collections/${voidId}/void`, { reason: 'e2e reject' }, token);
      check('J.01', 'void pending suggestion 200', voidRes.status === 200 && voidRes.body?.data?.status === 'VOID', `status=${voidRes.status}`);
      const voidPosting = await prisma.financialPosting.findFirst({ where: { companyId: cfg.companyId, sourceId: voidId, sourceType: 'AGENCY_CLIENT_PAYMENT' } });
      check('J.02', 'posting marked VOID', voidPosting?.status === 'VOID', voidPosting?.status);
      const balanceVoid = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('J.03', 'void moved no money', balanceVoid === 5000, `balance=${balanceVoid}`);

      // ── 11) AUTO_CONFIRM بعد فترة السماح
      const putAuto = await api('PUT', '/agency/finance/policy', { mode: 'AUTO_CONFIRM' }, token);
      check('K.01', 'PUT policy AUTO_CONFIRM 200', putAuto.status === 200 && putAuto.body?.data?.policy?.mode === 'AUTO_CONFIRM', `status=${putAuto.status}`);
      const policyAfterAuto = await api('GET', '/agency/finance/policy', undefined, token);
      check(
        'K.02',
        'grace period keeps effective mode = SUGGEST',
        policyAfterAuto.body?.data?.modeEffective === 'SUGGEST' && policyAfterAuto.body?.data?.guard === 'SEVEN_DAY_GRACE',
        { effective: policyAfterAuto.body?.data?.modeEffective, guard: policyAfterAuto.body?.data?.guard, days: policyAfterAuto.body?.data?.daysRemaining },
      );

      // backdate the grace window (fixture-level, then restore by settings snapshot)
      const current = JSON.parse((await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } })).settings || '{}');
      current.agencyData = current.agencyData || {};
      current.agencyData.settings = current.agencyData.settings || {};
      current.agencyData.settings.finance = {
        ...(current.agencyData.settings.finance || {}),
        mode: 'AUTO_CONFIRM',
        defaultTreasuryAccountId: account.id,
        autoPostEnabledAt: new Date(Date.now() - 9 * 86400000).toISOString(),
      };
      await prisma.company.update({ where: { id: cfg.companyId }, data: { settings: JSON.stringify(current) } });

      const payAuto = await api('POST', `/agency/clients/${created.clientId}/payments`, { month: MONTH, amount: 600, method: 'WALLET', date: DAY }, token);
      const autoId = payAuto.body?.data?.id;
      created.paymentIds.push(autoId);
      check('K.03', 'AUTO posts immediately after grace', payAuto.body?.treasury?.status === 'POSTED', payAuto.body?.treasury?.status);

      const balanceAuto = Number((await prisma.treasuryAccount.findUnique({ where: { id: account.id } }))?.balance ?? 0);
      check('K.04', 'balance +600 in AUTO', balanceAuto === 5600, `balance=${balanceAuto}`);

      const auditAuto = await reconcile(prisma, cfg.companyId);
      check('K.05', 'reconciliation healthy in AUTO mode', auditAuto.mismatches === 0, auditAuto.details.slice(0, 3));

      // ── 12) عزل المستأجرين على مستوى البيانات
      const otherCompanyPostings = await prisma.financialPosting.count({
        where: { sourceId: pendingId, companyId: { not: cfg.companyId } },
      });
      check('L.01', 'no posting leaks to another company', otherCompanyPostings === 0, `rows=${otherCompanyPostings}`);

      // ── 13) تعايش مع ميزة الأرشيف (حذف على خطوتين: أرشفة ثم حذف نهائي)
      const archiveRes = await api('DELETE', `/agency/clients/${created.clientId}`, undefined, token);
      check('N.01', 'archive/delete client responds 200', archiveRes.status === 200, `status=${archiveRes.status}`);

      const afterArchive = await api('GET', `/agency/finance/collections?month=${MONTH}`, undefined, token);
      const stillVisible = (afterArchive.body?.data?.items || []).find((i) => i.paymentId === autoId);
      check('N.02', 'collections of archived client stay visible', Boolean(stillVisible), stillVisible ? { status: stillVisible.status, archived: stillVisible.archived } : null);
      check('N.03', 'archived flag set on the item', stillVisible?.archived === true, stillVisible?.archived);

      const auditArchived = await reconcile(prisma, cfg.companyId);
      check('N.04', 'reconciliation healthy after archive', auditArchived.mismatches === 0, auditArchived.details.slice(0, 3));

      // ── 14) حارس الحذف النهائي: سجل مؤرشف منتهي وفيه فلوس في الخزينة
      const settingsNow = JSON.parse(
        (await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } })).settings || '{}',
      );
      const archiveEntries = settingsNow?.agencyData?.archive || [];
      const clientEntry = archiveEntries.find(
        (e) => e.type === 'client' && String(e.targetId) === String(created.clientId),
      );
      check('P.01', 'archived client entry found', Boolean(clientEntry), clientEntry?.id);

      if (clientEntry) {
        // خلي السجل "منتهي" (40 يوم) عشان مسار الحذف التلقائي يشتغل
        clientEntry.archivedAt = new Date(Date.now() - 40 * 86400000).toISOString();
        await prisma.company.update({
          where: { id: cfg.companyId },
          data: { settings: JSON.stringify(settingsNow) },
        });

        // (أ) الـ lazy purge بيتشغّل على أي قراءة — لازم يحمي السجل
        const clientsAfterLazy = await api('GET', '/agency/clients', undefined, token);
        check('P.02', 'lazy purge request succeeds', clientsAfterLazy.status === 200, `status=${clientsAfterLazy.status}`);

        const settingsAfterLazy = JSON.parse(
          (await prisma.company.findUnique({ where: { id: cfg.companyId }, select: { settings: true } })).settings || '{}',
        );
        const entryAfterLazy = (settingsAfterLazy?.agencyData?.archive || []).find((e) => e.id === clientEntry.id);
        check('P.03', 'lazy purge kept the entry (money in treasury)', Boolean(entryAfterLazy));
        check('P.04', 'archived item still listed in collections', Boolean(
          (await api('GET', `/agency/finance/collections?month=${MONTH}`, undefined, token)).body?.data?.items?.find(
            (i) => i.archiveId === clientEntry.id,
          ),
        ));

        // (ب) الحذف اليدوي النهائي لازم يترفض
        const manualPurge = await api('DELETE', `/agency/archive/${clientEntry.id}`, undefined, token);
        check(
          'P.05',
          'manual permanent purge blocked with 409',
          manualPurge.status === 409 && manualPurge.body?.code === 'ARCHIVE_FINANCE_LOCKED',
          `status=${manualPurge.status} code=${manualPurge.body?.code}`,
        );

        const auditAfterGuard = await reconcile(prisma, cfg.companyId);
        check('P.06', 'reconciliation healthy after guard', auditAfterGuard.mismatches === 0, auditAfterGuard.details.slice(0, 3));
      }
    });
  } catch (err) {
    console.error('\n❌ API E2E crashed:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      for (const id of created.paymentIds.filter(Boolean)) await purgePayment(prisma, id);
      if (created.clientId) {
        await api('DELETE', `/agency/clients/${created.clientId}`, undefined, token).catch(() => {});
      }
      await prisma.$disconnect().catch(() => {});
    } catch (err) {
      console.error('teardown error:', err.message);
    }
  }

  const result = summary();
  if (result.failed.length) process.exitCode = 1;
}

main();
