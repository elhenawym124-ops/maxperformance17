// Late tasks reach each person as one message a day, not one per task.
jest.mock('node-cron', () => ({ schedule: jest.fn() }));
const mockPrisma = { task: { findMany: jest.fn() } };
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/taskNotificationService', () => ({
  notify: jest.fn(),
  notifyTaskStakeholders: jest.fn(),
  askTaskExecution: jest.fn(),
  helpers: { buildTaskVariables: (task) => ({ taskTitle: task.title }) },
}));

const cron = require('node-cron');
const service = require('../../services/taskNotificationService');
const { startTaskDeadlineScheduler } = require('../../cron/taskDeadlineCron');

const task = (id, over = {}) => ({ id, title: `مهمة ${id}`, companyId: 'c1', status: 'PENDING', assignedTo: 'emp', createdBy: 'boss', taskWatchers: [], ...over });

const run = async (late) => {
  jest.clearAllMocks();
  mockPrisma.task.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(late);
  startTaskDeadlineScheduler();
  await cron.schedule.mock.calls[0][1]();
  return Object.fromEntries(service.notify.mock.calls.map(([options]) => [options.userId, options]));
};

test('twenty late tasks are one message for the person and one for their manager', async () => {
  const sent = await run(Array.from({ length: 20 }, (_, i) => task(i + 1)));
  expect(service.notify).toHaveBeenCalledTimes(2);
  expect(sent.emp.message).toContain('لديك 20 مهمة متأخرة');
  expect(sent.emp.message).toContain('• مهمة 1\n');
  expect(sent.emp.message).not.toContain('مهمة 6');
  expect(sent.emp.message).toContain('و15 غيرها');
  expect(sent.boss.message).toContain('20 مهمة متأخرة من المهام التي تتابعها');
  expect(sent.boss).toMatchObject({ taskId: null, link: '/tasks', whatsappData: { templateName: 'TASK_OVERDUE' } });
  expect(sent.boss.whatsappData.contentOverride).toContain(sent.boss.message);
  expect(service.askTaskExecution).not.toHaveBeenCalled();
});

test('one late task keeps the question with buttons for its person', async () => {
  const sent = await run([task(1)]);
  expect(service.askTaskExecution).toHaveBeenCalledWith(expect.objectContaining({ taskId: 1, actorUserId: 'emp', notifyStakeholders: false }));
  expect(Object.keys(sent)).toEqual(['boss']);
  expect(sent.boss.link).toBe('/tasks/1');
});

test('work waiting for approval or on hold is not chased with its assignee', async () => {
  const sent = await run([task(1, { status: 'IN_REVIEW' }), task(2, { status: 'ON_HOLD' })]);
  expect(Object.keys(sent)).toEqual(['boss']);
  expect(sent.boss.message).toContain('مهمتان متأخرتان');
  expect(sent.boss.message).toContain('(بانتظار الاعتماد)');
  expect(service.askTaskExecution).not.toHaveBeenCalled();
});

test('someone with their own tasks and followed ones gets both in the same message, per company', async () => {
  const sent = await run([task(1), task(2), task(3, { assignedTo: 'other', createdBy: 'emp' }), task(4, { assignedTo: 'boss2', createdBy: 'boss2', taskWatchers: [{ userId: 'emp' }], companyId: 'c2' })]);
  expect(service.notify.mock.calls.filter(([o]) => o.userId === 'emp')).toHaveLength(2);
  const own = service.notify.mock.calls.find(([o]) => o.userId === 'emp' && o.companyId === 'c1')[0];
  expect(own.message).toMatch(/لديك مهمتان متأخرتان[\s\S]*مهمة متأخرة من المهام التي تتابعها/);
  expect(sent.boss.message).not.toContain('مهمة 3');
});
