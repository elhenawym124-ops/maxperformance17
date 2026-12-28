const { getSharedPrismaClient } = require('../sharedDatabase');
const { toCents, fromCents, PosError } = require('./posMoney');
const { getSettings, getRegister } = require('./posSettingsService');
const { cashierNameOf, offlineActor } = require('./posAccess');
const { TX, clientId } = require('./posSaleService');

const amountCents = (value, name) => {
  const cents = toCents(value);
  if (value == null || value === '' || !Number.isFinite(cents) || cents < 0) {
    throw new PosError(400, 'INVALID_AMOUNT', `${name} غير صحيح`);
  }
  return cents;
};

async function openShift({ companyId, user: sender, body = {} }) {
  const prisma = getSharedPrismaClient();
  const user = await offlineActor(companyId, sender, body);
  const clientShiftId = clientId(body.clientShiftId, 'رقم الوردية');
  const register = await getRegister(companyId, body.registerId || '', { any: body.openedOffline === true });
  const findMine = () => prisma.posShift.findUnique({
    where: { companyId_clientShiftId: { companyId, clientShiftId } },
  });
  const existing = await findMine();
  if (existing) return existing;

  const opened = new Date(body.openedAt);
  const openedAt = body.openedOffline === true && opened <= new Date() ? opened : new Date();
  try {
    return await prisma.posShift.create({
      data: {
        companyId,
        registerId: register.id,
        clientShiftId,
        openKey: register.id,
        cashierId: user.id,
        cashierName: cashierNameOf(user),
        openingCash: fromCents(amountCents(body.openingCash, 'رصيد بداية الوردية')),
        openedAt,
      },
    });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    const mine = await findMine();
    if (mine) return mine;
    throw new PosError(409, 'SHIFT_ALREADY_OPEN', 'فيه وردية مفتوحة على الكاشير ده');
  }
}

/** Everything that went through the drawer, and every other payment method, in one shift. */
async function computeShiftTotals(db, shift) {
  const [sales, payments, returns, movements] = await Promise.all([
    db.posSale.aggregate({
      where: { shiftId: shift.id }, _count: true, _sum: { total: true, discount: true, tax: true, serviceCharge: true },
    }),
    db.posPayment.groupBy({ by: ['method'], where: { sale: { shiftId: shift.id } }, _sum: { amount: true } }),
    db.posReturn.groupBy({ by: ['method'], where: { shiftId: shift.id }, _sum: { amount: true }, _count: true }),
    db.posCashMovement.groupBy({ by: ['type'], where: { shiftId: shift.id }, _sum: { amount: true } }),
  ]);
  const sumOf = (rows, key, value) => toCents(rows.find((row) => row[key] === value)?._sum.amount);
  const cashIn = sumOf(movements, 'type', 'IN');
  const cashOut = sumOf(movements, 'type', 'OUT');
  const expectedCash = toCents(shift.openingCash)
    + sumOf(payments, 'method', 'CASH') - sumOf(returns, 'method', 'CASH') + cashIn - cashOut;
  const byMethod = (rows) => Object.fromEntries(rows.map((row) => [row.method, Number(row._sum.amount)]));
  return {
    salesCount: sales._count,
    salesTotal: Number(sales._sum.total || 0),
    discountTotal: Number(sales._sum.discount || 0),
    taxTotal: Number(sales._sum.tax || 0),
    serviceChargeTotal: Number(sales._sum.serviceCharge || 0),
    payments: byMethod(payments),
    returnsCount: returns.reduce((sum, row) => sum + row._count, 0),
    refunds: byMethod(returns),
    cashIn: fromCents(cashIn),
    cashOut: fromCents(cashOut),
    expectedCash: fromCents(expectedCash),
  };
}

async function getShift(companyId, id) {
  const shift = await getSharedPrismaClient().posShift.findFirst({
    // A shift opened offline is known to its device only by the id made there.
    where: { companyId, OR: [{ id }, { clientShiftId: id }] },
    include: { register: { select: { name: true, code: true } }, cashMovements: true },
  });
  if (!shift) throw new PosError(404, 'SHIFT_NOT_FOUND', 'الوردية غير موجودة');
  return shift;
}

async function getCurrentShift(companyId, registerId) {
  const prisma = getSharedPrismaClient();
  const shift = await prisma.posShift.findFirst({ where: { companyId, registerId: String(registerId || ''), status: 'OPEN' } });
  return shift ? { ...shift, live: await computeShiftTotals(prisma, shift) } : null;
}

const assertOwner = (shift, user, canManage) => {
  if (!canManage && shift.cashierId !== user.id) {
    throw new PosError(403, 'NOT_YOUR_SHIFT', 'الوردية دي باسم كاشير تاني');
  }
};

async function addCashMovement({ companyId, user: sender, canManage, shiftId: givenId, body = {} }) {
  const prisma = getSharedPrismaClient();
  const user = await offlineActor(companyId, sender, body);
  const clientMovementId = clientId(body.clientMovementId, 'رقم الحركة');
  const type = body.type === 'IN' || body.type === 'OUT' ? body.type : null;
  if (!type) throw new PosError(400, 'INVALID_TYPE', 'نوع الحركة غير صحيح');
  const cents = amountCents(body.amount, 'المبلغ');
  if (!cents) throw new PosError(400, 'INVALID_AMOUNT', 'المبلغ غير صحيح');
  const reason = String(body.reason || '').trim().slice(0, 200);
  if (!reason) throw new PosError(400, 'REASON_REQUIRED', 'اكتب سبب الحركة');

  const shift = await getShift(companyId, givenId);
  const shiftId = shift.id;
  assertOwner(shift, user, canManage);
  const happenedAt = new Date(body.happenedAt);
  const where = { companyId_clientMovementId: { companyId, clientMovementId } };
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.posCashMovement.findUnique({ where });
      if (existing) return existing;
      const { count } = await tx.posShift.updateMany({
        where: { id: shiftId, companyId, status: 'OPEN' }, data: { updatedAt: new Date() },
      });
      if (!count) throw new PosError(409, 'SHIFT_CLOSED', 'الوردية اتقفلت');
      return tx.posCashMovement.create({
        data: { companyId, shiftId, clientMovementId, type, amount: fromCents(cents), reason, createdById: user.id,
          ...(body.offline === true && happenedAt <= new Date() ? { createdAt: happenedAt } : {}),
        },
      });
    }, TX);
  } catch (error) {
    if (error.code === 'P2002') return prisma.posCashMovement.findUnique({ where });
    throw error;
  }
}

/** Moves what the shift earned into the treasury; the opening float stays in the drawer. */
async function postToTreasury(tx, { companyId, treasuryAccountId, shift, cents, user }) {
  if (!treasuryAccountId || !cents) return;
  const account = await tx.treasuryAccount.findFirst({ where: { id: treasuryAccountId, companyId, isActive: true } });
  if (!account) return;
  const amount = fromCents(Math.abs(cents));
  const updated = await tx.treasuryAccount.update({
    where: { id: account.id },
    data: { balance: cents > 0 ? { increment: amount } : { decrement: amount } },
  });
  await tx.treasuryTransaction.create({
    data: {
      companyId,
      treasuryAccountId: account.id,
      amount,
      type: cents > 0 ? 'DEPOSIT' : 'WITHDRAWAL',
      runningBalance: Number(updated.balance),
      referenceType: 'POS_SHIFT',
      referenceId: shift.id,
      description: `وردية كاشير: ${shift.cashierName}`,
      createdById: user.id || null,
    },
  });
}

async function closeShift({ companyId, user: sender, canManage, shiftId: givenId, body = {} }) {
  const prisma = getSharedPrismaClient();
  const user = await offlineActor(companyId, sender, body);
  const counted = amountCents(body.countedCash, 'المبلغ المعدود');
  const open = await getShift(companyId, givenId);
  const shiftId = open.id;
  assertOwner(open, user, canManage);
  const ended = new Date(body.closedAt);
  const closedAt = body.closedOffline === true && ended >= open.openedAt && ended <= new Date() ? ended : new Date();
  const settings = await getSettings(companyId);

  return prisma.$transaction(async (tx) => {
    // First writer wins, and sales still being saved finish before the totals are read.
    const { count } = await tx.posShift.updateMany({
      where: { id: shiftId, companyId, status: 'OPEN' },
      data: { status: 'CLOSED', openKey: null, closedAt, closedById: user.id || null },
    });
    const shift = await tx.posShift.findFirst({ where: { id: shiftId, companyId } });
    if (!count) return shift; // closed before: sending the close twice changes nothing
    const totals = await computeShiftTotals(tx, shift);
    await postToTreasury(tx, {
      companyId, treasuryAccountId: settings.treasuryAccountId, shift, user,
      cents: counted - toCents(shift.openingCash),
    });
    return tx.posShift.update({
      where: { id: shiftId },
      data: {
        totals,
        expectedCash: totals.expectedCash,
        countedCash: fromCents(counted),
        difference: fromCents(counted - toCents(totals.expectedCash)),
        notes: body.notes ? String(body.notes).slice(0, 500) : null,
      },
    });
  }, TX);
}

const listShifts = (companyId, { registerId, page = 1 } = {}) =>
  getSharedPrismaClient().posShift.findMany({
    where: { companyId, ...(registerId ? { registerId: String(registerId) } : {}) },
    orderBy: { openedAt: 'desc' },
    skip: (Math.max(1, Number(page) || 1) - 1) * 50,
    take: 50,
    include: { register: { select: { name: true, code: true } } },
  });

module.exports = {
  openShift, getShift, getCurrentShift, addCashMovement, closeShift, listShifts, computeShiftTotals,
};
