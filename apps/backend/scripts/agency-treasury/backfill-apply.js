/**
 * P4.2 — Backfill executor (سياسة صريحة، idempotent، dry-run افتراضي).
 *
 * بيعالج الدفعات التاريخية اللي اتسجلت في الوكالة قبل تفعيل الربط وملهاش سجل مالي.
 *
 * التشغيل:
 *   # قراءة فقط (افتراضي)
 *   node scripts/agency-treasury/backfill-apply.js --company=<id>
 *
 *   # كتابة — SUGGEST: سجلات اقتراح فقط، صفر حركة فلوس (آمن)
 *   node scripts/agency-treasury/backfill-apply.js --apply --mode=SUGGEST
 *
 *   # كتابة — AUTO_CONFIRM: بتحرّك فلوس الخزينة فعلاً (خطير) — محتاج تأكيد مزدوج
 *   node scripts/agency-treasury/backfill-apply.js --apply --mode=AUTO_CONFIRM --i-understand
 *
 * Idempotency: مفتاح كل دفعة = payment.id (financial_postings unique)، فالتشغيل المتكرر آمن.
 * مفيش تعديل على إعدادات الشركة — السياسة بتتمرر في الذاكرة فقط.
 */

const { cfg, getPrisma } = require('./harness');
const bridge = require('../../services/agencyFinanceBridgeService');

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback = null) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const APPLY = flag('apply');
const MODE = value('mode', '');
const UNDERSTAND = flag('i-understand');
const LIMIT = Math.max(1, Number(value('limit', '500')) || 500);
const AS_JSON = flag('json');
const companyId = value('company', cfg.companyId);

const parse = (raw) => {
  if (!raw) return {};
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return {};
  }
};
const money = (v) => Math.round((Number(v) || 0) * 100) / 100;

function collectPayments(agencyData) {
  const rows = [];
  const push = (client, archived) => {
    for (const payment of Array.isArray(client?.payments) ? client.payments : []) {
      if (!payment?.id) continue;
      rows.push({ payment, client: { id: client.id, name: client.name }, archived: Boolean(archived) });
    }
  };
  for (const client of Array.isArray(agencyData.clients) ? agencyData.clients : []) push(client, false);
  for (const entry of Array.isArray(agencyData.archive) ? agencyData.archive : []) {
    if (entry?.type === 'client' && entry.data) push(entry.data, true);
    if (entry?.type === 'payment' && entry.data) {
      push({ id: entry.parentId, name: entry.parentName, payments: [entry.data] }, true);
    }
  }
  return rows;
}

(async () => {
  if (!companyId) {
    console.error('❌ لازم --company=<companyId> أو MAXP_TEST_COMPANY_ID');
    process.exit(2);
  }
  if (APPLY && !['SUGGEST', 'AUTO_CONFIRM'].includes(MODE)) {
    console.error('❌ وضع الكتابة لازم --mode=SUGGEST أو --mode=AUTO_CONFIRM');
    process.exit(2);
  }
  if (APPLY && MODE === 'AUTO_CONFIRM' && !UNDERSTAND) {
    console.error('❌ AUTO_CONFIRM بيحرّك فلوس الخزينة فعلاً. أضف --i-understand لو متأكد.');
    process.exit(2);
  }

  const prisma = getPrisma();
  try {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { name: true, settings: true } });
    const settings = parse(company?.settings);
    const agencyData = settings?.agencyData || {};
    const finance = agencyData?.settings?.finance || {};
    const policy = {
      mode: APPLY ? MODE : 'OFF',
      defaultTreasuryAccountId: finance.defaultTreasuryAccountId || null,
      adsTreasuryAccountId: finance.adsTreasuryAccountId || null,
      autoPostEnabledAt: null, // backfill مش محتاج فترة سماح
      includeExtras: true,
      adSpendModel: finance.adSpendModel || 'CLIENT_DIRECT',
      expenseCategoryId: finance.expenseCategoryId || null,
    };

    const postings = await prisma.financialPosting.findMany({
      where: { companyId, sourceType: 'AGENCY_CLIENT_PAYMENT' },
      select: { sourceId: true },
    });
    const postedIds = new Set(postings.map((p) => String(p.sourceId)));
    const all = collectPayments(agencyData);
    const missing = all.filter((row) => !postedIds.has(String(row.payment.id)));

    const report = {
      company: { id: companyId, name: company?.name || null },
      storedPolicyMode: finance.mode || 'OFF',
      requestedMode: APPLY ? MODE : 'DRY_RUN',
      totals: {
        payments: all.length,
        alreadyPosted: all.length - missing.length,
        missing: missing.length,
        missingAmount: money(missing.reduce((sum, r) => sum + (Number(r.payment.amount) || 0), 0)),
      },
      results: { posted: 0, pending: 0, duplicates: 0, off: 0, errors: [] },
    };

    if (APPLY && missing.length) {
      for (const row of missing.slice(0, LIMIT)) {
        try {
          const res = await bridge.recordCollection(prisma, {
            companyId,
            client: row.client,
            payment: row.payment,
            userId: null,
            policy,
          });
          if (res.isDuplicate) report.results.duplicates += 1;
          else if (res.status === 'POSTED') report.results.posted += 1;
          else if (res.status === 'PENDING_CONFIRM') report.results.pending += 1;
          else report.results.off += 1;
        } catch (error) {
          report.results.errors.push({ paymentId: row.payment.id, error: error.message });
        }
      }
      const after = await prisma.financialPosting.count({
        where: { companyId, sourceType: 'AGENCY_CLIENT_PAYMENT' },
      });
      report.postingsAfter = after;
    }

    if (AS_JSON) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`company: ${report.company.name || companyId}`);
      console.log(`stored policy: ${report.storedPolicyMode} | run mode: ${report.requestedMode}`);
      console.log(
        `payments: ${report.totals.payments} | already posted: ${report.totals.alreadyPosted} | missing: ${report.totals.missing} (${report.totals.missingAmount})`,
      );
      if (APPLY) {
        console.log(
          `results → posted: ${report.results.posted} | pending suggestions: ${report.results.pending} | duplicates: ${report.results.duplicates} | off: ${report.results.off} | errors: ${report.results.errors.length}`,
        );
        report.results.errors.slice(0, 5).forEach((e) => console.log(`  ❌ ${e.paymentId}: ${e.error}`));
        console.log(`financial_postings after: ${report.postingsAfter}`);
      } else {
        console.log('ℹ️ قراءة فقط — مفيش أي كتابة. للتنفيذ: --apply --mode=SUGGEST (أو AUTO_CONFIRM + --i-understand).');
      }
      if (missing.length && !APPLY) {
        missing.slice(0, 10).forEach((r) =>
          console.log(`  • ${r.payment.month || '—'} · ${r.client.name || r.client.id} · ${money(r.payment.amount)} · ${r.payment.kind || '—'}`),
        );
      }
    }
    process.exitCode = report.results.errors.length ? 1 : 0;
  } catch (err) {
    console.error('❌ backfill failed:', err.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
})();
