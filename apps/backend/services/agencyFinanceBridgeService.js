/**
 * Agency Finance Bridge — الجسر الوحيد بين أداة الوكالة (marketing-agency-pro) وأداة الخزينة.
 *
 * المبدأ: الوكالة بتحفظ فلوسها كـ JSON في companies.settings.agencyData (مفيش صفوف،
 * مفيش transaction). الخزينة عندها جدول حقيقي + رصيد + دفتر. الجسر ده بيمنع أي فلوس
 * تعدي الحدود من غير سجل مالي ثابت (financial_postings) مفتاحه payment.id.
 *
 * قواعد إلزامية:
 * 1. الوضع الافتراضي OFF — أي تينانت مش مفعّل بيشتغل زي ما هو بالحرف.
 * 2. فشل الترحيل ما بيكسرش حفظ الدفعة أبداً (الدفعة أولاً، المال ثانياً).
 * 3. كل كتابة على الخزينة idempotent بمفتاح (companyId, sourceType, sourceId).
 * 4. الحذف بيعكس المال أولاً، وبعدين يمسح السجل.
 */

const SOURCE_TYPES = {
  AGENCY_CLIENT_PAYMENT: 'AGENCY_CLIENT_PAYMENT',
  AGENCY_PAYMENT_REVERSAL: 'AGENCY_PAYMENT_REVERSAL',
  AGENCY_EXTRA_EXPENSE: 'AGENCY_EXTRA_EXPENSE',
  AGENCY_AD_TOPUP: 'AGENCY_AD_TOPUP',
  AGENCY_CLIENT_REFUND: 'AGENCY_CLIENT_REFUND',
  AGENCY_PAYOUT_REVERSAL: 'AGENCY_PAYOUT_REVERSAL',
};

/**
 * الحركات الصادرة (فلوس خارجة من خزينة الوكالة):
 * - EXPENSE   => تكلفة على العميل (فريلانسر/أدوات/إعلانات الوكالة دفعتها)
 * - AD_TOPUP  => شحن حساب إعلاني من أمانة العميل (نقد → رصيد مدفوع مقدمًا، مش مصروف)
 * - AD_REFUND => رد باقي الأمانة للعميل (نقد → نقص التزام)
 */
const PAYOUT_KINDS = {
  EXPENSE: 'EXPENSE',
  AD_TOPUP: 'AD_TOPUP',
  AD_REFUND: 'AD_REFUND',
};

const PAYOUT_SOURCE_TYPES = {
  EXPENSE: SOURCE_TYPES.AGENCY_EXTRA_EXPENSE,
  AD_TOPUP: SOURCE_TYPES.AGENCY_AD_TOPUP,
  AD_REFUND: SOURCE_TYPES.AGENCY_CLIENT_REFUND,
};

const MODES = ['OFF', 'SUGGEST', 'AUTO_CONFIRM'];
const AD_SPEND_MODELS = ['CLIENT_DIRECT', 'AGENCY_PAID'];
const GRACE_DAYS = 7;

/** دفعة تمويل إعلانات = أمانة عند الوكالة، مش إيراد ومش سداد فاتورة. */
const AD_FUNDING_KIND = 'AD_FUNDING';

/** تصنيف الحركة: أمانة إعلانات منفصلة عن تحصيل الأتعاب. */
const FUND_TYPES = {
  AD_CUSTODY: 'AD_CUSTODY',
  FEES: 'FEES',
};

const DEFAULT_POLICY = {
  mode: 'OFF',
  defaultTreasuryAccountId: null,
  adsTreasuryAccountId: null,
  adCustodyAlertThreshold: 0,
  autoPostEnabledAt: null,
  includeExtras: true,
  adSpendModel: 'CLIENT_DIRECT',
  expenseCategoryId: null,
};

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

function parseSettings(settingsRaw) {
  if (!settingsRaw) return {};
  try {
    return typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : settingsRaw;
  } catch (_) {
    return {};
  }
}

/** سياسة المالية الفعّالة (محسوبة — مش مخزّنة). أي JSON تالف => OFF. */
function getPolicy(settingsRaw) {
  const settings = parseSettings(settingsRaw);
  const finance = (settings?.agencyData?.settings?.finance) || {};
  const mode = MODES.includes(finance.mode) ? finance.mode : DEFAULT_POLICY.mode;
  const adSpendModel = AD_SPEND_MODELS.includes(finance.adSpendModel)
    ? finance.adSpendModel
    : DEFAULT_POLICY.adSpendModel;

  return {
    mode,
    defaultTreasuryAccountId: typeof finance.defaultTreasuryAccountId === 'string' && finance.defaultTreasuryAccountId
      ? finance.defaultTreasuryAccountId
      : null,
    adsTreasuryAccountId: typeof finance.adsTreasuryAccountId === 'string' && finance.adsTreasuryAccountId
      ? finance.adsTreasuryAccountId
      : null,
    adCustodyAlertThreshold: Number.isFinite(Number(finance.adCustodyAlertThreshold))
      ? Math.max(0, money(finance.adCustodyAlertThreshold))
      : DEFAULT_POLICY.adCustodyAlertThreshold,
    autoPostEnabledAt: finance.autoPostEnabledAt ? String(finance.autoPostEnabledAt) : null,
    includeExtras: finance.includeExtras !== false,
    adSpendModel,
    expenseCategoryId: typeof finance.expenseCategoryId === 'string' && finance.expenseCategoryId
      ? finance.expenseCategoryId
      : null,
  };
}

/** الحقول المسموح للواجهة بتعديلها فقط. */
function sanitizePolicyInput(input = {}) {
  const next = {};
  if (MODES.includes(input.mode)) next.mode = input.mode;
  if (AD_SPEND_MODELS.includes(input.adSpendModel)) next.adSpendModel = input.adSpendModel;
  if (typeof input.includeExtras === 'boolean') next.includeExtras = input.includeExtras;
  if (input.defaultTreasuryAccountId === null || typeof input.defaultTreasuryAccountId === 'string') {
    next.defaultTreasuryAccountId = input.defaultTreasuryAccountId || null;
  }
  if (input.adsTreasuryAccountId === null || typeof input.adsTreasuryAccountId === 'string') {
    next.adsTreasuryAccountId = input.adsTreasuryAccountId || null;
  }
  if (input.adCustodyAlertThreshold === null || input.adCustodyAlertThreshold === ''
    || Number.isFinite(Number(input.adCustodyAlertThreshold))) {
    next.adCustodyAlertThreshold = input.adCustodyAlertThreshold === null || input.adCustodyAlertThreshold === ''
      ? 0
      : Math.max(0, money(input.adCustodyAlertThreshold));
  }
  if (input.expenseCategoryId === null || typeof input.expenseCategoryId === 'string') {
    next.expenseCategoryId = input.expenseCategoryId || null;
  }
  return next;
}

/**
 * رصيد أمانة الإعلانات لعميل واحد عبر كل الشهور (مش الشهر الحالي بس).
 * المصدر: دفعات AD_FUNDING المحفوظة في agencyData ناقص الإنفاق الفعلي في monthlyLogs.
 * مش بنخزّن رصيد منفصل عشان ما يحصلش drift بين السجل والرقم.
 */
function summarizeCustody(client, threshold = 0) {
  const payments = Array.isArray(client?.payments) ? client.payments : [];
  const expenses = Array.isArray(client?.expenses) ? client.expenses : [];
  const funding = payments.filter((p) => p && p.kind === AD_FUNDING_KIND);
  const monthlyLogs = Array.isArray(client?.monthlyLogs) ? client.monthlyLogs : [];
  const topUps = expenses.filter((e) => e && e.kind === PAYOUT_KINDS.AD_TOPUP);
  const refunds = expenses.filter((e) => e && e.kind === PAYOUT_KINDS.AD_REFUND);

  const funded = money(funding.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  const spent = money(monthlyLogs.reduce((sum, log) => sum + (Number(log?.adSpend) || 0), 0));
  const toppedUp = money(topUps.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const refunded = money(refunds.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  // الأمانة = اللي العميل حوّله − اللي اتصرف فعلاً − اللي رجعله.
  // الشحن على حساب الإعلان حركة نقدية داخلية (بيتحول لرصيد مدفوع مقدمًا) فما بيقللهاش.
  const balance = money(funded - spent - refunded);
  // الرصيد المتبقي عند منصة الإعلانات = اللي اتحمّل − اللي اتصرف
  const adCredit = money(toppedUp - spent);
  const limit = Math.max(0, Number(threshold) || 0);
  // التنبيه ليه معنى بس للعملاء اللي بيحطوا فلوس إعلانات عند الوكالة فعلاً
  const hasCustodyActivity = funded > 0 || toppedUp > 0;

  return {
    funded,
    spent,
    refunded,
    toppedUp,
    adCredit,
    balance,
    threshold: limit,
    lowBalance: hasCustodyActivity && limit > 0 && balance <= limit,
    paymentsCount: funding.length,
    topUpsCount: topUps.length,
    lastFundedAt: funding.length
      ? funding
        .slice()
        .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))[0]
        ?.date || null
      : null,
  };
}

/**
 * الوضع الفعّال + سبب الحراسة.
 * AUTO_CONFIRM من غير خزينة نشطة أو خلال أول 7 أيام => SUGGEST (زي المعمل).
 */
function resolveMode(policy, hasTreasury) {
  const safe = policy || DEFAULT_POLICY;
  if (safe.mode !== 'AUTO_CONFIRM') {
    return { mode: safe.mode === 'SUGGEST' ? 'SUGGEST' : 'OFF', guard: null, daysRemaining: null };
  }
  if (!hasTreasury) {
    return { mode: 'SUGGEST', guard: 'NO_ACTIVE_TREASURY', daysRemaining: null };
  }
  if (safe.autoPostEnabledAt) {
    const startedAt = new Date(safe.autoPostEnabledAt).getTime();
    if (Number.isFinite(startedAt)) {
      const days = (Date.now() - startedAt) / 86400000;
      if (days < GRACE_DAYS) {
        return {
          mode: 'SUGGEST',
          guard: 'SEVEN_DAY_GRACE',
          daysRemaining: Math.max(1, Math.ceil(GRACE_DAYS - days)),
        };
      }
    }
  }
  return { mode: 'AUTO_CONFIRM', guard: null, daysRemaining: null };
}

/**
 * قفل الكتابة لكل شركة على حدة (advisory) — بيمنع ضياع الدفعات المتوازية
 * لأن الوكالة بتقرأ الـ JSON كامل وبتكتبه كامل.
 */
async function withAgencyLock(prisma, companyId, fn) {
  return prisma.$transaction(
    async (tx) => {
      if (typeof tx.$queryRawUnsafe === 'function') {
        try {
          // pg_advisory_xact_lock بيرجع void، و Prisma ما بيعرفش يفكّه —
          // فبنقرأ صف int من برّه عشان الـ deserialize ينجح والقفل يتنفذ فعلاً.
          await tx.$queryRawUnsafe(
            'SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext($1))) AS lock_row',
            String(companyId),
          );
        } catch (err) {
          console.warn('[agency-finance] advisory lock unavailable:', err.message);
        }
      }
      return fn(tx);
    },
    { maxWait: 10000, timeout: 20000 },
  );
}

/** اختيار الخزينة: المطلوبة → الافتراضية → الأقدم نشطة. */
async function resolveTreasuryAccount(tx, companyId, preferredAccountId = null) {
  if (preferredAccountId) {
    const preferred = await tx.treasuryAccount.findFirst({
      where: { id: preferredAccountId, companyId, isActive: true },
    });
    if (preferred) return preferred;
  }
  const fallbackDefault = await tx.treasuryAccount.findFirst({
    where: { companyId, isActive: true, isDefault: true },
  });
  if (fallbackDefault) return fallbackDefault;
  return tx.treasuryAccount.findFirst({
    where: { companyId, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * خزينة الدفعة حسب نوعها:
 * - AD_FUNDING => خزينة أمانات الإعلانات المحددة في السياسة فقط (مفيش fallback،
 *   عشان فلوس الإعلانات ما تختلطش أبداً بخزينة الأتعاب).
 * - غير كده => الخزينة المختارة يدويًا إن وُجدت، وإلا الافتراضية زي الأول بالحرف.
 */
async function resolveFundingAccount(tx, companyId, policy, paymentKind, preferredTreasuryAccountId = null) {
  const isAdFunding = paymentKind === AD_FUNDING_KIND;
  if (!isAdFunding) {
    return {
      account: await resolveTreasuryAccount(
        tx,
        companyId,
        preferredTreasuryAccountId || policy?.defaultTreasuryAccountId,
      ),
      fundType: FUND_TYPES.FEES,
      adsAccountMissing: false,
    };
  }

  const adsAccountId = policy?.adsTreasuryAccountId;
  if (adsAccountId) {
    const adsAccount = await tx.treasuryAccount.findFirst({
      where: { id: adsAccountId, companyId, isActive: true },
    });
    if (adsAccount) return { account: adsAccount, fundType: FUND_TYPES.AD_CUSTODY, adsAccountMissing: false };
  }

  return { account: null, fundType: FUND_TYPES.AD_CUSTODY, adsAccountMissing: true };
}

async function findPosting(tx, companyId, sourceType, sourceId) {
  try {
    return await tx.financialPosting.findUnique({
      where: { companyId_sourceType_sourceId: { companyId, sourceType, sourceId: String(sourceId) } },
    });
  } catch (_) {
    return null;
  }
}

/**
 * ترحيل تحصيل عميل. Idempotent: نفس payment.id => نفس السجل، مهما اتنفذ مرات.
 * بيرجع { posting, mode, status, guard, isDuplicate, newBalance }.
 */
async function recordCollection(prisma, { companyId, client, payment, userId = null, policy = null, treasuryAccountId = null }) {
  const amount = money(payment?.amount);
  if (!(amount > 0) || !payment?.id) {
    return { posting: null, mode: 'OFF', status: 'OFF', guard: null, skipped: 'INVALID_AMOUNT' };
  }

  const sourceId = String(payment.id);
  const effectivePolicy = policy || DEFAULT_POLICY;

  // تمويل الإعلانات ليه معنى بس لما الوكالة هي اللي بتدفع. لو العميل بيدفع مباشرة
  // ما ينفعش نستلم فلوس إعلانات — بنرفض الحركة من غير ما نكتب أي سجل مالي.
  if (payment.kind === AD_FUNDING_KIND && effectivePolicy.adSpendModel !== 'AGENCY_PAID') {
    return {
      posting: null,
      mode: 'OFF',
      status: 'BLOCKED',
      guard: 'AD_MODEL_CLIENT_DIRECT',
      skipped: 'AD_MODEL_CLIENT_DIRECT',
    };
  }

  return prisma.$transaction(async (tx) => {
    const existing = await findPosting(tx, companyId, SOURCE_TYPES.AGENCY_CLIENT_PAYMENT, sourceId);
    if (existing) {
      return { posting: existing, mode: 'EXISTING', status: existing.status, guard: null, isDuplicate: true };
    }

    const { account, fundType, adsAccountMissing } = await resolveFundingAccount(
      tx,
      companyId,
      effectivePolicy,
      payment.kind,
      treasuryAccountId,
    );
    const resolved = resolveMode(effectivePolicy, Boolean(account));

    // أمانات إعلانات بدون خزينة مخصصة: ممنوع تنزل على خزينة الأتعاب.
    // resolveMode بتخفّضها SUGGEST لوحدها (مفيش حساب)، وهنا بنسمّي السبب صراحةً.
    const { mode, daysRemaining } = resolved;
    const guard = adsAccountMissing && mode !== 'OFF' ? 'NO_ADS_TREASURY' : resolved.guard;

    if (mode === 'OFF') {
      return { posting: null, mode: 'OFF', status: 'OFF', guard: null };
    }

    const willPost = mode === 'AUTO_CONFIRM' && Boolean(account);
    let newBalance = null;
    let treasuryTx = null;

    if (willPost) {
      // increment/decrement ذرّي على مستوى الـ DB: مفيش read-modify-write
      // فمستحيل دفعتين متوازيتين يكتبوا فوق بعض.
      const updatedAccount = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: { increment: amount } },
      });
      newBalance = money(updatedAccount.balance);
      treasuryTx = await tx.treasuryTransaction.create({
        data: {
          companyId,
          treasuryAccountId: account.id,
          amount,
          type: 'COLLECTION',
          runningBalance: newBalance,
          referenceType: SOURCE_TYPES.AGENCY_CLIENT_PAYMENT,
          referenceId: sourceId,
          description: (fundType === FUND_TYPES.AD_CUSTODY
            ? `تمويل إعلانات (أمانة): ${client?.name || ''} — ${payment.month || ''}`
            : `تحصيل من عميل الوكالة: ${client?.name || ''} — ${payment.month || ''}`)
            .concat(payment.method ? ` (${payment.method})` : '')
            .trim(),
          date: payment.date ? new Date(payment.date) : new Date(),
          createdById: userId || null,
        },
      });
    }

    let posting;
    try {
      posting = await tx.financialPosting.create({
        data: {
          companyId,
          sourceType: SOURCE_TYPES.AGENCY_CLIENT_PAYMENT,
          sourceId,
          treasuryAccountId: account?.id || null,
          direction: 'IN',
          amount,
          status: willPost ? 'POSTED' : 'PENDING_CONFIRM',
          postedBy: willPost ? userId || null : null,
          postedAt: willPost ? new Date() : null,
          reference: payment.reference || `AGY-${sourceId}`,
          notes: payment.note || null,
          metadata: {
            clientId: client?.id || null,
            clientName: client?.name || null,
            month: payment.month || null,
            method: payment.method || null,
            kind: payment.kind || null,
            fundType,
            adsAccountMissing: adsAccountMissing || null,
            configuredMode: mode,
            guardTriggered: guard || null,
            daysRemaining: daysRemaining || null,
          },
        },
      });
    } catch (err) {
      // سباق نادر: سجل اتكتب بين القراءة والكتابة
      if (err && err.code === 'P2002') {
        const raced = await findPosting(tx, companyId, SOURCE_TYPES.AGENCY_CLIENT_PAYMENT, sourceId);
        return { posting: raced, mode: 'EXISTING', status: raced?.status || 'UNKNOWN', guard: null, isDuplicate: true };
      }
      throw err;
    }

    return {
      posting,
      treasuryTx,
      mode,
      status: posting.status,
      guard,
      daysRemaining,
      newBalance,
      fundType,
      treasuryAccountType: account?.type || null,
    };
  });
}

/**
 * عكس تحصيل قبل/بعد الترحيل.
 * - PENDING_CONFIRM => VOID (مفيش فلوس اتحركت).
 * - POSTED => حركة خزينة معاكسة + سجل عكس منفصل (الأصل بيفضل POSTED).
 */
async function reverseCollection(prisma, { companyId, paymentId, userId = null, reason = 'حذف دفعة من الوكالة' }) {
  const sourceId = String(paymentId);

  return prisma.$transaction(async (tx) => {
    const original = await findPosting(tx, companyId, SOURCE_TYPES.AGENCY_CLIENT_PAYMENT, sourceId);
    if (!original) return { reversed: false, reason: 'NO_POSTING' };

    const already = await findPosting(tx, companyId, SOURCE_TYPES.AGENCY_PAYMENT_REVERSAL, sourceId);
    if (already) return { reversed: false, reason: 'ALREADY_REVERSED', posting: already };

    if (original.status === 'VOID') return { reversed: false, reason: 'ALREADY_VOID', posting: original };

    if (original.status !== 'POSTED') {
      const voided = await tx.financialPosting.update({
        where: { id: original.id },
        data: {
          status: 'VOID',
          notes: `${original.notes ? original.notes + ' | ' : ''}${reason}`,
          metadata: { ...(original.metadata || {}), voidedAt: new Date().toISOString(), voidedBy: userId || null },
        },
      });
      return { reversed: true, voidedOnly: true, posting: voided };
    }

    const amount = money(original.amount);
    const account = await resolveTreasuryAccount(tx, companyId, original.treasuryAccountId);
    if (!account) {
      const err = new Error('لا يوجد حساب خزينة نشط لعكس التحصيل');
      err.code = 'NO_TREASURY_ACCOUNT';
      throw err;
    }

    const updatedAccount = await tx.treasuryAccount.update({
      where: { id: account.id },
      data: { balance: { decrement: amount } },
    });
    const newBalance = money(updatedAccount.balance);

    const treasuryTx = await tx.treasuryTransaction.create({
      data: {
        companyId,
        treasuryAccountId: account.id,
        amount: -amount,
        type: 'COLLECTION_REVERSAL',
        runningBalance: newBalance,
        referenceType: 'AGENCY_PAYMENT_REVERSAL',
        referenceId: sourceId,
        description: `عكس تحصيل وكالة (${reason})`,
        date: new Date(),
        createdById: userId || null,
      },
    });

    const reversal = await tx.financialPosting.create({
      data: {
        companyId,
        sourceType: SOURCE_TYPES.AGENCY_PAYMENT_REVERSAL,
        sourceId,
        treasuryAccountId: account.id,
        direction: 'OUT',
        amount,
        status: 'POSTED',
        postedBy: userId || null,
        postedAt: new Date(),
        reference: original.reference,
        notes: reason,
        metadata: {
          originalPostingId: original.id,
          originalAmount: amount,
          clientId: original.metadata?.clientId || null,
        },
      },
    });

    return { reversed: true, posting: reversal, treasuryTx, newBalance, warning: newBalance < 0 ? 'NEGATIVE_BALANCE' : null };
  });
}

/**
 * خزينة الحركة الصادرة:
 * - AD_TOPUP => خزينة الإعلانات المحددة فقط (نفس قاعدة أمانة الإعلانات: ممنوع الخلط)
 * - غير كده => الخزينة الافتراضية
 */
async function resolvePayoutAccount(tx, companyId, policy, kind) {
  if (kind === PAYOUT_KINDS.AD_TOPUP) {
    const adsAccountId = policy?.adsTreasuryAccountId;
    if (adsAccountId) {
      const adsAccount = await tx.treasuryAccount.findFirst({
        where: { id: adsAccountId, companyId, isActive: true },
      });
      if (adsAccount) return { account: adsAccount, guard: null };
    }
    return { account: null, guard: 'NO_ADS_TREASURY' };
  }
  const account = await resolveTreasuryAccount(tx, companyId, policy?.defaultTreasuryAccountId);
  return { account, guard: account ? null : 'NO_ACTIVE_TREASURY' };
}

function describePayout(kind, expense, client) {
  const who = client?.name ? ` — ${client.name}` : '';
  const month = expense?.month ? ` ${expense.month}` : '';
  if (kind === PAYOUT_KINDS.AD_TOPUP) return `شحن حساب إعلاني من أمانة العميل${who}${month}`.trim();
  if (kind === PAYOUT_KINDS.AD_REFUND) return `رد أمانة إعلانات للعميل${who}${month}`.trim();
  const title = expense?.title ? `: ${expense.title}` : '';
  return `مصروف على عميل الوكالة${title}${who}${month}`.trim();
}

/**
 * ترحيل حركة صادرة (مصروف / شحن إعلانات / رد أمانة). Idempotent بنفس expense.id.
 * القاعدة: الخزينة ما تصرفش أكتر من رصيدها — لو الرصيد أقل، الحركة تفضل PENDING_CONFIRM.
 */
async function recordDisbursement(prisma, { companyId, client, expense, userId = null, policy = null }) {
  const kind = PAYOUT_KINDS[expense?.kind] ? expense.kind : PAYOUT_KINDS.EXPENSE;
  const amount = money(expense?.amount);
  if (!(amount > 0) || !expense?.id) {
    return { posting: null, mode: 'OFF', status: 'OFF', guard: null, skipped: 'INVALID_AMOUNT' };
  }

  const sourceType = PAYOUT_SOURCE_TYPES[kind];
  const sourceId = String(expense.id);
  const effectivePolicy = policy || DEFAULT_POLICY;

  return prisma.$transaction(async (tx) => {
    const existing = await findPosting(tx, companyId, sourceType, sourceId);
    if (existing) {
      return { posting: existing, mode: 'EXISTING', status: existing.status, guard: null, isDuplicate: true };
    }

    const { account, guard: accountGuard } = await resolvePayoutAccount(tx, companyId, effectivePolicy, kind);
    const resolved = resolveMode(effectivePolicy, Boolean(account));
    const { mode, daysRemaining } = resolved;
    const guard = accountGuard && mode !== 'OFF' ? accountGuard : resolved.guard;

    if (mode === 'OFF') {
      return { posting: null, mode: 'OFF', status: 'OFF', guard: null };
    }

    let willPost = mode === 'AUTO_CONFIRM' && Boolean(account);
    let insufficientFunds = false;

    if (willPost) {
      // قراءة الرصيد داخل نفس المعاملة قبل الخصم — ممنوع رصيد سالب في الخزينة
      const fresh = await tx.treasuryAccount.findUnique({
        where: { id: account.id },
        select: { balance: true },
      });
      if (money(fresh?.balance) < amount) {
        willPost = false;
        insufficientFunds = true;
      }
    }

    let newBalance = null;
    let treasuryTx = null;

    if (willPost) {
      const updatedAccount = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: { decrement: amount } },
      });
      newBalance = money(updatedAccount.balance);
      treasuryTx = await tx.treasuryTransaction.create({
        data: {
          companyId,
          treasuryAccountId: account.id,
          amount: -amount,
          type: kind === PAYOUT_KINDS.EXPENSE ? 'EXPENSE' : 'WITHDRAWAL',
          runningBalance: newBalance,
          referenceType: sourceType,
          referenceId: sourceId,
          description: describePayout(kind, expense, client),
          date: expense.date ? new Date(expense.date) : new Date(),
          createdById: userId || null,
        },
      });
    }

    let posting;
    try {
      posting = await tx.financialPosting.create({
        data: {
          companyId,
          sourceType,
          sourceId,
          treasuryAccountId: account?.id || null,
          direction: 'OUT',
          amount,
          status: willPost ? 'POSTED' : 'PENDING_CONFIRM',
          postedBy: willPost ? userId || null : null,
          postedAt: willPost ? new Date() : null,
          reference: expense.reference || `AGY-${sourceId}`,
          notes: expense.notes || null,
          metadata: {
            clientId: client?.id || null,
            clientName: client?.name || null,
            month: expense.month || null,
            method: expense.method || null,
            kind,
            category: expense.category || null,
            fundType:
              kind === PAYOUT_KINDS.AD_TOPUP || expense.fundType === FUND_TYPES.AD_CUSTODY
                ? FUND_TYPES.AD_CUSTODY
                : FUND_TYPES.FEES,
            insufficientFunds: insufficientFunds || null,
            configuredMode: mode,
            guardTriggered: guard || null,
            daysRemaining: daysRemaining || null,
          },
        },
      });
    } catch (err) {
      // سباق نادر: سجل اتكتب بين القراءة والكتابة
      if (err && err.code === 'P2002') {
        const raced = await findPosting(tx, companyId, sourceType, sourceId);
        return { posting: raced, mode: 'EXISTING', status: raced?.status || 'UNKNOWN', guard: null, isDuplicate: true };
      }
      throw err;
    }

    return {
      posting,
      treasuryTx,
      mode,
      status: posting.status,
      guard,
      daysRemaining,
      newBalance,
      insufficientFunds,
      treasuryAccountType: account?.type || null,
    };
  });
}

/**
 * عكس حركة صادرة: بترجّع الفلوس للخزينة.
 * - PENDING_CONFIRM => VOID (مفيش فلوس اتحركت).
 * - POSTED => حركة خزينة معاكسة + سجل عكس منفصل (الأصل بيفضل POSTED).
 */
async function reverseDisbursement(prisma, { companyId, expenseId, userId = null, reason = 'حذف حركة من شاشة الوكالة' }) {
  const sourceId = String(expenseId);

  return prisma.$transaction(async (tx) => {
    let original = null;
    let sourceType = null;
    for (const type of Object.values(PAYOUT_SOURCE_TYPES)) {
      const found = await findPosting(tx, companyId, type, sourceId);
      if (found) {
        original = found;
        sourceType = type;
        break;
      }
    }
    if (!original) return { reversed: false, reason: 'NO_POSTING', sourceType: null };

    const already = await findPosting(tx, companyId, SOURCE_TYPES.AGENCY_PAYOUT_REVERSAL, sourceId);
    if (already) return { reversed: false, reason: 'ALREADY_REVERSED', posting: already, sourceType };

    if (original.status === 'VOID') return { reversed: false, reason: 'ALREADY_VOID', posting: original, sourceType };

    if (original.status !== 'POSTED') {
      const voided = await tx.financialPosting.update({
        where: { id: original.id },
        data: {
          status: 'VOID',
          notes: `${original.notes ? original.notes + ' | ' : ''}${reason}`,
          metadata: { ...(original.metadata || {}), voidedAt: new Date().toISOString(), voidedBy: userId || null },
        },
      });
      return { reversed: true, voidedOnly: true, posting: voided, sourceType };
    }

    const amount = money(original.amount);
    const account = await resolveTreasuryAccount(tx, companyId, original.treasuryAccountId);
    if (!account) {
      const err = new Error('لا يوجد حساب خزينة نشط لعكس الحركة الصادرة');
      err.code = 'NO_TREASURY_ACCOUNT';
      throw err;
    }

    const updatedAccount = await tx.treasuryAccount.update({
      where: { id: account.id },
      data: { balance: { increment: amount } },
    });
    const newBalance = money(updatedAccount.balance);

    const treasuryTx = await tx.treasuryTransaction.create({
      data: {
        companyId,
        treasuryAccountId: account.id,
        amount,
        type: 'DEPOSIT',
        runningBalance: newBalance,
        referenceType: SOURCE_TYPES.AGENCY_PAYOUT_REVERSAL,
        referenceId: sourceId,
        description: `عكس حركة صادرة (${reason})`,
        date: new Date(),
        createdById: userId || null,
      },
    });

    const reversal = await tx.financialPosting.create({
      data: {
        companyId,
        sourceType: SOURCE_TYPES.AGENCY_PAYOUT_REVERSAL,
        sourceId,
        treasuryAccountId: account.id,
        direction: 'IN',
        amount,
        status: 'POSTED',
        postedBy: userId || null,
        postedAt: new Date(),
        reference: original.reference,
        notes: reason,
        metadata: {
          originalPostingId: original.id,
          originalAmount: amount,
          originalSourceType: sourceType,
          clientId: original.metadata?.clientId || null,
        },
      },
    });

    return { reversed: true, posting: reversal, treasuryTx, newBalance, sourceType, warning: newBalance < 0 ? 'NEGATIVE_BALANCE' : null };
  });
}

/** ترحيل الحركة الصادرة لعميل — بيرجع { posting, sourceType } أو null لو مفيش. */
async function getDisbursementPosting(prisma, companyId, expenseId) {
  const sourceId = String(expenseId);
  for (const sourceType of Object.values(PAYOUT_SOURCE_TYPES)) {
    const posting = await findPosting(prisma, companyId, sourceType, sourceId);
    if (posting) return { posting, sourceType };
  }
  return { posting: null, sourceType: null };
}

/** خريطة حالة الترحيل لكل دفعة: paymentId -> { status, postingId, ... }. */
async function getPaymentStatusMap(prisma, companyId) {
  const map = new Map();
  try {
    const postings = await prisma.financialPosting.findMany({
      where: {
        companyId,
        sourceType: { in: [SOURCE_TYPES.AGENCY_CLIENT_PAYMENT, SOURCE_TYPES.AGENCY_PAYMENT_REVERSAL] },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        sourceId: true,
        sourceType: true,
        status: true,
        amount: true,
        treasuryAccountId: true,
        postedAt: true,
        createdAt: true,
      },
    });
    for (const p of postings) {
      const current = map.get(p.sourceId) || {};
      if (p.sourceType === SOURCE_TYPES.AGENCY_CLIENT_PAYMENT) {
        current.status = p.status;
        current.postingId = p.id;
        current.treasuryAccountId = p.treasuryAccountId || null;
        current.postedAt = p.postedAt || null;
        current.amount = Number(p.amount) || 0;
      } else {
        current.reversalId = p.id;
        current.reversedAt = p.createdAt || null;
        current.status = 'REVERSED';
      }
      map.set(p.sourceId, current);
    }
  } catch (err) {
    console.warn('[agency-finance] status map unavailable:', err.message);
  }
  return map;
}

/** قائمة الترحيلات مع بيانات الدفعة + العميل (للواجهة). */
async function listCollections(prisma, { companyId, settingsRaw, clientId = null, month = null, startDate = null, endDate = null, limit = 1000 }) {
  const settings = parseSettings(settingsRaw);
  const agencyData = settings?.agencyData || {};
  const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
  const archive = Array.isArray(agencyData.archive) ? agencyData.archive : [];
  const statusMap = await getPaymentStatusMap(prisma, companyId);
  const startDay = startDate ? String(startDate).trim().slice(0, 10) : null;
  const endDay = endDate ? String(endDate).trim().slice(0, 10) : null;

  // العملاء المؤرشفون لسه لهم فلوس في الخزينة — لازم يفضلوا ظاهرين في القائمة
  // وإلا الترحيل بيختفي من الشاشة والفلوس تفضل بلا مصدر مرئي.
  const sources = clients.map((client) => ({ client, archiveId: null }));
  for (const entry of archive) {
    if (entry?.type === 'client' && entry.data) {
      sources.push({ client: entry.data, archiveId: entry.id });
    }
  }

  const pushItem = (payment, client, archiveId = null) => {
    if (!payment || !payment.id) return;
    if (month && payment.month !== month) return;
    if (startDay || endDay) {
      const day = String(payment.date || payment.createdAt || '').slice(0, 10);
      if (startDay && (!day || day < startDay)) return;
      if (endDay && (!day || day > endDay)) return;
    }
    const state = statusMap.get(String(payment.id)) || {};
    items.push({
      paymentId: payment.id,
      clientId: client?.id || null,
      clientName: client?.name || null,
      month: payment.month || null,
      amount: money(payment.amount),
      method: payment.method || null,
      kind: payment.kind || null,
      date: payment.date || null,
      status: state.status || 'NONE',
      postingId: state.postingId || null,
      treasuryAccountId: state.treasuryAccountId || null,
      postedAt: state.postedAt || null,
      archived: Boolean(archiveId),
      archiveId: archiveId || null,
    });
  };

  const items = [];
  for (const { client, archiveId } of sources) {
    if (!client || !client.id) continue;
    if (clientId && client.id !== clientId) continue;
    const payments = Array.isArray(client.payments) ? client.payments : [];
    for (const payment of payments) pushItem(payment, client, archiveId);
  }

  // دفعات مؤرشفة لوحدها (اتشالت من قائمة العميل)
  for (const entry of archive) {
    if (entry?.type !== 'payment' || !entry.data) continue;
    if (clientId && entry.parentId && entry.parentId !== clientId) continue;
    pushItem(entry.data, { id: entry.parentId || null, name: entry.parentName || null }, entry.id);
  }

  items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const bounded = items.slice(0, Math.max(1, Number(limit) || 1000));

  const posted = bounded.filter((i) => i.status === 'POSTED');
  const pending = bounded.filter((i) => i.status === 'PENDING_CONFIRM');
  // العناصر المؤرشفة بتظهر للتدقيق، لكن مالهاش كارت في الشاشة —
  // فمنفصلين عن عدّاد "بانتظار الترحيل" عشان الرقم يطابق اللي المستخدم شايفه.
  const pendingActionable = pending.filter((i) => !i.archived);
  const pendingArchived = pending.filter((i) => i.archived);

  // فصل الأتعاب عن أمانة الإعلانات — رقم واحد مخلوط بيضلّل في تقرير التحصيل
  const splitByFund = (fundType) => {
    const rows = bounded.filter((i) => (i.kind === AD_FUNDING_KIND) === (fundType === FUND_TYPES.AD_CUSTODY));
    const rowsPosted = rows.filter((i) => i.status === 'POSTED');
    const rowsPending = rows.filter((i) => i.status === 'PENDING_CONFIRM' && !i.archived);
    return {
      collected: money(rows.reduce((sum, i) => sum + i.amount, 0)),
      posted: money(rowsPosted.reduce((sum, i) => sum + i.amount, 0)),
      pending: money(rowsPending.reduce((sum, i) => sum + i.amount, 0)),
      count: rows.length,
    };
  };

  return {
    items: bounded,
    summary: {
      count: bounded.length,
      collected: money(bounded.reduce((sum, i) => sum + i.amount, 0)),
      posted: money(posted.reduce((sum, i) => sum + i.amount, 0)),
      postedCount: posted.length,
      pending: money(pendingActionable.reduce((sum, i) => sum + i.amount, 0)),
      pendingCount: pendingActionable.length,
      pendingArchivedCount: pendingArchived.length,
      archivedCount: bounded.filter((i) => i.archived).length,
      fees: splitByFund(FUND_TYPES.FEES),
      adsCustody: splitByFund(FUND_TYPES.AD_CUSTODY),
    },
  };
}

module.exports = {
  SOURCE_TYPES,
  MODES,
  AD_SPEND_MODELS,
  AD_FUNDING_KIND,
  FUND_TYPES,
  PAYOUT_KINDS,
  PAYOUT_SOURCE_TYPES,
  GRACE_DAYS,
  DEFAULT_POLICY,
  getPolicy,
  sanitizePolicyInput,
  summarizeCustody,
  resolveMode,
  withAgencyLock,
  resolveTreasuryAccount,
  resolveFundingAccount,
  recordCollection,
  reverseCollection,
  recordDisbursement,
  reverseDisbursement,
  getDisbursementPosting,
  getPaymentStatusMap,
  listCollections,
};
