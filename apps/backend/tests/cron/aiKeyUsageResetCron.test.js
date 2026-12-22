jest.mock('node-cron', () => ({ schedule: jest.fn() }));
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { startAiKeyUsageResetCron } = require('../../cron/aiKeyUsageResetCron');

describe('aiKeyUsageResetCron', () => {
  let updateMany;
  let tick;

  beforeEach(() => {
    jest.clearAllMocks();
    updateMany = jest.fn().mockResolvedValue({ count: 3 });
    getSharedPrismaClient.mockReturnValue({ aiKey: { updateMany } });
    startAiKeyUsageResetCron();
    tick = cron.schedule.mock.calls[0][1];
  });

  test('runs at midnight Cairo time', () => {
    expect(cron.schedule).toHaveBeenCalledWith('0 0 * * *', expect.any(Function), { timezone: 'Africa/Cairo' });
  });

  test('resets only the usage counter of keys that were used', async () => {
    await tick();
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({ where: { currentUsage: { gt: 0 } }, data: { currentUsage: 0 } });
  });

  test('a database failure does not crash the process', async () => {
    updateMany.mockRejectedValue(new Error('db down'));
    await expect(tick()).resolves.toBeUndefined();
  });
});
