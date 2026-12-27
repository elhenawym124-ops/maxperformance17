/** The desktop's list of scheduled work: reading it creates nothing, and pausing or running stays inside the company. */
const express = require('express');
const request = require('supertest');

const mockDb = {
  aiAgentSchedule: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  aiAgentRun: { findMany: jest.fn() },
  aiDeliveryOutbox: { findMany: jest.fn() },
  activityLog: { findMany: jest.fn() },
  companySkill: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
};
const mockUser = { id: 'u1', companyId: 'c1', role: 'OWNER' };
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockDb) }));
jest.mock('../../utils/verifyToken', () => ({ authenticateToken: (req, _res, next) => { req.user = mockUser; next(); } }));
jest.mock('../../services/aiServiceAdminClient', () => ({ chatWithAgent: jest.fn() }));

const cronJobs = require('../../services/aiCronSchedulerService');
const { chatWithAgent } = require('../../services/aiServiceAdminClient');

const app = express();
app.use(express.json());
app.use('/agent', require('../../routes/agentControlRoutes'));

const schedule = {
  id: 's1', companyId: 'c1', agentId: 'a1', taskType: 'COMPETITOR', scheduleType: 'DAILY', targetTime: '09:00', intervalMinutes: 30,
  timezone: 'Africa/Cairo', enabled: true, nextRunAt: new Date('2026-12-25T07:00:00Z'), lastRunAt: new Date('2026-12-24T07:00:00Z'),
  lastStatus: 'SUCCESS', lastTaskId: 't1', context: { instruction: 'راجع أسعار المنافسين' },
};
const job = (enabled = true) => ({
  id: 'cron_1', companyId: 'c1', name: '[CRON] ملخص', description: 'كل يوم الساعة 8 ابعت ملخص الأوردرات', enabled,
  metadata: JSON.stringify({ cronExpression: '0 8 * * *', taskType: 'SALES', lastStatus: 'FAILED', lastReply: 'تعذر' }), createdAt: new Date(),
});

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Object.values(mockDb).forEach((table) => Object.values(table).forEach((fn) => fn.mockReset()));
  mockDb.aiAgentSchedule.findMany.mockResolvedValue([schedule]);
  mockDb.aiAgentRun.findMany.mockResolvedValue([{ taskId: 't1', output: { reply: 'السعر نزل' } }]);
  mockDb.aiDeliveryOutbox.findMany.mockResolvedValue([]);
  mockDb.activityLog.findMany.mockResolvedValue([]);
  mockDb.companySkill.findMany.mockResolvedValue([job()]);
  mockDb.companySkill.updateMany.mockResolvedValue({ count: 1 });
  chatWithAgent.mockReset().mockResolvedValue({ reply: 'تم' });
});
afterEach(() => {
  cronJobs._activeTasks.forEach((task) => task.stop());
  cronJobs._activeTasks.clear();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('lists both schedulers with the last result, and writes nothing', async () => {
  const { body } = await request(app).get('/agent/schedules');
  expect(body.schedules).toMatchObject([
    { source: 'agent', id: 's1', agentId: 'a1', instruction: 'راجع أسعار المنافسين', scheduleType: 'DAILY', lastFailed: false, lastResult: 'السعر نزل' },
    { source: 'job', id: 'cron_1', cronExpression: '0 8 * * *', lastFailed: true, lastResult: 'تعذر' },
  ]);
  for (const table of [mockDb.companySkill, mockDb.aiAgentSchedule]) {
    for (const write of ['create', 'update', 'updateMany']) if (table[write]) expect(table[write]).not.toHaveBeenCalled();
  }
  for (const { companyId } of [mockDb.aiAgentSchedule, mockDb.aiAgentRun, mockDb.companySkill].map((table) => table.findMany.mock.calls[0][0].where)) {
    expect(companyId).toBe('c1');
  }
});

test('a run that never reported back is not shown as running forever', async () => {
  const running = async (minutesAgo) => {
    const lastRunAt = new Date(Date.now() - minutesAgo * 60_000);
    mockDb.aiAgentSchedule.findMany.mockResolvedValue([{ ...schedule, lastStatus: 'ENQUEUED', lastRunAt }]);
    return (await request(app).get('/agent/schedules')).body.schedules[0].running;
  };
  expect(await running(2)).toBe(true);
  expect(await running(60)).toBe(false);
});

test('shows one scheduler when the other cannot be read, and fails when neither can', async () => {
  mockDb.aiAgentSchedule.findMany.mockRejectedValue(new Error('column missing'));
  expect((await request(app).get('/agent/schedules')).body.schedules).toHaveLength(1);
  jest.spyOn(cronJobs, 'listJobs').mockRejectedValue(new Error('down'));
  const res = await request(app).get('/agent/schedules');
  expect(res.status).toBe(500);
  expect(JSON.stringify(res.body)).not.toContain('column missing');
});

test('a resumed schedule waits for its next time instead of running at once', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...schedule, enabled: false, nextRunAt: new Date('2026-12-01T07:00:00Z') });
  expect((await request(app).patch('/agent/schedules/agent/s1').send({ enabled: true })).status).toBe(200);
  expect(mockDb.aiAgentSchedule.findFirst).toHaveBeenCalledWith({ where: { id: 's1', companyId: 'c1' } });
  expect(mockDb.aiAgentSchedule.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { enabled: true, nextRunAt: new Date('2026-12-25T07:00:00Z') } });
});

test("another company's schedule can be neither paused nor run", async () => {
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue(null);
  mockDb.aiAgentSchedule.updateMany.mockResolvedValue({ count: 0 });
  mockDb.companySkill.findMany.mockResolvedValue([]);
  expect((await request(app).patch('/agent/schedules/agent/x').send({ enabled: false })).status).toBe(404);
  expect((await request(app).patch('/agent/schedules/job/x').send({ enabled: false })).status).toBe(404);
  expect((await request(app).post('/agent/schedules/agent/x/run')).status).toBe(409);
  expect((await request(app).post('/agent/schedules/job/x/run')).status).toBe(409);
  expect(mockDb.aiAgentSchedule.updateMany.mock.calls[0][0].where).toEqual({ id: 'x', companyId: 'c1', enabled: true });
  expect(mockDb.companySkill.updateMany).not.toHaveBeenCalled();
});

test('refuses an unknown source and a missing state', async () => {
  expect((await request(app).patch('/agent/schedules/other/s1').send({ enabled: true })).status).toBe(400);
  expect((await request(app).patch('/agent/schedules/agent/s1').send({})).status).toBe(400);
});

test('a paused job stops its timer, and one paused elsewhere is skipped when its timer fires', async () => {
  cronJobs._registerCronTask({ id: 'cron_1', companyId: 'c1', cronExpression: '0 8 * * *' });
  const task = cronJobs._activeTasks.get('cron_1');
  expect(cronJobs.nextRunOf('cron_1')).toBeInstanceOf(Date);

  mockDb.companySkill.findMany.mockResolvedValue([job(false)]);
  await task.execute();
  expect(chatWithAgent).not.toHaveBeenCalled();

  await request(app).patch('/agent/schedules/job/cron_1').send({ enabled: false });
  expect(mockDb.companySkill.updateMany).toHaveBeenCalledWith({ where: { id: 'cron_1', companyId: 'c1', name: { startsWith: '[CRON] ' } }, data: { enabled: false } });
  expect(cronJobs._activeTasks.has('cron_1')).toBe(false);
});

test('running a job answers at once and runs it once', async () => {
  let finish;
  chatWithAgent.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  expect((await request(app).post('/agent/schedules/job/cron_1/run')).status).toBe(202);
  expect(chatWithAgent).toHaveBeenCalledTimes(1);
  finish({ reply: 'تم' });
});

test('gathers what scheduled work produced, newest first', async () => {
  mockDb.aiAgentRun.findMany.mockResolvedValue([
    { id: 'r1', agentId: 'a1', stepName: 'COMPETITOR', output: { reply: 'السعر نزل' }, createdAt: new Date('2026-12-24T07:00:00Z') },
    { id: 'r2', agentId: 'a1', stepName: 'COMPETITOR', output: null, createdAt: new Date('2026-12-24T08:00:00Z') },
  ]);
  mockDb.activityLog.findMany.mockResolvedValue([{ id: 'l1', metadata: JSON.stringify({ reportText: 'متوسط الطلب 640' }), createdAt: new Date('2026-12-24T09:00:00Z') }]);
  const { body } = await request(app).get('/agent/schedules/results');
  expect(body.results.map(({ id, text }) => [id, text])).toEqual([['l1', 'متوسط الطلب 640'], ['r1', 'السعر نزل']]);
});

test('preserves WEEKLY scheduleType and dayOfWeek when listing and resuming', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
  const weeklySchedule = {
    ...schedule,
    id: 'mb_meta_weekly',
    taskType: 'MEDIA_BUYER_META_UPDATES',
    scheduleType: 'WEEKLY',
    targetTime: '09:00',
    context: { instruction: 'تحديثات ميتا الأسبوعية', dayOfWeek: 'SUNDAY' },
  };
  mockDb.aiAgentSchedule.findMany.mockResolvedValue([weeklySchedule]);
  const { body } = await request(app).get('/agent/schedules');
  expect(body.schedules[0]).toMatchObject({
    id: 'mb_meta_weekly',
    scheduleType: 'WEEKLY',
    dayOfWeek: 'SUNDAY',
    targetTime: '09:00',
  });

  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...weeklySchedule, enabled: false });
  expect((await request(app).patch('/agent/schedules/agent/mb_meta_weekly').send({ enabled: true })).status).toBe(200);
  const updateArg = mockDb.aiAgentSchedule.update.mock.calls[0][0].data;
  expect(updateArg.enabled).toBe(true);
  // 2026-12-28 is Monday -> next Sunday is 2027-01-03 09:00 Africa/Cairo (07:00Z)
  expect(updateArg.nextRunAt.toISOString()).toBe('2027-01-03T07:00:00.000Z');
});
