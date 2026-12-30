/** Numbers written in chats never reached the team's list (codetreps, 2026-12-30). */
jest.mock('../../middleware/requireEducationAppInstalled', () => ({ hasEducationApp: jest.fn() }));
jest.mock('../../services/educationDemoDayService', () => ({ ensureTablesExist: jest.fn() }));
jest.mock('../../controller/educationRegistrationsController', () => ({ saveDemoDayRequest: jest.fn() }));

const { hasEducationApp } = require('../../middleware/requireEducationAppInstalled');
const { saveDemoDayRequest } = require('../../controller/educationRegistrationsController');
const {
  PENDING_CHILD_NAME, REGISTERED_BY, ensureChatLeadRequest, closeChatLeadRequests,
} = require('../../services/educationChatLeadService');

function fakePrisma({ open = [], booked = [], enrolled = [], messages = [] } = {}) {
  const writes = [];
  const prisma = {
    $queryRawUnsafe: jest.fn(async (sql) => {
      if (sql.includes('education_demo_requests')) return open;
      if (sql.includes('education_demo_attendees')) return booked;
      return enrolled;
    }),
    $executeRawUnsafe: jest.fn(async (sql, ...params) => { writes.push({ sql, params }); return 1; }),
    $transaction: jest.fn(async (fn) => fn(prisma)),
    message: { findMany: jest.fn(async () => messages) },
    customer: { findFirst: jest.fn(async () => ({ firstName: 'Nada', lastName: 'Zohary' })) },
  };
  return { prisma, updates: () => writes.filter((w) => w.sql.includes('UPDATE')) };
}
const chat = { companyId: 'comp-1', phone: '01149336241', conversationId: 'conv-1', customerId: 'cust-1' };

beforeEach(() => {
  jest.clearAllMocks();
  hasEducationApp.mockResolvedValue(true);
  saveDemoDayRequest.mockResolvedValue({ status: 201, body: { success: true, data: { id: 'req-1' } } });
});

describe('ensureChatLeadRequest', () => {
  test('opens a request with the number, the parent and what they asked for', async () => {
    const { prisma } = fakePrisma({ messages: [{ content: '01149336241' }, { content: 'بكام؟ https://x.y/z' }] });
    expect(await ensureChatLeadRequest(prisma, chat)).toEqual({ status: 'created', requestId: 'req-1' });
    const [req, options] = saveDemoDayRequest.mock.calls[0];
    expect(req.body).toMatchObject({
      studentName: PENDING_CHILD_NAME, guardianName: 'Nada Zohary', phone: '01149336241', conversationId: 'conv-1',
      notes: 'من المحادثة: بكام؟ | 01149336241',
    });
    expect(options).toMatchObject({ companyId: 'comp-1', registeredByName: REGISTERED_BY, fromChat: true, chatCustomerId: 'cust-1' });
  });

  test('uses the child name when the agent already knows it', async () => {
    const { prisma } = fakePrisma();
    await ensureChatLeadRequest(prisma, { ...chat, childName: 'فريد محمود', childAge: 8 });
    expect(saveDemoDayRequest.mock.calls[0][0].body).toMatchObject({ studentName: 'فريد محمود', age: 8 });
  });

  test('completes the nameless request instead of opening a second one', async () => {
    const { prisma, updates } = fakePrisma({ open: [{ id: 'req-9', studentName: PENDING_CHILD_NAME, phone: '01149336241' }] });
    expect(await ensureChatLeadRequest(prisma, { ...chat, childName: 'فريد', childAge: 8 }))
      .toEqual({ status: 'open_request', requestId: 'req-9' });
    expect(updates()[0].params).toEqual(['فريد', 8, 'req-9', 'comp-1']);
    expect(saveDemoDayRequest).not.toHaveBeenCalled();
  });

  test('never renames a request that already has a child', async () => {
    const { prisma, updates } = fakePrisma({ open: [{ id: 'req-9', studentName: 'سليم', phone: '01149336241' }] });
    expect(await ensureChatLeadRequest(prisma, { ...chat, childName: 'رولا' })).toMatchObject({ status: 'open_request' });
    expect(updates()).toHaveLength(0);
  });

  test('notes a second number of the same chat once, without a second request', async () => {
    const row = { id: 'req-9', studentName: 'سليم', phone: '01012345678', notes: null };
    const { prisma, updates } = fakePrisma({ open: [row] });
    await ensureChatLeadRequest(prisma, chat);
    expect(updates()[0].params).toEqual(['رقم تاني: 01149336241', 'req-9', 'comp-1']);
    row.notes = 'رقم تاني: 01149336241';
    await ensureChatLeadRequest(prisma, chat);
    expect(updates()).toHaveLength(1);
    expect(saveDemoDayRequest).not.toHaveBeenCalled();
  });

  test.each([['booked', { booked: [{ id: 'att-1' }] }], ['enrolled', { enrolled: [{ id: 'enr-1' }] }]])(
    'leaves a customer who is already %s alone',
    async (status, rows) => {
      expect(await ensureChatLeadRequest(fakePrisma(rows).prisma, chat)).toEqual({ status });
      expect(saveDemoDayRequest).not.toHaveBeenCalled();
    }
  );

  test('does nothing for other companies and other numbers', async () => {
    const { prisma } = fakePrisma();
    expect(await ensureChatLeadRequest(prisma, { ...chat, phone: '0101234' })).toEqual({ status: 'skipped' });
    hasEducationApp.mockResolvedValue(false);
    expect(await ensureChatLeadRequest(prisma, chat)).toEqual({ status: 'skipped' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  test('reports a failed save instead of hiding it', async () => {
    saveDemoDayRequest.mockResolvedValue({ status: 500, body: { success: false, error: 'boom' } });
    await expect(ensureChatLeadRequest(fakePrisma().prisma, chat)).rejects.toThrow('boom');
  });
});

test('booking a child closes the nameless and same-child requests, not a brother', async () => {
  const { prisma, updates } = fakePrisma({
    open: [{ id: 'a', studentName: PENDING_CHILD_NAME }, { id: 'b', studentName: 'عمر' }, { id: 'c', studentName: 'سليم' }],
  });
  await closeChatLeadRequests(prisma, {
    companyId: 'comp-1', phone: '01149336241', studentName: 'عمر أحمد', demoDayId: 'day-1', attendeeId: 'att-1',
  });
  expect(updates().map((u) => u.params[2])).toEqual(['a', 'b']);
});
