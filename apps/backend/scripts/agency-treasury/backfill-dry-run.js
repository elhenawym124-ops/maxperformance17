/**
 * P4 — Backfill dry-run (قراءة فقط).
 *
 * بيقيس الفجوة التاريخية: دفعات مسجلة في الوكالة من غير سجل ترحيل مالي،
 * ويطلّع تقرير بالعدد والمبالغ وتوزيعها بالشهر ونوع الدفعة — **من غير أي كتابة**.
 *
 * التشغيل:
 *   node scripts/agency-treasury/backfill-dry-run.js --company=<companyId> [--json]
 *   أو MAXP_TEST_COMPANY_ID في البيئة
 *
 * التنفيذ الفعلي (P4.2) محتاج موافقة صريحة + تفعيل الوضع على SUGGEST/AUTO_CONFIRM.
 */

const { cfg, getPrisma } = require('./harness');

const argCompany = process.argv.find((a) => a.startsWith('--company='));
const companyId = argCompany ? argCompany.split('=').slice(1).join('=') : cfg.companyId;
const asJson = process.argv.includes('--json');

const parse = (raw) => {
  if (!raw) return {};
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return {};
  }
};
const money = (v) => Math.round((Number(v) || 0) * 100) / 100;

(async () => {
  if (!companyId) {
    console.error('❌ لازم --company=<companyId> أو MAXP_TEST_COMPANY_ID');
    process.exit(2);
  }

  const prisma = getPrisma();
  try {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true, name: true } });
    const settings = parse(company?.settings);
    const agencyData = settings?.agencyData || {};
    const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
    const archive = Array.isArray(agencyData.archive) ? agencyData.archive : [];
    const policy = agencyData?.settings?.finance || {};

    const postings = await prisma.financialPosting.findMany({
      where: { companyId, sourceType: { in: ['AGENCY_CLIENT_PAYMENT', 'AGENCY_PAYMENT_REVERSAL'] } },
      select: { sourceId: true, sourceType: true, status: true },
    });
    const postedIds = new Set(
      postings.filter((p) => p.sourceType === 'AGENCY_CLIENT_PAYMENT').map((p) => String(p.sourceId)),
    );

    const rows = [];
    const pushPayments = (client, archived) => {
      for (const payment of Array.isArray(client?.payments) ? client.payments : []) {
        if (!payment?.id) continue;
        rows.push({
          paymentId: String(payment.id),
          clientId: client.id,
          clientName: client.name,
          month: payment.month || null,
          amount: money(payment.amount),
          kind: payment.kind || null,
          archived: Boolean(archived),
          hasPosting: postedIds.has(String(payment.id)),
        });
      }
    };
    for (const client of clients) pushPayments(client, false);
    for (const entry of archive) {
      if (entry?.type === 'client' && entry.data) pushPayments(entry.data, true);
      if (entry?.type === 'payment' && entry.data) {
        pushPayments(
          { id: entry.parentId, name: entry.parentName, payments: [entry.data] },
          true,
        );
      }
    }

    const missing = rows.filter((r) => !r.hasPosting);
    const byMonth = {};
    for (const row of missing) {
      const key = row.month || 'unknown';
      byMonth[key] = byMonth[key] || { count: 0, amount: 0 };
      byMonth[key].count += 1;
      byMonth[key].amount = money(byMonth[key].amount + row.amount);
    }

    const report = {
      company: { id: companyId, name: company?.name || null },
      policyMode: policy.mode || 'OFF',
      wouldPostAutomatically: ['SUGGEST', 'AUTO_CONFIRM'].includes(policy.mode || 'OFF'),
      totals: {
        payments: rows.length,
        alreadyPosted: rows.length - missing.length,
        missingPostings: missing.length,
        missingAmount: money(missing.reduce((sum, r) => sum + r.amount, 0)),
      },
      byMonth: Object.entries(byMonth)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, v]) => ({ month, ...v })),
      sample: missing.slice(0, 20),
    };

    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`company: ${report.company.name || report.company.id}`);
      console.log(`policy mode: ${report.policyMode} (would post automatically: ${report.wouldPostAutomatically})`);
      console.log(
        `payments: ${report.totals.payments} | posted: ${report.totals.alreadyPosted} | missing postings: ${report.totals.missingPostings} (${report.totals.missingAmount})`,
      );
      if (report.byMonth.length) {
        console.log('by month:');
        report.byMonth.forEach((m) => console.log(`  ${m.month}: ${m.count} payment(s) — ${m.amount}`));
      }
      if (missing.length) {
        console.log(`sample (${report.sample.length}):`);
        report.sample.forEach((r) => console.log(`  ${r.month || '—'} · ${r.clientName || r.clientId} · ${r.amount} · ${r.kind || '—'}`));
      }
      console.log(report.totals.missingPostings === 0 ? '\n✅ لا توجد فجوة تاريخية' : '\nℹ️ دي قراءة فقط — مفيش أي كتابة. التنفيذ الفعلي محتاج موافقة (P4.2).');
    }
  } catch (err) {
    console.error('❌ backfill dry-run failed:', err.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
})();
