// A COD deposit paid after the Turbo waybill was issued must lower what Turbo collects, and nothing else on it.
jest.mock('axios', () => ({ post: jest.fn(), get: jest.fn() }));
jest.mock('../../services/kashierService', () => ({
  getSessionStatus: async () => ({ success: true, status: 'SUCCESS', capturedAmount: 200 }),
}));
jest.mock('../../services/orderService', () => ({ updateOrderStatus: jest.fn() }));

const mockPrisma = {
  order: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  company: { findUnique: jest.fn() },
  shippingCompany: { findFirst: jest.fn() },
  activityLog: { create: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  safeQuery: (fn) => fn(),
}));

const axios = require('axios');
const orderService = require('../../services/orderService');
const TurboService = require('../../services/turboService');
const CodDepositService = require('../../services/codDepositService');

const dbOrder = {
  id: 'ord-1',
  orderNumber: 'ORD-1',
  companyId: 'co-1',
  status: 'PENDING',
  customerName: 'عميل تجربة',
  customerPhone: '01012345678',
  shippingAddress: 'شارع الهرم امام مسجد النور',
  governorate: 'الجيزة',
  city: 'فيصل',
  total: 770,
  shipping: 70,
  paymentMethod: 'CASH',
  paymentStatus: 'PENDING',
  codDepositAmount: 200,
  codDepositPaid: false,
  codDepositSessionId: 'sess-1',
  metadata: JSON.stringify({ turboAreaResolution: { status: 'resolved', governorate: 'الجيزة', area: 'فيصل' } }),
  notes: null,
  turboShipmentId: 'T-1',
  turboTrackingNumber: 'B-1',
  turboShipmentStatus: 'turbo_sent',
};
const relations = {
  customer: null,
  orderItems: [{ productName: 'حذاء', productColor: 'أسود', productSize: '42', quantity: 1, price: 700 }],
  company: { id: 'co-1', turboApiKey: 'key', turboEnabled: true },
};

let stored;
const seed = (overrides = {}) => { stored = { ...dbOrder, ...overrides }; };
const edits = () => axios.post.mock.calls.filter(([url]) => url.endsWith('/edit-order')).map(([, body]) => body);
const flush = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate); };
const payDeposit = async () => {
  const result = await CodDepositService.handleDepositWebhook({ sessionId: 'sess-1', status: 'SUCCESS' });
  await flush();
  return result;
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  seed();
  mockPrisma.order.findUnique.mockImplementation(async () => ({ ...stored }));
  mockPrisma.order.findFirst.mockImplementation(async () => ({ ...stored }));
  mockPrisma.order.update.mockImplementation(async ({ data, include }) => {
    stored = { ...stored, ...data };
    return include ? { ...stored, ...relations } : { ...stored };
  });
  mockPrisma.company.findUnique.mockResolvedValue({ turboMainClientCode: 1, turboSenderNumber: '01000000000' });
  mockPrisma.shippingCompany.findFirst.mockResolvedValue(null);
  mockPrisma.activityLog.create.mockResolvedValue({});
  axios.get.mockImplementation(async (url) => ({
    data: url.includes('get-area')
      ? { success: 1, feed: [{ id: 1, name: 'فيصل' }, { id: 2, name: 'الهرم' }] }
      : { success: 1, feed: [{ id: 2, name: 'الجيزة' }] },
  }));
  axios.post.mockResolvedValue({ data: { success: 1, result: { code: 'T-1', bar_code: 'B-1' } } });
});

test('existing shipment: Turbo is told the total minus the deposit', async () => {
  await payDeposit();
  expect(edits()).toEqual([expect.objectContaining({ code: 'T-1', amount_to_be_collected: 570 })]);
});

test('existing shipment: the rest of the waybill stays as it was created', async () => {
  const turbo = new TurboService('key', 'co-1');
  const orderData = turbo.formatOrderForTurbo({ ...dbOrder, ...relations }, null, relations.orderItems);
  await turbo.createShipment({ ...orderData, verifiedTurboArea: 'فيصل' });
  const created = axios.post.mock.calls[0][1];

  await payDeposit();

  const { code, invoice_number, ...edited } = edits()[0];
  expect(edited).toEqual({ ...created, amount_to_be_collected: 570 });
});

test('manual proof (confirmOrderAfterDeposit called directly) also reaches Turbo', async () => {
  await CodDepositService.confirmOrderAfterDeposit('ord-1', 'manual_transfer');
  await flush();
  expect(edits()).toEqual([expect.objectContaining({ code: 'T-1', amount_to_be_collected: 570 })]);
  expect(mockPrisma.activityLog.create).not.toHaveBeenCalled();
});

test('an area edited after the waybill was created is not overwritten by the old one', async () => {
  seed({ city: 'الهرم' });
  await payDeposit();
  expect(edits()[0].area).toBe('الهرم');
});

test('no shipment yet: Turbo is not called and nothing is reported', async () => {
  seed({ turboShipmentId: null, turboTrackingNumber: null, turboShipmentStatus: null });
  await payDeposit();
  expect(axios.post).not.toHaveBeenCalled();
  expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
  expect(mockPrisma.activityLog.create).not.toHaveBeenCalled();
});

test('already processed webhook does not edit the shipment again', async () => {
  seed({ codDepositPaid: true });
  await payDeposit();
  expect(axios.post).not.toHaveBeenCalled();
});

describe('Turbo was not updated', () => {
  const expectConfirmedAndReported = (reason) => {
    expect(stored).toMatchObject({ codDepositPaid: true, paymentStatus: 'PARTIALLY_PAID' });
    expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
      'ord-1', 'co-1', 'CONFIRMED', expect.any(String), 'SYSTEM_COD_DEPOSIT', 'COD Deposit System', null, false, expect.any(Object),
    );
    expect(mockPrisma.activityLog.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.activityLog.create.mock.calls[0][0].data).toMatchObject({
      companyId: 'co-1',
      targetType: 'order',
      targetId: 'ord-1',
      isSuccess: false,
      description: expect.stringContaining(reason),
    });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('[COD-DEPOSIT] Turbo amount not updated for order ORD-1'));
  };

  test('Turbo rejects the edit', async () => {
    axios.post.mockResolvedValue({ data: { success: 0, error_msg: 'لا يمكن تعديل الشحنة' } });
    await expect(payDeposit()).resolves.toMatchObject({ success: true });
    expect(edits()).toHaveLength(1);
    expectConfirmedAndReported('لا يمكن تعديل الشحنة');
  });

  test('Turbo is disabled for the company', async () => {
    mockPrisma.order.update.mockImplementation(async ({ data }) => {
      stored = { ...stored, ...data };
      return { ...stored, ...relations, company: { id: 'co-1', turboApiKey: null, turboEnabled: false } };
    });
    await payDeposit();
    expect(axios.post).not.toHaveBeenCalled();
    expectConfirmedAndReported('تربو غير مفعّل');
  });

  test.each(['delivered', 'remitted', 'returned_to_company', 'cancelled', 'archived'])('closed shipment (%s) is left alone', async (status) => {
    seed({ turboShipmentStatus: status });
    await payDeposit();
    expect(axios.post).not.toHaveBeenCalled();
    expectConfirmedAndReported(status);
  });

  test('a Turbo call that never answers does not hold up the confirmation', async () => {
    axios.post.mockReturnValue(new Promise(() => {}));
    await expect(CodDepositService.handleDepositWebhook({ sessionId: 'sess-1', status: 'SUCCESS' })).resolves.toMatchObject({ success: true });
    expect(orderService.updateOrderStatus).toHaveBeenCalledTimes(1);
  });
});

test.each(['processing', 'out_for_delivery', 'delayed'])('shipment on its way (%s) is still updated', async (status) => {
  seed({ turboShipmentStatus: status });
  await payDeposit();
  expect(edits()).toEqual([expect.objectContaining({ amount_to_be_collected: 570 })]);
});
