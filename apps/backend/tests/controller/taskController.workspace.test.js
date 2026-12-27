// Handlers of the merchant tasks section that failed on every call, or let one company reach another's data.
const mockPrisma = {
  task: { findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
  taskChecklist: { findMany: jest.fn() },
  taskChecklistItem: { findFirst: jest.fn(), update: jest.fn(), delete: jest.fn() },
  timeEntry: { findMany: jest.fn(), create: jest.fn() },
  taskDependency: { findFirst: jest.fn(), create: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/taskWebhookService', () => ({ queueTaskWebhook: jest.fn() }));
jest.mock('../../services/taskNotificationService', () => ({
  notify: jest.fn(),
  notifyTaskStakeholders: jest.fn(),
  helpers: { buildTaskVariables: () => ({}), normalizeStatusLabel: (s) => s, normalizePriorityLabel: (s) => s, formatDate: String },
}));

const taskController = require('../../controller/taskController');
const recurringTaskService = require('../../services/recurringTaskService');

const manager = { userId: 'boss', companyId: 'c1', role: 'COMPANY_ADMIN' };
const employee = { userId: 'emp', companyId: 'c1', role: 'AGENT' };

const run = async (handler, { user = manager, params = {}, query = {}, body = {} } = {}) => {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; res.headersSent = true; return res; };
  await handler({ user, params, query, body, headers: {} }, res);
  return res;
};

beforeEach(() => {
  Object.values(mockPrisma).forEach((model) => Object.values(model).forEach((fn) => fn.mockReset()));
});

test('the board has a column for every status', async () => {
  mockPrisma.task.findMany.mockResolvedValue([{ id: 't1', status: 'IN_REVIEW' }, { id: 't2', status: 'ON_HOLD' }]);
  const res = await run(taskController.getKanbanTasks);
  expect(res.body.data.IN_REVIEW).toHaveLength(1);
  expect(res.body.data.ON_HOLD).toHaveLength(1);
});

test('an employee sees only their own tasks on the board', async () => {
  mockPrisma.task.findMany.mockResolvedValue([]);
  await run(taskController.getKanbanTasks, { user: employee });
  expect(mockPrisma.task.findMany.mock.calls[0][0].where.OR).toContainEqual({ assignedTo: 'emp' });
});

test('moving a card looks up the card in the address, and an unrelated employee is refused', async () => {
  mockPrisma.task.findFirst.mockResolvedValue({ id: 't1', status: 'PENDING', assignedTo: 'x', createdBy: 'y' });
  const res = await run(taskController.updateTaskOrder, { user: employee, params: { id: 't1' }, body: { newStatus: 'COMPLETED' } });
  expect(mockPrisma.task.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', companyId: 'c1' });
  expect(res.statusCode).toBe(403);
  expect(mockPrisma.task.updateMany).not.toHaveBeenCalled();
});

test('checklists carry their items and counts', async () => {
  mockPrisma.taskChecklist.findMany.mockResolvedValue([
    { id: 'l1', title: 'x', taskChecklistItems: [{ id: 'i1', isCompleted: true }, { id: 'i2', isCompleted: false }] },
  ]);
  const res = await run(taskController.getChecklists, { params: { taskId: 't1' } });
  expect(res.body.data[0]).toMatchObject({ completedCount: 1, totalCount: 2 });
  expect(res.body.data[0].items).toHaveLength(2);
});

test("another company's checklist item is not found", async () => {
  mockPrisma.taskChecklistItem.findFirst.mockResolvedValue(null);
  const edit = await run(taskController.updateChecklistItem, { params: { itemId: 'i1' }, body: { content: 'x' } });
  const remove = await run(taskController.deleteChecklistItem, { params: { itemId: 'i1' } });
  expect([edit.statusCode, remove.statusCode]).toEqual([404, 404]);
  expect(mockPrisma.taskChecklistItem.findFirst.mock.calls[0][0].where.taskChecklist).toEqual({ companyId: 'c1' });
  expect(mockPrisma.taskChecklistItem.update).not.toHaveBeenCalled();
  expect(mockPrisma.taskChecklistItem.delete).not.toHaveBeenCalled();
});

test('time and links need tasks of the same company', async () => {
  mockPrisma.task.findFirst.mockResolvedValue(null);
  mockPrisma.task.count.mockResolvedValue(1);
  const time = await run(taskController.addManualTimeEntry, { params: { taskId: 't9' }, body: { duration: 5, startTime: new Date() } });
  const link = await run(taskController.addDependency, { params: { taskId: 't1' }, body: { dependsOnId: 't9' } });
  expect([time.statusCode, link.statusCode]).toEqual([404, 404]);
  expect(mockPrisma.timeEntry.create).not.toHaveBeenCalled();
  expect(mockPrisma.taskDependency.create).not.toHaveBeenCalled();
});

test('an unknown status is refused before anything is read', async () => {
  const res = await run(taskController.updateTaskStatus, { params: { id: 't1' }, body: { status: 'nonsense' } });
  expect(res.statusCode).toBe(400);
});

test('deleting an open repeating task ends its series; deleting a finished one does not', async () => {
  mockPrisma.task.findFirst.mockResolvedValue(null);
  const task = { id: 't2', parentTaskId: 't1', companyId: 'c1', title: 'daily' };
  await recurringTaskService.detachFromSeries({ ...task, status: 'COMPLETED' });
  expect(mockPrisma.task.updateMany).not.toHaveBeenCalled();
  await recurringTaskService.detachFromSeries({ ...task, status: 'PENDING' });
  expect(mockPrisma.task.updateMany).toHaveBeenCalledWith({
    where: { companyId: 'c1', title: 'daily', OR: [{ id: 't1' }, { parentTaskId: 't1' }] },
    data: { isRecurring: false },
  });
});
