'use strict';

/**
 * استهلاك أمانة الإعلانات — يومي.
 *
 * الفكرة: العميل بيحط فلوس إعلانات عند الوكالة (أمانة = التزام 210206).
 * كل ما ميتا/CSV/إدخال يدوي يسجل إنفاق ليوم معين، لازم:
 *   1) الفلوس تخرج من خزينة الأمانات (رصيد الخزينة ينقص).
 *   2) القيد المزدوج: مدين 210206 (الالتزام قلّ) / دائن النقدية (الفلوس خرجت).
 *
 * الضمانات:
 * - Idempotent لكل (عميل + يوم): السجل المالي financial_posting هو المفتاح
 *   الفريد (companyId, sourceType, sourceId)، فأي إعادة تشغيل ما بتضاعفش الحركة.
 * - تصحيح تلقائي: لو إنفاق اليوم اتغيّر (upsert من ميتا)، بنرحّل فرق (delta)
 *   بس، بالزيادة أو بالعكس.
 * - القيد في دفتر اليومية اختياري: بيتعمل بس لو تطبيق المحاسبة مفعّل
 *   والترحيل التلقائي مقفول/مفتوح حسب الإعدادات. الخزينة بتتحرك دايماً.
 */

const AccountingService = require('./accountingService');

const SOURCE_TYPE = 'AGENCY_AD_CONSUMPTION';
const ACCOUNTING_SLUGS = ['accounting', 'accounting-app'];
const CUSTODY_LIABILITY_CODE = '210206';

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

function treasuryCashFallback(treasuryType) {
  const type = String(treasuryType || 'CASH').toUpperCase();
  if (type === 'BANK') return { preferredKey: 'defaultBankAccountId', fallbackCode: '110201' };
  if (type === 'WALLET') return { preferredKey: null, fallbackCode: '110202' };
  if (type === 'CUSTODY') return { preferredKey: 'defaultBankAccountId', fallbackCode: '110201' };
  return { preferredKey: 'defaultCashAccountId', fallbackCode: '110101' };
}

async function resolveAccount(prisma, companyId, preferredAccountId, fallbackCode, fallbackType) {
  if (preferredAccountId) {
    const preferred = await prisma.account.findFirst({
      where: { id: preferredAccountId, companyId, isPostable: true, isActive: true },
    });
    if (preferred) return preferred.id;
  }
  if (fallbackCode) {
    const byCode = await prisma.account.findFirst({
      where: { companyId, code: String(fallbackCode).trim(), isPostable: true, isActive: true },
    });
    if (byCode) return byCode.id;
  }
  if (fallbackType) {
    const byType = await prisma.account.findFirst({
      where: { companyId, type: fallbackType, isPostable: true, isActive: true },
      orderBy: { code: 'asc' },
    });
    if (byType) return byType.id;
  }
  return null;
}

/** بوابة المحاسبة للتينانت (تطبيق مفعّل + ترحيل تلقائي). */
async function checkAccountingGate(prisma, companyId) {
  let appActive = false;
  try {
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        installedApps: {
          where: { status: { in: ['ACTIVE', 'TRIAL'] } },
          select: { app: { select: { slug: true } } },
        },
      },
    });
    appActive = (company?.installedApps || [])
      .map((ca) => ca?.app?.slug)
      .filter(Boolean)
      .some((slug) => ACCOUNTING_SLUGS.includes(slug));
  } catch (_) {
    appActive = false;
  }

  let settings = null;
  try {
    settings = await prisma.accountingSettings.findUnique({
      where: { companyId },
      select: { autoPostingEnabled: true, defaultCashAccountId: true, defaultBankAccountId: true },
    });
  } catch (_) {
    settings = null;
  }

  return { canPost: appActive && Boolean(settings?.autoPostingEnabled), settings };
}

/** إجمالي المستهلك المسجل لمفتاح معيّن (OUT موجب، IN سالب). */
async function consumedFor(prisma, companyId, keyPrefix) {
  const rows = await prisma.financialPosting.findMany({
    where: { companyId, sourceType: SOURCE_TYPE, sourceId: { startsWith: keyPrefix } },
    select: { amount: true, direction: true, status: true },
  });
  return money(
    rows.reduce((sum, row) => {
      if (row.status !== 'POSTED') return sum;
      const amount = Number(row.amount) || 0;
      return row.direction === 'IN' ? sum - amount : sum + amount;
    }, 0),
  );
}

/** قيد اليومية المقابل — غير حاجز: فشله ما بيوقفش حركة الخزينة. */
async function postLedger(prisma, { companyId, sourceId, date, amount, direction, treasuryType, clientName, userId, ledger = AccountingService }) {
  try {
    const gate = await checkAccountingGate(prisma, companyId);
    if (!gate.canPost) return { skipped: true, reason: 'ACCOUNTING_GATE_CLOSED' };

    const existing = await prisma.journalEntry.findFirst({
      where: { companyId, sourceType: SOURCE_TYPE, sourceId: String(sourceId), status: { not: 'VOID' } },
    });
    if (existing) return { skipped: true, idempotent: true, entryId: existing.id };

    const cashMap = treasuryCashFallback(treasuryType);
    const cashAccountId = await resolveAccount(
      prisma,
      companyId,
      cashMap.preferredKey ? gate.settings?.[cashMap.preferredKey] : null,
      cashMap.fallbackCode,
      'ASSET',
    );
    const liabilityAccountId = await resolveAccount(prisma, companyId, null, CUSTODY_LIABILITY_CODE, 'LIABILITY');
    if (!cashAccountId || !liabilityAccountId) return { skipped: true, reason: 'REQUIRED_ACCOUNTS_MISSING' };

    const isConsumption = direction === 'OUT';
    const label = `أمانة إعلانات${clientName ? ` — ${clientName}` : ''}`;

    const lines = isConsumption
      ? [
          { accountId: liabilityAccountId, debit: amount, credit: 0, narration: `استهلاك ${label}` },
          { accountId: cashAccountId, debit: 0, credit: amount, narration: `دفع إنفاق إعلاني من أمانة العميل` },
        ]
      : [
          { accountId: cashAccountId, debit: amount, credit: 0, narration: `إرجاع إنفاق إعلاني لأمانة العميل` },
          { accountId: liabilityAccountId, debit: 0, credit: amount, narration: `تصحيح ${label}` },
        ];

    const entry = await ledger.createEntry(
      companyId,
      {
        date: new Date(date || Date.now()),
        narration: isConsumption
          ? `ترحيل تلقائي: استهلاك أمانة إعلانات يوم ${date}`
          : `ترحيل تلقائي: تصحيح استهلاك أمانة إعلانات يوم ${date}`,
        sourceType: SOURCE_TYPE,
        sourceId: String(sourceId),
        status: 'POSTED',
        lines,
      },
      userId,
    );

    return { posted: true, entry };
  } catch (err) {
    console.error('❌ [AD-CUSTODY] GL posting failed:', err.message);
    return { skipped: true, error: err.message };
  }
}

/**
 * مزامنة استهلاك يوم/شهر لعميل واحد.
 * @returns {{changed:boolean, delta:number, sourceId?:string, consumed:number, desired:number}}
 */
async function syncBucket(prisma, { companyId, client, key, desired, date, account, policy, userId, ledger = AccountingService }) {
  const consumed = await consumedFor(prisma, companyId, key);
  const delta = money(Number(desired || 0) - consumed);
  if (Math.abs(delta) < 0.01) {
    return { changed: false, delta: 0, consumed, desired: money(desired) };
  }

  const existingCount = await prisma.financialPosting.count({
    where: { companyId, sourceType: SOURCE_TYPE, sourceId: { startsWith: key } },
  });
  const sourceId = `${key}#${existingCount + 1}`;
  const direction = delta > 0 ? 'OUT' : 'IN';
  const amount = money(Math.abs(delta));

  let newBalance = null;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.financialPosting.create({
        data: {
          companyId,
          sourceType: SOURCE_TYPE,
          sourceId,
          treasuryAccountId: account.id,
          direction,
          amount,
          status: 'POSTED',
          postedBy: userId || null,
          postedAt: new Date(),
          reference: `ADC-${sourceId}`,
          metadata: {
            kind: 'AD_CUSTODY_CONSUMPTION',
            clientId: client?.id || null,
            clientName: client?.name || null,
            date: date || null,
            desired: money(desired),
            consumedBefore: consumed,
          },
        },
      });

      const updated = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: direction === 'OUT' ? { decrement: amount } : { increment: amount } },
      });
      newBalance = money(updated.balance);

      await tx.treasuryTransaction.create({
        data: {
          companyId,
          treasuryAccountId: account.id,
          amount: direction === 'OUT' ? -amount : amount,
          type: direction === 'OUT' ? 'AD_CONSUMPTION' : 'AD_CONSUMPTION_REVERSAL',
          runningBalance: newBalance,
          referenceType: SOURCE_TYPE,
          referenceId: sourceId,
          description: direction === 'OUT'
            ? `استهلاك أمانة إعلانات${client?.name ? ` — ${client.name}` : ''} (${date || ''})`
            : `تصحيح استهلاك أمانة إعلانات${client?.name ? ` — ${client.name}` : ''} (${date || ''})`,
          date: date ? new Date(date) : new Date(),
          createdById: userId || null,
        },
      });
    });
  } catch (err) {
    if (err && err.code === 'P2002') {
      return { changed: false, delta: 0, consumed, desired: money(desired), duplicate: true };
    }
    throw err;
  }

  const ledgerResult = await postLedger(prisma, {
    companyId,
    sourceId,
    date,
    amount,
    direction,
    treasuryType: account.type,
    clientName: client?.name,
    userId,
    ledger,
  });

  return {
    changed: true,
    delta,
    sourceId,
    consumed: money(consumed + delta),
    desired: money(desired),
    newBalance,
    ledger: ledgerResult,
  };
}

/**
 * نقطة الدخول: مزامنة كل الأيام/الشهور المتأثرة لعميل واحد.
 * لو مفيش خزينة أمانات مخصصة → مفيش أي حركة (بنرجع السبب).
 */
async function syncClientConsumption(prisma, { companyId, client, dates = [], months = [], policy = null, userId = null, ledger = AccountingService }) {
  if (!client?.id) return { skipped: 'NO_CLIENT' };
  if (!policy || !policy.adsTreasuryAccountId) return { skipped: 'NO_ADS_TREASURY' };

  const account = await prisma.treasuryAccount.findFirst({
    where: { id: policy.adsTreasuryAccountId, companyId, isActive: true },
  });
  if (!account) return { skipped: 'ADS_TREASURY_NOT_FOUND' };

  const dailyLogs = Array.isArray(client.dailyLogs) ? client.dailyLogs : [];
  const monthlyLogs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
  const results = [];

  for (const date of [...new Set(dates.filter(Boolean))]) {
    const desired = money(
      dailyLogs
        .filter((log) => log?.date === date)
        .reduce((sum, log) => sum + (Number(log.adSpend) || 0), 0),
    );
    const result = await syncBucket(prisma, {
      companyId,
      client,
      key: `${client.id}:${date}`,
      desired,
      date,
      account,
      policy,
      userId,
      ledger,
    });
    if (result.changed) results.push({ bucket: date, ...result });
  }

  // الشهور: الباقي اللي مش متغطي بسجلات يومية (إدخال شهري يدوي/قديم)
  for (const month of [...new Set(months.filter(Boolean))]) {
    const monthLog = monthlyLogs.find((log) => log?.month === month);
    if (!monthLog) continue;
    const dailySum = dailyLogs
      .filter((log) => log?.date && String(log.date).startsWith(month))
      .reduce((sum, log) => sum + (Number(log.adSpend) || 0), 0);
    const desired = money((Number(monthLog.adSpend) || 0) - dailySum);
    const result = await syncBucket(prisma, {
      companyId,
      client,
      key: `${client.id}:${month}:residual`,
      desired: Math.max(0, desired),
      date: `${month}-01`,
      account,
      policy,
      userId,
      ledger,
    });
    if (result.changed) results.push({ bucket: `${month}:residual`, ...result });
  }

  return {
    changed: results.length > 0,
    movements: results,
    accountId: account.id,
    newBalance: results.length ? results[results.length - 1].newBalance : null,
  };
}

module.exports = {
  SOURCE_TYPE,
  syncClientConsumption,
  consumedFor,
  checkAccountingGate,
  treasuryCashFallback,
};
