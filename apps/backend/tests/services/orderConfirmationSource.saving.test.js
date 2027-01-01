/** The choice made on a screen reaches the order through the real services. */
const mockPrisma = {
  order: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  guestOrder: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  orderStatusHistory: { create: jest.fn(), findFirst: jest.fn() },
  orderStatusConfig: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
  orderStatusDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
  orderConfirmationSettings: { findUnique: jest.fn().mockResolvedValue(null) },
  orderAssignment: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  activityLog: { create: jest.fn().mockResolvedValue({}) },
  user: { findUnique: jest.fn().mockResolvedValue(null) },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn((run) => run()),
}));
jest.mock('../../services/orderWorkflowService', () => ({ requestStatusChange: jest.fn().mockResolvedValue(null) }));

const orderService = require('../../services/orderService');
const orderConfirmationService = require('../../services/orderConfirmationService');

const STAFF = 'cmstaff000000000000000001';
const order = {
  id: 'ord_1', orderNumber: 'ORD-1', companyId: 'comp_1', status: 'PENDING', metadata: null, orderItems: [], createdAt: new Date('2027-02-01'),
};
const savedSources = () =>
  mockPrisma.order.update.mock.calls.map(([call]) => call.data.confirmationSource).filter((value) => value !== undefined);

beforeEach(() => {
  mockPrisma.order.update.mockReset().mockImplementation(async ({ data }) => ({ ...order, ...data }));
  mockPrisma.order.updateMany.mockReset().mockResolvedValue({ count: 1 });
  mockPrisma.order.findFirst.mockReset().mockResolvedValue({ ...order, company: {} });
  jest.spyOn(orderService, 'validateConfiguredStatusTransition').mockResolvedValue(true);
  jest.spyOn(orderService, 'autoCreateTurboShipmentForOrder').mockResolvedValue(null);
  jest.spyOn(orderConfirmationService, 'getSettings').mockResolvedValue({ autoAssignOnConfirm: false });
  ['log', 'warn', 'error'].forEach((level) => jest.spyOn(console, level).mockImplementation(() => {}));
});
afterEach(() => jest.restoreAllMocks());

describe('confirming from the confirmation list', () => {
  test.each([
    ['EMPLOYEE', 'EMPLOYEE'],
    ['UNCONFIRMED', 'UNCONFIRMED'],
    [undefined, 'EMPLOYEE'],
    ['CUSTOMER_WHATSAPP', 'EMPLOYEE'], // a screen cannot claim to be the customer
  ])('a screen sending %s saves %s', async (sent, saved) => {
    await orderConfirmationService.confirmOrder('comp_1', 'ord_1', STAFF, null, { confirmationSource: sent });
    expect(savedSources().length).toBeGreaterThan(0);
    expect(new Set(savedSources())).toEqual(new Set([saved]));
  });
});

describe('changing the status', () => {
  const change = (status, actor, options) =>
    orderService.updateOrderStatus('ord_1', 'comp_1', status, 'note', actor, 'Someone', null, false, { skipCallAttemptGuard: true, ...options });

  test('the WhatsApp button saves the customer', async () => {
    await change('CONFIRMED', 'SYSTEM_WHATSAPP', { source: 'whatsapp_bot' });
    expect(savedSources()).toEqual(['CUSTOMER_WHATSAPP']);
  });

  test('a later stage leaves the source alone, and back to pending clears it', async () => {
    await change('PROCESSING', STAFF);
    expect(savedSources()).toEqual([]);
    mockPrisma.order.findFirst.mockResolvedValue({ ...order, status: 'CONFIRMED', confirmationSource: 'EMPLOYEE', company: {} });
    await change('PENDING', STAFF);
    expect(savedSources()).toEqual([null]);
  });

  test('confirming the guest copy of a store order also fills the real order', async () => {
    mockPrisma.guestOrder.findFirst.mockResolvedValue({ id: 'g1', orderNumber: 'ORD-1', companyId: 'comp_1', status: 'PENDING', metadata: null });
    mockPrisma.guestOrder.update.mockResolvedValue({ id: 'g1', orderNumber: 'ORD-1', companyId: 'comp_1', status: 'CONFIRMED' });
    mockPrisma.order.findFirst.mockResolvedValue(order);
    await orderService.updateGuestOrderStatus('g1', 'comp_1', 'CONFIRMED', null, STAFF, 'Someone', null, { confirmationSource: 'UNCONFIRMED' });
    expect(mockPrisma.order.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'CONFIRMED', confirmedBy: STAFF, confirmationSource: 'UNCONFIRMED',
    });
  });
});
