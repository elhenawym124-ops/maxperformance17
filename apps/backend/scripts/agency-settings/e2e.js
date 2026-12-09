/**
 * Agency Settings — API E2E على التينانت الرسمي (sofy@gmail.com).
 *
 *   $env:MAXP_TEST_EMAIL="sofy@gmail.com"
 *   $env:MAXP_TEST_PASSWORD="..."
 *   $env:MAXP_TEST_COMPANY_ID="cmvgsn2wg01mfjux20yv27uqv"
 *   node scripts/agency-settings/e2e.js
 *
 * بيكتب إعدادات مؤقتة ثم يرجعها زي ما كانت في finally — مفيش أي بيانات تفضل متغيرة.
 */

const { cfg, requireConfig, api, login, makeChecker } = require('../agency-treasury/harness');

const MONTH = new Date().toISOString().slice(0, 7);

(async () => {
  requireConfig();
  const { check, summary } = makeChecker();
  const token = await login();

  const before = await api('GET', '/agency/settings', undefined, token);
  check('S.00', 'settings endpoint reachable', before.status === 200 && before.body?.success === true, before.status);
  const original = before.body?.data?.settings;

  if (!original?.profile || !original?.billing || !original?.operations) {
    throw new Error('settings payload shape is invalid');
  }

  const marker = `E2E ${Date.now()}`;
  const next = {
    profile: {
      ...original.profile,
      agencyName: marker,
      legalName: 'E2E Legal',
      phone: '01000000000',
      email: 'e2e@example.com',
      website: 'https://example.com',
      address: 'E2E Address',
      taxId: 'TAX-E2E',
      commercialRegister: 'CR-E2E',
    },
    billing: {
      currency: 'USD',
      invoicePrefix: 'E2E',
      paymentTermsDays: 10,
      invoiceFooter: 'E2E footer',
    },
    operations: {
      approvalLinkExpiryDays: 30,
      budgetWarningPercent: 80,
      budgetCriticalPercent: 95,
    },
  };

  try {
    const put = await api('PUT', '/agency/settings', next, token);
    check('S.01', 'settings save accepted', put.status === 200 && put.body?.success === true, put.status);
    check('S.02', 'profile persisted', put.body?.data?.settings?.profile?.agencyName === marker, put.body?.data?.settings?.profile?.agencyName);
    check('S.03', 'billing persisted', put.body?.data?.settings?.billing?.invoicePrefix === 'E2E', put.body?.data?.settings?.billing?.invoicePrefix);
    check('S.04', 'operations persisted', put.body?.data?.settings?.operations?.budgetCriticalPercent === 95, put.body?.data?.settings?.operations?.budgetCriticalPercent);

    const after = await api('GET', '/agency/settings', undefined, token);
    check('S.05', 'settings read-back matches', after.body?.data?.settings?.profile?.agencyName === marker);

    const invoices = await api('GET', `/agency/invoices?month=${MONTH}`, undefined, token);
    check(
      'S.06',
      'invoice payload uses agency profile + currency',
      invoices.body?.data?.agency?.name === marker &&
        invoices.body?.data?.currency === 'USD' &&
        invoices.body?.data?.billing?.invoicePrefix === 'E2E',
      {
        agency: invoices.body?.data?.agency?.name,
        currency: invoices.body?.data?.currency,
        prefix: invoices.body?.data?.billing?.invoicePrefix,
      },
    );

    const overview = await api('GET', '/agency/overview', undefined, token);
    check(
      'S.07',
      'overview exposes pacing thresholds',
      overview.body?.data?.metrics?.budgetWarningPercent === 80 &&
        overview.body?.data?.metrics?.budgetCriticalPercent === 95,
      overview.body?.data?.metrics,
    );
  } finally {
    const restore = {
      profile: original.profile,
      billing: original.billing,
      operations: original.operations,
    };
    const restored = await api('PUT', '/agency/settings', restore, token);
    check('S.08', 'settings restored', restored.status === 200 && restored.body?.success === true, restored.status);
  }

  const result = summary();
  if (result.failed.length) process.exitCode = 1;
})();
