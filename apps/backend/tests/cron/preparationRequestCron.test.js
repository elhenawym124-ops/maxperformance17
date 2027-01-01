// Runs the timed job as the server does, with the real tenant context. Only the database is made up.
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
const tenantContext = require('../../services/tenantContext');
const { triggerPreparationRequestReminders } = require('../../cron/preparationRequestCron');

const database = (overrides = {}) => {
  const seen = { bypassed: [] };
  const empty = async () => { seen.bypassed.push(tenantContext.isBypassed()); return []; };
  return {
    seen,
    prisma: { orderPreparationRequest: { findMany: empty }, activityLog: { findMany: empty }, ...overrides },
  };
};

test('looks at both lists, over all companies', async () => {
  const { prisma, seen } = database();
  await expect(triggerPreparationRequestReminders({ prisma })).resolves.toEqual({ reminded: 0, cancelQuestions: 0 });
  expect(seen.bypassed).toEqual([true, true]);
});

test('a failing reminder does not leave cancel questions open, and the next minute runs again', async () => {
  const closed = jest.fn(async () => []);
  const broken = database({
    orderPreparationRequest: { findMany: async () => { throw new Error('db'); } }, activityLog: { findMany: closed },
  });
  await expect(triggerPreparationRequestReminders({ prisma: broken.prisma })).rejects.toThrow('db');
  expect(closed).toHaveBeenCalledTimes(1);
  await expect(triggerPreparationRequestReminders({ prisma: database().prisma })).resolves.toMatchObject({ cancelQuestions: 0 });
});
