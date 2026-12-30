jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
const { createPayout } = require('../../services/educationPartners/partnerLedger');

const buildPrisma = ({ due = [{ id: 'c1', amount: 100 }, { id: 'c2', amount: -10 }], treasuryFails = false } = {}) => {
  const tx = {
    $executeRaw: jest.fn(),
    educationPartner: { findFirst: jest.fn(async () => ({ id: 'p1', name: 'كريم' })) },
    educationPartnerCommission: { findMany: jest.fn(async () => due), updateMany: jest.fn() },
    educationPartnerPayoutRequest: { updateMany: jest.fn() },
    educationPartnerPayout: { create: jest.fn(async ({ data }) => ({ id: 'pay1', ...data })) },
    expenseCategory: { findFirst: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'cat1' })) },
    companyExpense: { create: jest.fn() },
    treasuryAccount: {
      findFirst: jest.fn(async () => ({ id: 't1' })),
      update: jest.fn(async () => {
        if (treasuryFails) throw new Error('treasury down');
        return { balance: 910 };
      }),
    },
    treasuryTransaction: { create: jest.fn() },
  };
  return { tx, prisma: { $transaction: (run) => run(tx) } };
};
const args = { companyId: 'co1', partnerId: 'p1', actorId: 'u1' };

describe('partner payout and the treasury', () => {
  test('takes the paid amount out once and lists it as an expense', async () => {
    const { tx, prisma } = buildPrisma();
    const { payout } = await createPayout(prisma, args);
    expect(payout.amount).toBe(90);
    expect(tx.treasuryAccount.update).toHaveBeenCalledTimes(1);
    expect(tx.treasuryAccount.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { balance: { decrement: 90 } } });
    expect(tx.companyExpense.create.mock.calls[0][0].data).toMatchObject({ companyId: 'co1', amount: 90, categoryId: 'cat1', beneficiary: 'كريم', status: 'PAID' });
    expect(tx.treasuryTransaction.create.mock.calls[0][0].data).toMatchObject({
      type: 'EXPENSE', amount: 90, runningBalance: 910, referenceType: 'EDUCATION_PARTNER_PAYOUT', referenceId: 'pay1',
    });
  });

  test('nothing due leaves the treasury alone', async () => {
    const { tx, prisma } = buildPrisma({ due: [] });
    await expect(createPayout(prisma, args)).rejects.toThrow('لا يوجد مبلغ مستحق للصرف');
    expect(tx.treasuryAccount.update).not.toHaveBeenCalled();
  });

  test('a treasury failure fails the payout too, so both are dropped', async () => {
    const { prisma } = buildPrisma({ treasuryFails: true });
    await expect(createPayout(prisma, args)).rejects.toThrow('treasury down');
  });
});
