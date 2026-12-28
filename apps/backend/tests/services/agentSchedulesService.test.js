/** The desktop's list of scheduled work: reading it creates nothing, and pausing or running stays inside the company. */
const express = require('express');
const request = require('supertest');

const mockDb = {
  aiAgentSchedule: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  aiAgentRun: { findMany: jest.fn() },
  aiDeliveryOutbox: { findMany: jest.fn() },
  activityLog: { findMany: jest.fn() },
  companySkill: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  $executeRawUnsafe: jest.fn(),
  $queryRawUnsafe: jest.fn(),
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
  const { $executeRawUnsafe, $queryRawUnsafe, ...tables } = mockDb;
  $executeRawUnsafe.mockReset();
  $queryRawUnsafe.mockReset().mockResolvedValue([]);
  Object.values(tables).forEach((table) => Object.values(table).forEach((fn) => fn.mockReset()));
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
  mockDb.$queryRawUnsafe.mockRejectedValue(new Error('down'));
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

test('editing the time moves nextRunAt and keeps other context keys', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...schedule, context: { instruction: 'قديم', extra: 'keep' } });
  mockDb.aiAgentSchedule.update.mockResolvedValue({});
  const res = await request(app).patch('/agent/schedules/agent/s1').send({ instruction: 'جديد', targetTime: '14:30' });
  expect(res.status).toBe(200);
  expect(mockDb.aiAgentSchedule.update).toHaveBeenCalledWith({
    where: { id: 's1' },
    data: {
      context: { instruction: 'جديد', extra: 'keep' },
      targetTime: '14:30',
      nextRunAt: new Date('2026-12-24T12:30:00Z'),
    },
  });
});

test('a weekly task with no named day keeps its weekday when its time changes', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...schedule, scheduleType: 'WEEKLY', nextRunAt: new Date('2027-01-01T07:00:00Z') });
  expect((await request(app).patch('/agent/schedules/agent/s1').send({ targetTime: '11:00' })).status).toBe(200);
  expect(mockDb.aiAgentSchedule.update.mock.calls[0][0].data.nextRunAt.toISOString()).toBe('2027-01-01T09:00:00.000Z');
});

test('an event trigger changes only what was sent, inside its company', async () => {
  mockDb.$executeRawUnsafe.mockResolvedValue(1);
  expect((await request(app).patch('/agent/schedules/event/e1').send({ threshold: null })).status).toBe(200);
  const [sql, ...params] = mockDb.$executeRawUnsafe.mock.calls.at(-1);
  expect(sql).toBe('UPDATE public.agent_event_triggers SET threshold = $3 WHERE id = $1 AND "companyId" = $2');
  expect(params).toEqual(['e1', 'c1', null]);
});

test('an event nothing sends cannot be created or switched on, and a saved one is shown as stopped', async () => {
  const row = (id, eventType) => ({ id, agentId: 'a1', eventType, instruction: 'راجع', threshold: null, enabled: true, lastRunAt: null, lastStatus: null, lastResult: null });
  mockDb.$queryRawUnsafe.mockResolvedValue([row('e1', 'shipment.delayed'), row('e2', 'competitor.price_changed')]);
  mockDb.$executeRawUnsafe.mockResolvedValue(1);
  const events = (await request(app).get('/agent/schedules')).body.schedules.filter((item) => item.source === 'event');
  expect(events.map(({ id, enabled }) => [id, enabled])).toEqual([['e1', false], ['e2', true]]);

  const refused = await request(app).post('/agent/schedules').send({ scheduleType: 'EVENT', eventType: 'shipment.delayed', instruction: 'راجع' });
  expect(refused.status).toBe(400);
  expect((await request(app).patch('/agent/schedules/event/e1').send({ enabled: true })).status).toBe(400);
  expect(mockDb.$executeRawUnsafe.mock.calls.some(([sql]) => /INSERT|UPDATE/.test(sql))).toBe(false);
  expect((await request(app).patch('/agent/schedules/event/e1').send({ enabled: false })).status).toBe(200);
  expect((await request(app).patch('/agent/schedules/event/e2').send({ enabled: true })).status).toBe(200);
});

test('editing only the instruction leaves nextRunAt alone', async () => {
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...schedule });
  mockDb.aiAgentSchedule.update.mockResolvedValue({});
  expect((await request(app).patch('/agent/schedules/agent/s1').send({ instruction: 'راجع المخزون' })).status).toBe(200);
  expect(mockDb.aiAgentSchedule.update).toHaveBeenCalledWith({
    where: { id: 's1' },
    data: { context: { instruction: 'راجع المخزون' } },
  });
});

test("refuses a bad time, a key that does not fit the type, and another company's row", async () => {
  mockDb.aiAgentSchedule.findFirst.mockResolvedValue({ ...schedule });
  for (const body of [{ targetTime: '25:00' }, { intervalMinutes: 30 }, { dayOfWeek: 'MONDAY' }]) {
    const res = await request(app).patch('/agent/schedules/agent/s1').send(body);
    expect(res.status).toBe(400);
  }
  expect(mockDb.aiAgentSchedule.update).not.toHaveBeenCalled();

  mockDb.aiAgentSchedule.findFirst.mockResolvedValue(null);
  const res = await request(app).patch('/agent/schedules/agent/s1').send({ instruction: 'جديد' });
  expect(res.status).toBe(404);
  expect(mockDb.aiAgentSchedule.findFirst).toHaveBeenCalledWith({ where: { id: 's1', companyId: 'c1' } });
});

test('delete is scoped by company for all three sources', async () => {
  mockDb.aiAgentSchedule.deleteMany.mockResolvedValue({ count: 1 });
  mockDb.$executeRawUnsafe.mockResolvedValue(1);
  expect((await request(app).delete('/agent/schedules/agent/s1')).status).toBe(200);
  expect(mockDb.aiAgentSchedule.deleteMany).toHaveBeenCalledWith({ where: { id: 's1', companyId: 'c1' } });

  expect((await request(app).delete('/agent/schedules/event/e1')).status).toBe(200);
  const deleteEvent = mockDb.$executeRawUnsafe.mock.calls.at(-1);
  expect(deleteEvent[0]).toMatch(/DELETE FROM public\.agent_event_triggers/);
  expect(deleteEvent.slice(1)).toEqual(['e1', 'c1']);

  cronJobs._registerCronTask({ id: 'cron_1', companyId: 'c1', cronExpression: '0 8 * * *' });
  mockDb.companySkill.deleteMany.mockResolvedValue({ count: 1 });
  expect((await request(app).delete('/agent/schedules/job/cron_1')).status).toBe(200);
  expect(mockDb.companySkill.deleteMany).toHaveBeenCalledWith({
    where: { id: 'cron_1', companyId: 'c1', name: { startsWith: '[CRON] ' } },
  });
  expect(cronJobs._activeTasks.has('cron_1')).toBe(false);
});

test("a job of another company is not deleted and its timer keeps running", async () => {
  cronJobs._registerCronTask({ id: 'cron_other', companyId: 'c2', cronExpression: '0 8 * * *' });
  mockDb.companySkill.findMany.mockResolvedValue([]);
  const res = await request(app).delete('/agent/schedules/job/cron_other');
  expect(res.status).toBe(404);
  expect(res.body.message).toBe('المهمة غير موجودة');
  expect(mockDb.companySkill.deleteMany).not.toHaveBeenCalled();

  mockDb.companySkill.deleteMany.mockResolvedValue({ count: 0 });
  await cronJobs.deleteJob('c1', 'cron_other');
  expect(mockDb.companySkill.deleteMany).toHaveBeenCalledWith({
    where: { id: 'cron_other', companyId: 'c1', name: { startsWith: '[CRON] ' } },
  });
  expect(cronJobs._activeTasks.has('cron_other')).toBe(true);
});

test('two hand-made tasks for the same agent get different taskType', async () => {
  mockDb.aiAgentSchedule.create.mockImplementation(({ data }) => Promise.resolve({ id: 'n1', ...data }));
  const send = (instruction) => request(app).post('/agent/schedules').send({ agentId: 'a1', instruction });
  const first = await send('راجع المخزون');
  const second = await send('راجع الأسعار');
  expect(first.status).toBe(201);
  expect(first.body.schedule.taskType).toMatch(/^CUSTOM_AGENT_TASK_[0-9a-f]{8}$/);
  expect(second.body.schedule.taskType).not.toBe(first.body.schedule.taskType);
});
