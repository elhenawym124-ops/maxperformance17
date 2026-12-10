/**
 * Production smoke — agency ↔ treasury link on a REAL tenant.
 *
 * سياسة الأمان (مختلفة عن التينانت التجريبي):
 *  - قراءة فقط في الأول، مع **حارس تينانت**: لو الشركة النشطة ≠ TARGET_COMPANY_SLUG
 *    السكربت بيوقف قبل أي كتابة.
 *  - اختبار كتابة واحد بصفر حركة فلوس: وضع SUGGEST → عميل مؤقت + دفعة 1
 *    (اقتراح، مفيش رصيد) → حذف الدفعة → أرشفة العميل → حذف نهائي للسجل →
 *    رجوع الوضع زي ما كان.
 *  - مفيش تأكيد ترحيل: الفلوس ما بتتحركش، ومفيش لمس أي بيانات عملاء حقيقية.
 *
 * المتغيرات (مفيش أي سر في الملف):
 *   TEST_EMAIL, TEST_PASSWORD            بيانات الحساب
 *   TARGET_COMPANY_ID, TARGET_COMPANY_SLUG  الشركة المطلوبة (إجباري)
 *   PROD_BASE (default https://maxp.online)
 *
 * التشغيل:
 *   node scripts/agency-treasury/prod-smoke.js
 */

const BASE = process.env.PROD_BASE || 'https://maxp.online';
const EMAIL = process.env.TEST_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD;
const COMPANY_ID = process.env.TARGET_COMPANY_ID || '';
const EXPECT_SLUG = process.env.TARGET_COMPANY_SLUG || '';

const state = {
  token: '',
  initialPolicyMode: null,
  initialCollectionsCount: 0,
  initialArchiveCount: 0,
  initialPostedCount: 0,
  testClientId: null,
  testPaymentId: null,
  policyChanged: false,
  arabicClientId: null,
};

const results = [];
function check(id, label, ok, extra) {
  results.push({ id, label, ok: Boolean(ok) });
  const suffix = extra === undefined ? '' : ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`;
  console.log(`${ok ? 'PASS' : 'FAIL'} [${id}] ${label}${suffix}`);
  return Boolean(ok);
}

async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (COMPANY_ID) headers['x-company-id'] = COMPANY_ID;
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, body: json };
}

const unwrap = (body) => body?.data ?? body;
const CURRENT_MONTH = new Date().toISOString().slice(0, 7);
const TODAY = new Date().toISOString().slice(0, 10);
const STAMP = Date.now();
const TEST_NAME = `QA-BRIDGE-${STAMP}`;
const ARABIC_NAME = 'اختبار ترميز عربي';

async function findArchiveEntry(clientId, namePrefix) {
  const archive = unwrap((await api('GET', '/agency/archive')).body) || {};
  const items = archive.items || [];
  return (
    items.find((e) => String(e.targetId) === String(clientId)) ||
    items.find((e) => String(e.name || '').startsWith(namePrefix)) ||
    null
  );
}

(async () => {
  if (!EMAIL || !PASSWORD || !COMPANY_ID || !EXPECT_SLUG) {
    console.error('❌ مطلوب: TEST_EMAIL, TEST_PASSWORD, TARGET_COMPANY_ID, TARGET_COMPANY_SLUG');
    process.exit(2);
  }
  console.log(`target: ${BASE} | company: ${COMPANY_ID} | expected slug: ${EXPECT_SLUG}`);

  try {
    const login = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
    state.token =
      login.body?.token || login.body?.accessToken || login.body?.data?.token || login.body?.data?.accessToken || '';
    check('A.01', 'login succeeds', login.status === 200 && Boolean(state.token));
    if (!state.token) throw new Error('login failed');

    const current = await api('GET', '/companies/current');
    const currentData = unwrap(current.body) || {};
    const company = currentData.company || currentData;
    check('A.02', 'correct tenant active (write guard)', company.slug === EXPECT_SLUG, { slug: company.slug });
    if (company.slug !== EXPECT_SLUG) throw new Error('wrong tenant — aborting before any write');

    const policyData = unwrap((await api('GET', '/agency/finance/policy')).body) || {};
    state.initialPolicyMode = policyData.policy?.mode ?? null;
    check('B.01', 'policy endpoint 200', Boolean(policyData.policy), state.initialPolicyMode);
    check('B.02', 'policy is OFF (feature dormant)', state.initialPolicyMode === 'OFF', state.initialPolicyMode);
    check('B.03', 'treasury app active', policyData.treasuryAppActive === true);
    check('B.04', 'treasury accounts present', (policyData.treasuryAccounts || []).length > 0, (policyData.treasuryAccounts || []).length);

    const collections = unwrap((await api('GET', '/agency/finance/collections')).body) || {};
    state.initialCollectionsCount = collections.summary?.count ?? 0;
    state.initialPostedCount = collections.summary?.postedCount ?? 0;
    check('C.01', 'collections endpoint 200', Boolean(collections.summary), collections.summary);
    check('C.02', 'zero money posted historically', state.initialPostedCount === 0, {
      postedCount: state.initialPostedCount,
      payments: state.initialCollectionsCount,
    });

    const invoices = unwrap((await api('GET', `/agency/invoices?month=${CURRENT_MONTH}`)).body) || {};
    const allPayments = (invoices.statements || []).flatMap((s) => s.payments || []);
    check('D.01', 'invoices endpoint 200', Boolean(invoices.summary), invoices.summary);
    check('D.02', 'payments expose treasuryStatus', allPayments.every((p) => 'treasuryStatus' in p), allPayments.length);
    check('D.03', 'no payment already posted', allPayments.every((p) => p.treasuryStatus !== 'POSTED'), [
      ...new Set(allPayments.map((p) => p.treasuryStatus)),
    ]);

    const archiveData = unwrap((await api('GET', '/agency/archive')).body) || {};
    state.initialArchiveCount = (archiveData.items || []).length;
    check('E.01', 'archive 200 + retention 30d', archiveData.retentionDays === 30, archiveData.retentionDays);

    // ── Arabic roundtrip (data integrity)
    const arabicRes = await api('POST', '/agency/clients', {
      name: ARABIC_NAME,
      pricingModel: 'RETAINER',
      baseRetainer: 0,
      status: 'LEAD',
      notes: 'QA encoding check',
    });
    state.arabicClientId = unwrap(arabicRes.body)?.id || null;
    const clientsList = unwrap((await api('GET', '/agency/clients')).body) || [];
    const created = (Array.isArray(clientsList) ? clientsList : clientsList.clients || []).find(
      (c) => c.id === state.arabicClientId,
    );
    check('F.01', 'arabic client name roundtrips exactly', created?.name === ARABIC_NAME, {
      stored: created?.name,
      expected: ARABIC_NAME,
    });
    if (state.arabicClientId) {
      await api('DELETE', `/agency/clients/${state.arabicClientId}`);
      const entry = await findArchiveEntry(state.arabicClientId, ARABIC_NAME);
      check('F.02', 'arabic test client purged', entry ? (await api('DELETE', `/agency/archive/${entry.id}`)).status === 200 : false);
      state.arabicClientId = null;
    }

    // ── SUGGEST write test (صفر حركة فلوس)
    const putPolicy = await api('PUT', '/agency/finance/policy', {
      mode: 'SUGGEST',
      defaultTreasuryAccountId: (policyData.treasuryAccounts || [])[0]?.id || null,
    });
    state.policyChanged = true;
    check('G.01', 'policy switched to SUGGEST', unwrap(putPolicy.body)?.policy?.mode === 'SUGGEST', putPolicy.status);

    const clientRes = await api('POST', '/agency/clients', {
      name: TEST_NAME,
      contactPerson: 'QA',
      pricingModel: 'RETAINER',
      baseRetainer: 1,
      status: 'LEAD',
      notes: 'temporary QA record — removed at the end of the test',
    });
    state.testClientId = unwrap(clientRes.body)?.id || null;
    check('G.02', 'temporary client created', Boolean(state.testClientId), state.testClientId);
    if (!state.testClientId) throw new Error('client fixture failed');

    const payRes = await api('POST', `/agency/clients/${state.testClientId}/payments`, {
      month: CURRENT_MONTH,
      amount: 1,
      method: 'CASH',
      kind: 'INVOICE',
      date: TODAY,
      reference: 'QA-BRIDGE-TEST',
      note: 'QA test payment — not real money',
    });
    state.testPaymentId = unwrap(payRes.body)?.id || null;
    check('G.03', 'test payment saved', payRes.status === 201 && Boolean(state.testPaymentId), payRes.status);
    check('G.04', 'staged PENDING_CONFIRM (no money moved)', payRes.body?.treasury?.status === 'PENDING_CONFIRM', payRes.body?.treasury);

    const cAfter = unwrap((await api('GET', `/agency/finance/collections?month=${CURRENT_MONTH}`)).body) || {};
    check('G.05', 'listed as pending', (cAfter.items || []).some((i) => i.paymentId === state.testPaymentId && i.status === 'PENDING_CONFIRM'));
    check('G.06', 'postedCount still unchanged', (cAfter.summary?.postedCount ?? -1) === 0, cAfter.summary?.postedCount);

    const invAfter = unwrap((await api('GET', `/agency/invoices?month=${CURRENT_MONTH}`)).body) || {};
    const stmt = (invAfter.statements || []).find((s) => s.clientId === state.testClientId);
    check('G.07', 'invoice statement shows pending treasury status', (stmt?.payments || []).some((p) => p.treasuryStatus === 'PENDING_CONFIRM'), {
      found: Boolean(stmt),
      treasury: stmt?.treasury,
    });

    const delPay = await api('DELETE', `/agency/clients/${state.testClientId}/payments/${state.testPaymentId}`);
    state.testPaymentId = null;
    check('H.01', 'test payment deleted', delPay.status === 200, delPay.status);
    const delClient = await api('DELETE', `/agency/clients/${state.testClientId}`);
    check('H.02', 'test client archived', delClient.status === 200, delClient.status);

    const entry = await findArchiveEntry(state.testClientId, TEST_NAME);
    check('H.03', 'test client found in archive', Boolean(entry), entry?.id);
    if (entry) check('H.04', 'permanent purge allowed (no money attached)', (await api('DELETE', `/agency/archive/${entry.id}`)).status === 200);
    state.testClientId = null;

    const restore = await api('PUT', '/agency/finance/policy', { mode: state.initialPolicyMode });
    state.policyChanged = false;
    check('H.05', 'policy restored', unwrap(restore.body)?.policy?.mode === state.initialPolicyMode, unwrap(restore.body)?.policy?.mode);

    const finalCollections = unwrap((await api('GET', '/agency/finance/collections')).body) || {};
    check('I.01', 'collections back to baseline', finalCollections.summary?.count === state.initialCollectionsCount, {
      before: state.initialCollectionsCount,
      after: finalCollections.summary?.count,
    });
    check('I.02', 'zero posted money', finalCollections.summary?.postedCount === 0, finalCollections.summary?.postedCount);
    const finalArchive = unwrap((await api('GET', '/agency/archive')).body) || {};
    check('I.03', 'archive back to baseline', (finalArchive.items || []).length === state.initialArchiveCount, {
      before: state.initialArchiveCount,
      after: (finalArchive.items || []).length,
    });
    const finalPolicy = unwrap((await api('GET', '/agency/finance/policy')).body) || {};
    check('I.04', 'final policy = original', finalPolicy.policy?.mode === state.initialPolicyMode, finalPolicy.policy?.mode);
  } catch (err) {
    console.error('\n❌ PROD SMOKE ERROR:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (state.testPaymentId && state.testClientId) {
        await api('DELETE', `/agency/clients/${state.testClientId}/payments/${state.testPaymentId}`);
        state.testPaymentId = null;
      }
      for (const [id, prefix] of [
        [state.testClientId, TEST_NAME],
        [state.arabicClientId, ARABIC_NAME],
      ]) {
        if (!id) continue;
        await api('DELETE', `/agency/clients/${id}`);
        const entry = await findArchiveEntry(id, prefix);
        if (entry) await api('DELETE', `/agency/archive/${entry.id}`);
      }
      state.testClientId = null;
      state.arabicClientId = null;
      if (state.policyChanged) await api('PUT', '/agency/finance/policy', { mode: state.initialPolicyMode || 'OFF' });
    } catch (cleanupErr) {
      console.error('⚠️ fallback cleanup error:', cleanupErr.message);
    }
    const failed = results.filter((r) => !r.ok);
    console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
    failed.forEach((f) => console.log(`  - FAILED [${f.id}] ${f.label}`));
    if (failed.length) process.exitCode = 1;
  }
})();
