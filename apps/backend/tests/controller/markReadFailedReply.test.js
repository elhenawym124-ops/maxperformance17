jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  executeWithRetry: (run) => run(),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { markConversationAsRead } = require('../../controller/conversation/conversationCrudController');

test('opening a chat whose last reply failed keeps it among the unanswered', async () => {
  const rows = [
    { isFromCustomer: false, deliveryStatus: 'FAILED' },
    { isFromCustomer: true, deliveryStatus: null },
  ];
  const conversation = { id: 'c1', companyId: 'co', channel: 'FACEBOOK' };
  const prisma = {
    conversation: {
      findFirst: jest.fn(async () => conversation),
      findUnique: jest.fn(async () => conversation),
      update: jest.fn(async () => conversation),
    },
    message: {
      findMany: jest.fn(async () => []),
      updateMany: jest.fn(async () => ({ count: 0 })),
      count: jest.fn(async () => 0),
      // Applies the filter the way the database does: null only matches the null branch.
      findFirst: jest.fn(async ({ where }) => rows.find((row) => !where.OR || where.OR.some(({ deliveryStatus: rule }) => (
        rule === null ? row.deliveryStatus === null : row.deliveryStatus !== null && row.deliveryStatus !== rule.not
      )))),
    },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  const res = { status() { return this; }, json: jest.fn() };
  await markConversationAsRead({ params: { id: 'c1' }, body: {}, query: {}, user: { id: 'u', companyId: 'co' } }, res);
  expect(prisma.conversation.update.mock.calls[0][0].data).toMatchObject({ lastMessageIsFromCustomer: true });
});
