const { getSharedPrismaClient } = require('./sharedDatabase');

const serviceError = (message, statusCode, code) => {
  const err = new Error(message);
  if (statusCode) err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
};

const normalizeAmount = (val) => {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
};

/**
 * Calculates monthly earnings for a single courier:
 * - baseSalary: if compensationModel includes SALARY
 * - bonus: tiered (BONUS_TIERS) or bonusPerOrder * max(0, delivered - bonusStartsAfterOrders)
 * - commission: if compensationModel includes COMMISSION (from CourierCommission or per delivered order)
 * - deductions: shortages/damage deductions
 * - netPayable = baseSalary + bonus + commission - deductions
 */
function computeCompensation({
  deliveredCount = 0,
  compensationModel = 'COMMISSION_ONLY',
  salaryBase = 0,
  bonusPerOrder = 0,
  bonusStartsAfterOrders = 0,
  bonusTiers = null,
  commissionAmount = 0,
  totalCommissionsDue = 0,
  deductions = 0,
}) {
  const baseSalary = ['SALARY_ONLY', 'SALARY_PLUS_BONUS', 'SALARY_PLUS_COMMISSION'].includes(compensationModel)
    ? normalizeAmount(salaryBase)
    : 0;

  // 1. Bonus Calculation
  let bonus = 0;
  let parsedTiers = null;
  if (bonusTiers) {
    if (typeof bonusTiers === 'string') {
      try {
        parsedTiers = JSON.parse(bonusTiers);
      } catch (_) {}
    } else if (Array.isArray(bonusTiers)) {
      parsedTiers = bonusTiers;
    }
  }

  if (Array.isArray(parsedTiers) && parsedTiers.length > 0) {
    // Tiered calculation: e.g. [{from:1, to:50, amount:6}, {from:51, to:null, amount:8}]
    for (const tier of parsedTiers) {
      const from = Number(tier.from) || 1;
      const to = tier.to ? Number(tier.to) : Infinity;
      const rate = Number(tier.amount) || 0;
      if (deliveredCount >= from) {
        const eligibleInTier = Math.min(deliveredCount, to) - from + 1;
        if (eligibleInTier > 0) {
          bonus += eligibleInTier * rate;
        }
      }
    }
  } else if (normalizeAmount(bonusPerOrder) > 0) {
    // Threshold-based bonus: bonusPerOrder * max(0, deliveredCount - bonusStartsAfterOrders)
    const threshold = Number(bonusStartsAfterOrders) || 0;
    const eligibleCount = Math.max(0, deliveredCount - threshold);
    bonus = eligibleCount * normalizeAmount(bonusPerOrder);
  }

  // 2. Commission Calculation
  let commission = 0;
  if (['COMMISSION_ONLY', 'SALARY_PLUS_COMMISSION'].includes(compensationModel)) {
    if (totalCommissionsDue > 0) {
      commission = normalizeAmount(totalCommissionsDue);
    } else if (normalizeAmount(commissionAmount) > 0) {
      commission = deliveredCount * normalizeAmount(commissionAmount);
    }
  }

  const normalizedDeductions = normalizeAmount(deductions);
  const netPayable = Math.max(0, baseSalary + bonus + commission - normalizedDeductions);

  return {
    compensationModel,
    baseSalary,
    bonus,
    commission,
    deductions: normalizedDeductions,
    netPayable,
    deliveredCount,
  };
}

const PAYS_COMMISSION = ['COMMISSION_ONLY', 'SALARY_PLUS_COMMISSION'];
const roundMoney = (n) => Math.round(n * 100) / 100;

/**
 * Unpaid ledger rows a month's payroll covers: what the courier earned (positive rows, only when
 * their model pays commission) and what is held against them (negative rows, for every model).
 */
async function getUnpaidLedger(prisma, { companyId, courierId, startOfMonth, endOfMonth, paysCommission }) {
  const rows = await prisma.courierCommission.findMany({
    where: { companyId, courierId, createdAt: { gte: startOfMonth, lt: endOfMonth } },
    select: { id: true, amount: true, status: true },
  });
  const due = rows.filter((r) => r.status === 'DUE' && (Number(r.amount) < 0 || paysCommission));
  const sum = (list) => roundMoney(list.reduce((total, r) => total + Number(r.amount || 0), 0));
  return {
    ids: due.map((r) => r.id),
    earned: sum(due.filter((r) => Number(r.amount) > 0)),
    deductions: Math.abs(sum(due.filter((r) => Number(r.amount) < 0))),
    hasEarnings: rows.some((r) => Number(r.amount) > 0),
  };
}

function monthRange(month) {
  const [year, m] = String(month || '').split('-').map((n) => parseInt(n, 10));
  if (!year || !m || m < 1 || m > 12) {
    throw serviceError('صيغة الشهر غير صالحة، يجب أن تكون YYYY-MM', 400, 'INVALID_MONTH');
  }
  return { startOfMonth: new Date(year, m - 1, 1), endOfMonth: new Date(year, m, 1) };
}

/**
 * Calculates earnings for a courier in a given month (YYYY-MM)
 */
async function calculateCourierMonthEarnings(companyId, courierId, month) {
  const prisma = getSharedPrismaClient();

  const courier = await prisma.courier.findFirst({
    where: { id: courierId, companyId },
  });
  if (!courier) {
    throw serviceError('المندوب غير موجود', 404, 'COURIER_NOT_FOUND');
  }

  const { startOfMonth, endOfMonth } = monthRange(month);
  const compensationModel = courier.compensationModel || courier.commissionType || 'COMMISSION_ONLY';

  // Delivered orders in that month
  const deliveredWhere = {
    companyId,
    courierId,
    status: { in: ['DELIVERED', 'COMPLETED', 'REMITTED'] },
    updatedAt: { gte: startOfMonth, lt: endOfMonth },
  };
  const deliveredShipmentsCount = await prisma.shipment.count({ where: deliveredWhere });

  const paysCommission = PAYS_COMMISSION.includes(compensationModel);
  const ledger = await getUnpaidLedger(prisma, { companyId, courierId, startOfMonth, endOfMonth, paysCommission });

  // Parcels delivered in a run enter the ledger when the run is settled. Only a courier with no
  // ledger earnings this month is paid by count, and only for parcels that never belonged to a run.
  let totalCommissionsDue = ledger.earned;
  if (paysCommission && !ledger.hasEarnings && normalizeAmount(courier.commissionAmount) > 0) {
    const outsideRuns = await prisma.shipment.count({ where: { ...deliveredWhere, deliveryRunId: null } });
    totalCommissionsDue = roundMoney(outsideRuns * normalizeAmount(courier.commissionAmount));
  }

  const calc = computeCompensation({
    deliveredCount: deliveredShipmentsCount,
    compensationModel,
    salaryBase: courier.salaryBase,
    bonusPerOrder: courier.bonusPerOrder,
    bonusStartsAfterOrders: courier.bonusStartsAfterOrders,
    bonusTiers: courier.bonusTiers,
    totalCommissionsDue,
    deductions: ledger.deductions,
  });

  return {
    courierId: courier.id,
    courierName: courier.name,
    month,
    ...calc,
  };
}

/**
 * Generates or updates the monthly payroll for all active couriers
 * POST /api/v1/couriers/payroll/run?month=YYYY-MM
 */
async function runMonthlyPayroll(companyId, month, userId) {
  const prisma = getSharedPrismaClient();

  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    throw serviceError('صيغة الشهر مطلوبة بنسق YYYY-MM', 400, 'INVALID_MONTH');
  }

  // Guard against double payout: PAID records are never recalculated (skipped in the loop below), and
  // the month is closed once none is left unpaid. Paying one courier must not freeze the others.
  const existingPaid = await prisma.courierPayroll.findFirst({
    where: {
      companyId,
      month,
      status: 'PAID',
    },
  });

  const stillUnpaid = existingPaid && (await prisma.courierPayroll.findFirst({
    where: { companyId, month, status: { not: 'PAID' } },
  }));

  if (existingPaid && !stillUnpaid) {
    throw serviceError('تم صرف مسير رواتب هذا الشهر مسبقاً ولا يمكن إعادة تشغيله (409)', 409, 'PAYROLL_ALREADY_PAID');
  }

  // Fetch active couriers
  const couriers = await prisma.courier.findMany({
    where: { companyId, isActive: true },
    orderBy: { name: 'asc' },
  });

  if (couriers.length === 0) {
    return { month, createdCount: 0, payrolls: [] };
  }

  const results = [];
  for (const courier of couriers) {
    const calc = await calculateCourierMonthEarnings(companyId, courier.id, month);

    const existing = await prisma.courierPayroll.findFirst({
      where: { companyId, courierId: courier.id, month },
    });

    let payroll;
    if (existing) {
      if (existing.status === 'PAID') {
        results.push(existing);
        continue;
      }
      payroll = await prisma.courierPayroll.update({
        where: { id: existing.id },
        data: {
          compensationModel: calc.compensationModel,
          baseSalary: calc.baseSalary,
          bonus: calc.bonus,
          commission: calc.commission,
          deductions: calc.deductions,
          netPayable: calc.netPayable,
          deliveredOrdersCount: calc.deliveredCount,
          calculationDetails: JSON.stringify(calc),
          updatedAt: new Date(),
        },
        include: { courier: { select: { id: true, name: true, phone: true, documentsStatus: true } } },
      });
    } else {
      payroll = await prisma.courierPayroll.create({
        data: {
          companyId,
          courierId: courier.id,
          month,
          compensationModel: calc.compensationModel,
          baseSalary: calc.baseSalary,
          bonus: calc.bonus,
          commission: calc.commission,
          deductions: calc.deductions,
          netPayable: calc.netPayable,
          deliveredOrdersCount: calc.deliveredCount,
          status: 'DRAFT',
          calculationDetails: JSON.stringify(calc),
        },
        include: { courier: { select: { id: true, name: true, phone: true, documentsStatus: true } } },
      });
    }
    results.push(payroll);
  }

  return {
    month,
    createdCount: results.length,
    payrolls: results,
  };
}

/**
 * List monthly payrolls
 * GET /api/v1/couriers/payroll?month=YYYY-MM
 */
async function listMonthlyPayroll(companyId, month) {
  const prisma = getSharedPrismaClient();

  const targetMonth = month || new Date().toISOString().slice(0, 7);

  const payrolls = await prisma.courierPayroll.findMany({
    where: { companyId, month: targetMonth },
    include: {
      courier: {
        select: {
          id: true,
          name: true,
          phone: true,
          vehicleType: true,
          documentsStatus: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const totals = payrolls.reduce(
    (acc, p) => {
      acc.totalBaseSalary += Number(p.baseSalary || 0);
      acc.totalBonus += Number(p.bonus || 0);
      acc.totalCommission += Number(p.commission || 0);
      acc.totalDeductions += Number(p.deductions || 0);
      acc.totalNetPayable += Number(p.netPayable || 0);
      acc.totalDeliveredOrders += p.deliveredOrdersCount || 0;
      return acc;
    },
    {
      totalBaseSalary: 0,
      totalBonus: 0,
      totalCommission: 0,
      totalDeductions: 0,
      totalNetPayable: 0,
      totalDeliveredOrders: 0,
    }
  );

  return {
    month: targetMonth,
    totals,
    payrolls,
  };
}

/**
 * Approve a payroll record
 * POST /api/v1/couriers/payroll/:id/approve
 */
async function approvePayroll(companyId, payrollId, userId) {
  const prisma = getSharedPrismaClient();

  const payroll = await prisma.courierPayroll.findFirst({
    where: { id: payrollId, companyId },
    include: { courier: true },
  });

  if (!payroll) {
    throw serviceError('سجل المسير غير موجود', 404, 'PAYROLL_NOT_FOUND');
  }

  if (payroll.status === 'PAID') {
    throw serviceError('تم صرف هذا المسير بالفعل', 400, 'ALREADY_PAID');
  }

  const updated = await prisma.courierPayroll.update({
    where: { id: payrollId },
    data: {
      status: 'APPROVED',
      approvedBy: userId || 'SYSTEM',
      approvedAt: new Date(),
    },
    include: { courier: true },
  });

  return updated;
}

/**
 * Pay a payroll record with treasury deduction
 * POST /api/v1/couriers/payroll/:id/pay
 */
async function payPayroll(companyId, payrollId, { treasuryAccountId, notes } = {}, userId) {
  const prisma = getSharedPrismaClient();

  const payroll = await prisma.courierPayroll.findFirst({
    where: { id: payrollId, companyId },
    include: { courier: true },
  });

  if (!payroll) {
    throw serviceError('سجل المسير غير موجود', 404, 'PAYROLL_NOT_FOUND');
  }

  // Guard against double payout: "شهر واحد لا يُصرف مرتين (409)"
  if (payroll.status === 'PAID') {
    throw serviceError('شهر واحد لا يُصرف مرتين — تم صرف هذا المسير مسبقاً (409)', 409, 'ALREADY_PAID');
  }

  const netPayable = Number(payroll.netPayable || 0);

  return await prisma.$transaction(async (tx) => {
    // Claim the payroll before any money moves: of two concurrent calls only one flips the row
    const claimed = await tx.courierPayroll.updateMany({
      where: { id: payrollId, companyId, status: { in: ['DRAFT', 'APPROVED'] } },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (claimed.count === 0) {
      throw serviceError('شهر واحد لا يُصرف مرتين — تم صرف هذا المسير مسبقاً (409)', 409, 'ALREADY_PAID');
    }

    // The ledger rows this payroll pays for are closed with it, so the commissions page cannot pay
    // them again. If they changed since the payroll was calculated, it has to be recalculated.
    const { startOfMonth, endOfMonth } = monthRange(payroll.month);
    const ledger = await getUnpaidLedger(tx, {
      companyId,
      courierId: payroll.courierId,
      startOfMonth,
      endOfMonth,
      paysCommission: PAYS_COMMISSION.includes(payroll.compensationModel),
    });
    const deductions = roundMoney(Number(payroll.deductions || 0));
    const commission = roundMoney(Number(payroll.commission || 0));
    if (ledger.deductions !== deductions || (ledger.hasEarnings && ledger.earned !== commission)) {
      throw serviceError('تغيرت عمولات أو خصومات المندوب بعد حساب المسير، أعد احتسابه أولًا', 409, 'PAYROLL_OUTDATED');
    }
    if (ledger.ids.length > 0) {
      const closed = await tx.courierCommission.updateMany({
        where: { id: { in: ledger.ids }, companyId, status: 'DUE' },
        data: { status: 'PAID', paidAt: new Date(), paidBy: userId || 'SYSTEM' },
      });
      if (closed.count !== ledger.ids.length) {
        throw serviceError('تغيرت عمولات أو خصومات المندوب بعد حساب المسير، أعد احتسابه أولًا', 409, 'PAYROLL_OUTDATED');
      }
    }

    // Deductions above the month's earnings are not forgiven: they move to the next payroll
    const earnings = Number(payroll.baseSalary || 0) + Number(payroll.bonus || 0) + commission;
    const uncovered = roundMoney(deductions - earnings);
    if (uncovered > 0) {
      await tx.courierCommission.create({
        data: {
          companyId,
          courierId: payroll.courierId,
          commissionType: 'DEDUCTION',
          amount: -uncovered,
          status: 'DUE',
          notes: `مرحّل من خصومات مسير ${payroll.month}`,
          createdAt: new Date(Math.max(endOfMonth.getTime(), Date.now())),
        },
      });
    }

    // 1. Resolve Treasury Account
    let account = null;
    if (treasuryAccountId) {
      account = await tx.treasuryAccount.findFirst({
        where: { id: treasuryAccountId, companyId, isActive: true },
      });
    }

    if (!account) {
      account = await tx.treasuryAccount.findFirst({
        where: { companyId, isActive: true, isDefault: true },
      });
    }

    if (!account) {
      account = await tx.treasuryAccount.findFirst({
        where: { companyId, isActive: true },
      });
    }

    let treasuryTxId = null;
    if (account && netPayable > 0) {
      const updatedAccount = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { balance: { decrement: netPayable } },
      });
      const newBalance = Number(updatedAccount.balance);

      const txRecord = await tx.treasuryTransaction.create({
        data: {
          companyId,
          treasuryAccountId: account.id,
          amount: -netPayable,
          type: 'EXPENSE',
          runningBalance: newBalance,
          referenceType: 'COURIER_PAYROLL',
          referenceId: payroll.id,
          description: `صرف مسير راتب مندوب [${payroll.courier.name}] لشهر ${payroll.month} (${notes || 'صرف نقدي'})`,
          date: new Date(),
          createdById: userId || null,
        },
      });
      treasuryTxId = txRecord.id;
    }

    // 2. Mark payroll as PAID
    const paidRecord = await tx.courierPayroll.update({
      where: { id: payrollId },
      data: {
        paidBy: userId || 'SYSTEM',
        treasuryAccountId: account ? account.id : null,
        treasuryTransactionId: treasuryTxId,
        notes: notes ? (payroll.notes ? `${payroll.notes} | ${notes}` : notes) : payroll.notes,
      },
      include: { courier: true },
    });

    return paidRecord;
  });
}

module.exports = {
  computeCompensation,
  calculateCourierMonthEarnings,
  runMonthlyPayroll,
  listMonthlyPayroll,
  approvePayroll,
  payPayroll,
};
