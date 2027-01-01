'use strict';

/**
 * Agency Client Wallet — دفتر حركات واحد لكل عميل.
 *
 * كان فيه حسابين منفصلين (FEES / AD_CUSTODY)، وبقى **حساب واحد** (WALLET) بناءً
 * على طلب الوكالة: العميل عنده محفظة واحدة بتموّلها وتُستهلك منها الأتعاب
 * والإنفاق الإعلاني. الحركات القديمة على الحسابين القديمين بتهاجر تلقائيًا.
 *
 *   - كل حركة صف بـ balanceAfter و idempotencyKey unique.
 *   - الرصيد المخزّن بيتحسب من الحركات (مصدر الحقيقة = الحركات).
 *   - المفاتيح ثابتة ومشتقة من مصدر الحركة نفسها، فأي إعادة تشغيل
 *     (backfill/retry) بتعمل نفس الصفوف بدون تكرار.
 */

const ACCOUNTS = {
  WALLET: 'WALLET',
};

/** الحسابات القديمة — للهجرة والمطابقة الخلفية. */
const LEGACY_ACCOUNTS = ['FEES', 'AD_CUSTODY'];

const KINDS = {
  FUNDING: 'FUNDING', // تحويل من العميل (شحن المحفظة)
  SPEND: 'SPEND', // إنفاق إعلاني فعلي
  REFUND: 'REFUND', // رد رصيد للعميل
  EXPENSE: 'EXPENSE', // مصروف مدفوع من فلوس العميل
  FEE_COLLECTION: 'FEE_COLLECTION', // تحصيل أتعاب (مرآة للدفعة — للتقرير)
  FEE: 'FEE', // فاتورة الشهر (مدين) — بتستهلك المحفظة
  ADJUSTMENT: 'ADJUSTMENT', // تسوية يدوية
};

/** أقصى عدد شهور نراجعها لبناء فواتير — حماية من بيانات تاريخية مفتوحة. */
const MAX_INVOICE_MONTHS = 60;

const agencyStatementService = require('./agencyStatementService');
const { buildDateRangeFilter } = require('../utils/dateUtils');

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

/** مفتاح ثابت لكل حركة — نفس المصدر => نفس المفتاح. */
function entryKey(...parts) {
  return parts.map((p) => String(p)).join(':');
}

/** الشهر اللي بعده — حسابيًا على UTC عشان مانتأثرش بالتوقيت المحلي. */
function nextMonth(month) {
  const [year, monthNumber] = String(month).split('-').map(Number);
  const date = new Date(Date.UTC(year, (monthNumber || 1) - 1 + 1, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * فواتير الشهور (مدين) من نفس حاسبة كشف الحساب.
 *
 * المحفظة = دفعات العميل − فواتير الشهور − الإنفاق الإعلاني − مصروفات مدفوعة
 * من رصيده. قبل القيد ده كانت تحصيلات الأتعاب بتتضاف كدفعات ومافيش أي خصم
 * للفاتورة، فالرصيد كان بيتضخم بقيمة الأتعاب كل شهر ويبان كأنه رصيد دائن.
 */
function buildInvoiceEntries(client, currency = 'EGP', nowMonth = new Date().toISOString().slice(0, 7)) {
  const entries = [];
  const clientId = String(client?.id || '');
  const createdMonth = client?.createdAt ? String(client.createdAt).slice(0, 7) : '';
  if (!clientId || !createdMonth) return entries;

  let month = createdMonth;
  let guard = 0;
  while (month <= nowMonth && guard < MAX_INVOICE_MONTHS) {
    const statement = agencyStatementService.buildClientStatement(client, month, new Map(), currency);
    const amount = money(statement.totalAmount);
    if (amount > 0) {
      entries.push({
        account: ACCOUNTS.WALLET,
        kind: KINDS.FEE,
        amount: -Math.abs(amount),
        idempotencyKey: entryKey('fee', clientId, month),
        sourceType: 'AGENCY_CLIENT_INVOICE',
        sourceId: `${clientId}:${month}`,
        occurredAt: `${month}-01T00:00:00.000Z`,
        currency,
      });
    }
    month = nextMonth(month);
    guard += 1;
  }
  return entries;
}

/**
 * يبني الحركات المتوقعة من بيانات العميل الحالية (JSON) — الدالة نقية بدون DB.
 * دي كمان أداة المطابقة: أي فرق بينها وبين الدفتر معناه انحراف.
 */
function buildExpectedEntries(client, currency = 'EGP', options = {}) {
  const entries = [];
  const clientId = String(client?.id || '');
  if (!clientId) return entries;

  const payments = Array.isArray(client.payments) ? client.payments : [];
  for (const payment of payments) {
    if (!payment || !payment.id) continue;
    const amount = money(payment.amount);
    const isAdFunding = payment.kind === 'AD_FUNDING';
    entries.push({
      account: ACCOUNTS.WALLET,
      kind: isAdFunding ? KINDS.FUNDING : KINDS.FEE_COLLECTION,
      amount,
      idempotencyKey: entryKey('payment', payment.id),
      sourceType: 'AGENCY_CLIENT_PAYMENT',
      sourceId: String(payment.id),
      occurredAt: payment.createdAt || payment.date || null,
      currency,
    });
  }

  const expenses = Array.isArray(client.expenses) ? client.expenses : [];
  for (const expense of expenses) {
    if (!expense || !expense.id) continue;

    // رد رصيد للعميل — يخصم من المحفظة.
    if (expense.kind === 'AD_REFUND') {
      entries.push({
        account: ACCOUNTS.WALLET,
        kind: KINDS.REFUND,
        amount: -Math.abs(money(expense.amount)),
        idempotencyKey: entryKey('refund', expense.id),
        sourceType: 'AGENCY_CLIENT_REFUND',
        sourceId: String(expense.id),
        occurredAt: expense.date || expense.createdAt || null,
        currency,
      });
      continue;
    }

    // مصروف مدفوع من فلوس العميل (fundType = AD_CUSTODY) — يخصم من رصيد محفظته.
    // المصروف المدفوع من فلوس الوكالة (FEES) تكلفة على الوكالة، ما يمسّش المحفظة.
    if (expense.kind === 'EXPENSE' && expense.paidFromTreasury && expense.fundType === 'AD_CUSTODY') {
      entries.push({
        account: ACCOUNTS.WALLET,
        kind: KINDS.EXPENSE,
        amount: -Math.abs(money(expense.amount)),
        idempotencyKey: entryKey('expense', expense.id),
        sourceType: 'AGENCY_CLIENT_EXPENSE',
        sourceId: String(expense.id),
        occurredAt: expense.date || expense.createdAt || null,
        currency,
      });
    }
  }

  // الإنفاق الإعلاني: إجمالي الشهر من monthlyLogs (نفس الرقم اللي summarizeCustody بتستخدمه).
  const monthlyLogs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
  for (const log of monthlyLogs) {
    if (!log || !log.month) continue;
    const spend = money(log.adSpend);
    if (!spend) continue;
    entries.push({
      account: ACCOUNTS.WALLET,
      kind: KINDS.SPEND,
      amount: -Math.abs(spend),
      idempotencyKey: entryKey('spend', clientId, log.month),
      sourceType: 'AGENCY_AD_SPEND',
      sourceId: `${clientId}:${log.month}`,
      // أول يوم في الشهر — عشان ترتيب الحركات يبقى زمني ومنطقي
      occurredAt: `${log.month}-01T00:00:00.000Z`,
      currency,
    });
  }

  // فواتير الشهور (مدين) — بتخصم الأتعاب من المحفظة عشان الرصيد يعبّر عن
  // المتبقي فعليًا، مش عن مجموع التحصيلات.
  entries.push(...buildInvoiceEntries(client, currency, options.nowMonth));

  return entries;
}

/** الرصيد المتوقع — حساب واحد للمحفظة. */
function summarizeExpected(entries) {
  const totals = { [ACCOUNTS.WALLET]: 0 };
  for (const entry of entries) {
    totals[entry.account] = money((totals[entry.account] || 0) + entry.amount);
  }
  return totals;
}

/** تفصيل الحركات المتوقعة حسب النوع لتشخيص أي فرق أو مطابقة شهرية. */
function summarizeExpectedByKind(entries) {
  const byKind = {
    FEE: 0,
    FEE_COLLECTION: 0,
    FUNDING: 0,
    SPEND: 0,
    EXPENSE: 0,
    REFUND: 0,
    expectedWallet: 0,
  };
  for (const entry of entries) {
    const amt = money(entry.amount);
    byKind[entry.kind] = money((byKind[entry.kind] || 0) + amt);
    byKind.expectedWallet = money(byKind.expectedWallet + amt);
  }
  return byKind;
}

/**
 * مزامنة حسابات عميل واحد مع بياناته الحالية.
 *
 * الخطوات:
 *   1. حسابين لكل عميل (FEES / AD_CUSTODY).
 *   2. الحركات الناقصة بتتضاف (idempotencyKey unique).
 *   3. أي حركة بقت مش موجودة في البيانات بتتعكس بقيد سداد (مش بتتمسح) — عشان
 *      حذف دفعة يفضل مسجّل في الدفتر ويبان في التدقيق.
 *   4. الرصيد = مجموع حركات الدفتر نفسه (مش مجموع البيانات)، فالانحراف بينهم
 *      بيبان في reconcile بدل ما يتخفي.
 *
 * آمنة للتكرار (idempotent) وآمنة على بيانات قديمة (ما بتمسحش JSON).
 */
async function syncClientAccounts(prisma, companyId, client, currency = 'EGP', options = {}) {
  const clientId = String(client?.id || '');
  if (!companyId || !clientId) return null;

  const entries = buildExpectedEntries(client, currency, options);
  const accountsInPlay = new Set([ACCOUNTS.WALLET]);

  // هجرة الحسابين القديمين (FEES / AD_CUSTODY) لمحفظة واحدة.
  // الحركات نفسها بتتحوّل مش بتتمسح — التاريخ يفضل كامل.
  await prisma.agencyClientLedgerEntry
    ?.updateMany?.({
      where: { companyId, clientId, account: { in: LEGACY_ACCOUNTS } },
      data: { account: ACCOUNTS.WALLET },
    })
    ?.catch(() => null);
  await prisma.agencyClientAccount
    ?.deleteMany?.({ where: { companyId, clientId, account: { in: LEGACY_ACCOUNTS } } })
    ?.catch(() => null);

  for (const account of accountsInPlay) {
    await prisma.agencyClientAccount.upsert({
      where: { companyId_clientId_account: { companyId, clientId, account } },
      update: { currency },
      create: { companyId, clientId, account, balance: 0, currency },
    });
  }

  for (const entry of entries) {
    await prisma.agencyClientLedgerEntry
      .create({
        data: {
          companyId,
          clientId,
          account: entry.account,
          kind: entry.kind,
          amount: entry.amount,
          balanceAfter: 0,
          currency: entry.currency,
          idempotencyKey: entry.idempotencyKey,
          sourceType: entry.sourceType || null,
          sourceId: entry.sourceId || null,
          occurredAt: entry.occurredAt ? new Date(entry.occurredAt) : new Date(),
        },
      })
      .catch((error) => {
        // P2002 = الحركة موجودة بالفعل — ده المسار الطبيعي في إعادة التشغيل
        if (error?.code !== 'P2002') throw error;
      });
  }

  // المصدر واحد والمبلغ ممكن يتغير (بند إضافي جديد/محذوف، تحديث إنفاق أو أتعاب):
  // القيود المشتقة لازم تتبع القيمة الحالية بدل ما تفضل أول قيمة اتسجلت.
  const expectedByKey = new Map(entries.map((entry) => [entry.idempotencyKey, entry]));
  const existing = await prisma.agencyClientLedgerEntry.findMany({
    where: { companyId, clientId },
    select: { id: true, account: true, amount: true, idempotencyKey: true },
  });
  for (const row of existing) {
    const key = String(row.idempotencyKey || '');
    if (key.endsWith(':void')) {
      // المصدر رجع تاني بعد ما اتعكس — قيد العكس ما يبقاش له لزوم.
      if (expectedByKey.has(key.slice(0, -':void'.length))) {
        await prisma.agencyClientLedgerEntry.delete({ where: { id: row.id } });
      }
      continue;
    }
    const expected = expectedByKey.get(key);
    if (expected) {
      if (money(row.amount) !== money(expected.amount) || row.account !== expected.account) {
        await prisma.agencyClientLedgerEntry.update({
          where: { id: row.id },
          data: { amount: expected.amount, account: expected.account },
        });
      }
      continue;
    }
    // حركات اتشالت من المصدر (دفعة/رد/بند اتحذف) => قيد عكس مقابل، مفيش حذف.
    await prisma.agencyClientLedgerEntry
      .create({
        data: {
          companyId,
          clientId,
          account: row.account,
          kind: KINDS.ADJUSTMENT,
          amount: -money(row.amount),
          balanceAfter: 0,
          currency,
          idempotencyKey: `${key}:void`,
          sourceType: 'REVERSAL',
          sourceId: String(row.id || key),
          occurredAt: new Date(),
        },
      })
      .catch((error) => {
        if (error?.code !== 'P2002') throw error;
      });
  }

  // إعادة حساب الرصيد بعد كل حركة (balanceAfter) + أرصدة الحسابات.
  // الرصيد الجاري بيتمشي على الحركات بترتيب زمني، فأي صف قديم برصيد غلط بيتصحّح.
  const rows = await prisma.agencyClientLedgerEntry.findMany({
    where: { companyId, clientId },
    orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, account: true, amount: true, balanceAfter: true },
  });
  const running = { [ACCOUNTS.WALLET]: 0 };
  for (const row of rows) {
    const account = row.account === ACCOUNTS.WALLET ? row.account : ACCOUNTS.WALLET;
    running[account] = money((running[account] || 0) + Number(row.amount || 0));
    if (money(row.balanceAfter) !== running[account] || row.account !== account) {
      await prisma.agencyClientLedgerEntry.update({
        where: { id: row.id },
        data: { balanceAfter: running[account], account },
      });
    }
  }

  const result = {};
  for (const account of accountsInPlay) {
    const balance = running[account] || 0;
    await prisma.agencyClientAccount.update({
      where: { companyId_clientId_account: { companyId, clientId, account } },
      data: { balance },
    });
    result[account] = balance;
  }

  return result;
}

/** أرصدة كل عملاء الشركة في استعلام واحد — للقراءة في الشاشات بدون N+1. */
async function getBalancesMap(prisma, companyId) {
  const rows = await prisma.agencyClientAccount.findMany({
    where: { companyId },
    select: { clientId: true, account: true, balance: true },
  });
  const map = new Map();
  for (const row of rows) {
    const current = map.get(row.clientId) || {};
    current[row.account] = money(row.balance);
    map.set(row.clientId, current);
  }
  return map;
}

/** محفظة عميل واحد: الحسابات + آخر الحركات (للعرض في الشاشة والمطابقة). */
async function getClientWallet(prisma, companyId, clientId, limit = 20, options = {}) {
  const take = Math.max(1, Math.min(Number(limit) || 20, 100));
  const entryWhere = { companyId, clientId };
  if (options?.startDate || options?.endDate) {
    const range = buildDateRangeFilter(options.startDate, options.endDate);
    if (range) entryWhere.occurredAt = range;
  }
  const [accounts, entries] = await Promise.all([
    prisma.agencyClientAccount.findMany({
      where: { companyId, clientId },
      select: { account: true, balance: true, currency: true, updatedAt: true },
    }),
    prisma.agencyClientLedgerEntry.findMany({
      where: entryWhere,
      orderBy: { occurredAt: 'desc' },
      take,
      select: {
        id: true,
        account: true,
        kind: true,
        amount: true,
        balanceAfter: true,
        currency: true,
        sourceType: true,
        sourceId: true,
        occurredAt: true,
      },
    }),
  ]);

  const balances = {};
  for (const account of accounts) balances[account.account] = money(account.balance);

  return {
    accounts: balances,
    entries: entries.map((entry) => ({
      ...entry,
      amount: money(entry.amount),
      balanceAfter: money(entry.balanceAfter),
    })),
  };
}

/**
 * مطابقة: الفرق بين رصيد المحفظة المخزّن والمشتق من البيانات.
 * drift = 0 معناه الدفتر والبيانات متسقين.
 */
function reconcile(client, balances, options = {}) {
  const entries = buildExpectedEntries(client, options.currency, { nowMonth: options.nowMonth });
  const expectedWallet = entries.reduce((sum, entry) => money(sum + entry.amount), 0);

  const ledgerWallet = balances?.[ACCOUNTS.WALLET];

  return {
    expected: { WALLET: expectedWallet },
    ledger: {
      WALLET: ledgerWallet === undefined ? null : money(ledgerWallet),
    },
    drift: {
      WALLET: ledgerWallet === undefined ? null : money(ledgerWallet - expectedWallet),
    },
  };
}

module.exports = {
  ACCOUNTS,
  LEGACY_ACCOUNTS,
  KINDS,
  buildExpectedEntries,
  buildInvoiceEntries,
  summarizeExpected,
  summarizeExpectedByKind,
  syncClientAccounts,
  getBalancesMap,
  getClientWallet,
  reconcile,
};
