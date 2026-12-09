/**
 * تدقيق مالي (قراءة فقط) — الوكالة ↔ الخزينة.
 *
 *   node scripts/agency-treasury/reconcile.js
 *   node scripts/agency-treasury/reconcile.js --company=<companyId> --json
 *
 * بيطابق كل حركة تحصيل/عكس في الخزينة مع سجل `financial_postings`،
 * وأي فرق = mismatch. آمن على الإنتاج: مفيش أي كتابة.
 */

const { getPrisma, reconcile, cfg } = require('./harness');

function argValue(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : null;
}

(async () => {
  const companyId = argValue('company') || cfg.companyId || process.env.MAXP_TEST_COMPANY_ID || '';
  if (!companyId) {
    console.error('❌ لازم --company=<companyId> أو MAXP_TEST_COMPANY_ID');
    process.exit(2);
  }

  const prisma = getPrisma();
  try {
    const report = await reconcile(prisma, companyId);
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify({ companyId, ...report }, null, 2));
    } else {
      console.log(`company: ${companyId}`);
      console.log(`postings: ${report.stats.postings} | ledger rows: ${report.stats.ledgerRows}`);
      console.log(`posted IN: ${report.stats.postedIn} | reversed OUT: ${report.stats.postedOut} | net: ${report.stats.net}`);
      if (report.mismatches === 0) {
        console.log('✅ RECONCILED — صفر فروق');
      } else {
        console.log(`❌ ${report.mismatches} فروق:`);
        report.details.slice(0, 50).forEach((d) => console.log(`  - ${d}`));
      }
    }
    process.exitCode = report.mismatches === 0 ? 0 : 1;
  } catch (err) {
    console.error('❌ reconcile failed:', err.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
})();
