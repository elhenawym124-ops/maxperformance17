const mockPush = jest.fn(async () => ({}));
const mockSend = jest.fn();
const mockEmit = jest.fn();
const mockRows = [];
const mockPrisma = { notification: { create: jest.fn(async ({ data }) => { mockRows.push(data); return data; }) } };
jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../../services/browserPushService', () => ({ sendBrowserPushToUser: mockPush }));
jest.mock('../../../services/socketService', () => ({
  sendToUser: mockSend, getIO: () => ({ to: (room) => ({ emit: (event, data) => mockEmit(room, event, data) }) }),
}));
jest.mock('../../../services/orderTickets/people', () => ({ managers: async () => [{ id: 'boss' }, { id: 'u1' }] }));

const notify = require('../../../services/orderTickets/notify');
const { getNotificationType } = require('../../../services/notificationPreferencesService');

const ticket = {
  id: 't1', companyId: 'c1', orderId: 'o1', kind: 'LATE', status: 'NEW', note: null, assignedTo: 'u1', assignedToName: 'سارة',
  order: { orderNumber: '1001', customerName: 'منى', customerPhone: '01000000000' },
};
beforeEach(() => { jest.clearAllMocks(); mockRows.length = 0; });

test('the owner gets one bell row and one phone notice that open the ticket', async () => {
  await notify.assigned(ticket, 'someone');
  expect(mockRows).toMatchObject([{ userId: 'u1', companyId: 'c1', type: 'order_ticket', data: { url: '/orders/tickets?id=t1' } }]);
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', typeId: 'order_ticket', url: '/orders/tickets?id=t1' }));
  // A type that is not in the list is dropped by the browser delivery rule without a word.
  expect(getNotificationType('order_ticket')?.channels).toEqual(expect.arrayContaining(['push', 'browser']));
});

test('nobody is told about what they did themselves', async () => {
  await notify.assigned(ticket, 'u1');
  expect(mockRows).toHaveLength(0);
  expect(mockPush).not.toHaveBeenCalled();
});

test('a late ticket reaches the owner and the managers, each once', async () => {
  await notify.overdue(ticket);
  expect(mockRows.map((row) => row.userId)).toEqual(['u1', 'boss']);
});

test('one failing person does not stop the others, and the live refresh carries no customer data', async () => {
  const quiet = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockPrisma.notification.create.mockRejectedValueOnce(new Error('down'));
  await notify.overdue(ticket);
  expect(mockPush).toHaveBeenCalledTimes(2);
  quiet.mockRestore();
  notify.changed(ticket);
  expect(mockEmit).toHaveBeenCalledWith('company_c1', 'order:ticket', { id: 't1', orderId: 'o1', orderNumber: '1001', status: 'NEW' });
});
