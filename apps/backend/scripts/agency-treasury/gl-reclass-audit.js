/**
 * تدقيق تصنيف القيود المحاسبية القديمة (قراءة فقط).
 *
 * بيلمّ القيود اللي اتعملت قبل إصلاحات C.06/C.07/C.08:
 *   • تحصيل وكالة اتسجل كإيراد «مبيعات منتجات» (4101) بدل «إيرادات خدمات» (4103).
 *   • مصروف وكالة اتسجل على الحساب الافتراضي «رواتب وأجور» (5301).
 *   • قيود غير متوازنة (مدين ≠ دائن).
 *
 * مفيش أي كتابة — بيطلّع تقرير وتوصية. إعادة التصنيف (اختياري) = عكس القيد + إعادة ترحيله.
 *
 *   node scripts/agency-treasury/gl-reclass-audit.js --company=<id> [--json] [--limit=5000]
 */

const { cfg, getPrisma } = require('./harness');

const args = process.argv.slice(2);
const value = (name, fallback = null) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const companyId = value('company', cfg.companyId);
const asJson = args.includes('--json');
const LIMIT = Math.max(1, Number(value('limit', '5000')) || 5000);

const AGENCY_SOURCES = ['AGENCY_CLIENT_PAYMENT', 'AGENCY_CLIENT_EXPENSE', 'AGENCY_PAYMENT_REVERSAL', 'AGENCY_PAYOUT_REVERSAL'];
const REVENUE_EXPECTED_CODE = '4103';
const SERVICE_EXPENSE_DEFAULT = '5301';
const CATEGORY_EXPENSE_CODES = new Set(['5104', '5201', '5202', '5304', '5305', '120103']);

const money = (v) => Math.round((Number(v) || 0) * 100) / 100;

(async () => {
  if (!companyId) {
    console.error('❌ لازم --company=<companyId> أو MAXP_TEST_COMPANY_ID');
    process.exit(2);
  }
  const prisma = getPrisma();
  try {
    const entries = await prisma.journalEntry.findMany({
      where: {
        companyId,
        status: { not: 'VOID' },
        sourceType: { in: AGENCY_SOURCES },
      },
      include: { lines: { include: { account: { select: { code: true, name: true, type: true } } } } },
      orderBy: { createdAt: 'asc' },
      take: LIMIT,
    });

    const findings = [];
    const add = (kind, entry, detail) =>
      findings.push({
        kind,
        entryId: entry.id,
        entryNumber: entry.entryNumber || null,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        date: entry.date || entry.createdAt,
        amount: money(entry.lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0)),
        ...detail,
      });

    for (const entry of entries) {
      const debit = entry.lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
      const credit = entry.lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);

      if (Math.abs(money(debit) - money(credit)) > 0.009) {
        add('UNBALANCED', entry, { debit: money(debit), credit: money(credit) });
        continue;
      }

      const debitLine = entry.lines.find((l) => Number(l.debit) > 0);
      const creditLine = entry.lines.find((l) => Number(l.credit) > 0);

      if (entry.sourceType === 'AGENCY_CLIENT_PAYMENT') {
        const creditCode = creditLine?.account?.code || null;
        if (creditCode && creditCode !== REVENUE_EXPECTED_CODE) {
          // أمانات الإعلانات بتتسجل 210206 (التزام) — مسموح
          if (creditCode !== '210206') {
            add('REVENUE_MISCLASSIFIED', entry, {
              actualCode: creditCode,
              actualName: creditLine?.account?.name || null,
              expectedCode: REVENUE_EXPECTED_CODE,
            });
          }
        }
        continue;
      }

      if (entry.sourceType === 'AGENCY_CLIENT_EXPENSE') {
        const debitCode = debitLine?.account?.code || null;
        if (debitCode === SERVICE_EXPENSE_DEFAULT) {
          add('AGENCY_EXPENSE_ON_DEFAULT_SALARY', entry, {
            actualCode: debitCode,
            actualName: debitLine?.account?.name || null,
            note: 'مصروف وكالة على الحساب الافتراضي — غالبًا تصنيف قديم قبل C.07',
          });
        } else if (debitCode && !CATEGORY_EXPENSE_CODES.has(debitCode) && debitCode !== '110501' && debitCode !== '210206') {
          add('AGENCY_EXPENSE_UNKNOWN_ACCOUNT', entry, { actualCode: debitCode, actualName: debitLine?.account?.name || null });
        }
      }
    }

    const byKind = findings.reduce((acc, f) => {
      acc[f.kind] = (acc[f.kind] || 0) + 1;
      return acc;
    }, {});

    const report = {
      companyId,
      scannedEntries: entries.length,
      findings: findings.length,
      byKind,
      items: findings.slice(0, 50),
      recommendation:
        findings.length === 0
          ? '✅ مفيش قيود قديمة بتصنيف غلط.'
          : 'القيود القديمة مش بتتصحح تلقائيًا. لكل قيد: اعكسه (voidEntry) وأعد ترحيله بالكود الحالي — أو اتركه لو المبلغ غير جوهري وسجّل الفرق في ملاحظة مراجعة.',
    };

    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`company: ${companyId}`);
      console.log(`scanned agency journal entries: ${report.scannedEntries}`);
      console.log(report.findings === 0 ? '✅ صفر ملاحظات' : `❌ ${report.findings} ملاحظة: ${JSON.stringify(byKind)}`);
      report.items.slice(0, 15).forEach((f) =>
        console.log(`  • ${f.kind} · ${f.sourceType} #${f.sourceId} · ${f.amount} · ${f.actualCode || ''} ${f.expectedCode ? '→ ' + f.expectedCode : ''}`),
      );
      console.log(`\n${report.recommendation}`);
    }
    process.exitCode = report.findings === 0 ? 0 : 1;
  } catch (err) {
    console.error('❌ gl-reclass-audit failed:', err.message);
    process.exitCode = 2;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
})();
