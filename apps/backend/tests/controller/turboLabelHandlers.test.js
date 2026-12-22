jest.mock('axios');
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  safeQuery: jest.fn((callback) => callback()),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { printWaybill } = require('../../controller/turbo/labelHandlers');

const company = { id: 'company-1', turboApiKey: 'test-key', turboEnabled: true };
const baseOrder = {
  id: 'order-1', orderNumber: 'ORD-1', companyId: 'company-1', company, customer: null,
  customerName: 'أحمد علي', customerPhone: '01012345678',
  shippingAddress: 'شارع التحرير', city: 'الجيزة', governorate: 'الجيزة',
  subtotal: '700', shipping: '70', total: '770',
  paymentMethod: 'CASH', paymentStatus: 'PENDING', codDepositPaid: false, codDepositAmount: null,
  turboShipmentId: 'TB-1',
  orderItems: [{ productName: 'حذاء', quantity: 1, price: '700', total: '700' }],
};

// Turbo has no waybill PDF, so the page is built from the local template.
async function printLocal({ order = null, guestOrder = null }) {
  getSharedPrismaClient.mockReturnValue({
    order: { findFirst: jest.fn().mockResolvedValue(order) },
    guestOrder: { findFirst: jest.fn().mockResolvedValue(guestOrder) },
    company: { findUnique: jest.fn().mockResolvedValue(company) },
  });
  const res = { setHeader: jest.fn(), send: jest.fn(), json: jest.fn(), status: jest.fn().mockReturnThis() };
  await printWaybill({ params: { orderId: 'ORD-1' }, user: { companyId: 'company-1' }, query: { format: 'html' }, headers: {} }, res);

  const html = res.send.mock.calls[0][0];
  const amount = (label) => Number(html.match(new RegExp(`${label}:</span><span>([\\d.]+)`))[1]);
  return { products: amount('قيمة المنتجات'), shipping: amount('تكلفة الشحن'), due: amount('المبلغ المستحق') };
}

describe('Turbo printWaybill - local template amounts', () => {
  beforeEach(() => {
    const notFound = Object.assign(new Error('not found'), { response: { status: 404 } });
    axios.post.mockRejectedValue(notFound);
    axios.get.mockRejectedValue(notFound);
  });

  test('COD order counts shipping once', async () => {
    expect(await printLocal({ order: baseOrder })).toEqual({ products: 700, shipping: 70, due: 770 });
  });

  test('prepaid order has nothing due', async () => {
    const order = { ...baseOrder, paymentStatus: 'COMPLETED' };
    expect(await printLocal({ order })).toEqual({ products: 700, shipping: 70, due: 0 });
  });

  test('return order has nothing due', async () => {
    const order = { ...baseOrder, orderType: 'RETURN' };
    expect((await printLocal({ order })).due).toBe(0);
  });

  test('paid COD deposit is subtracted, an unpaid one is not', async () => {
    const order = { ...baseOrder, codDepositAmount: '200' };
    expect((await printLocal({ order: { ...order, codDepositPaid: true } })).due).toBe(570);
    expect((await printLocal({ order })).due).toBe(770);
  });

  test('guest order uses finalTotal, shippingCost and its payment method', async () => {
    const guestOrder = {
      id: 'guest-1', orderNumber: 'ORD-1', companyId: 'company-1', guestName: 'أحمد علي', guestPhone: '01012345678',
      shippingAddress: JSON.stringify({ address: 'شارع التحرير', city: 'الجيزة', governorate: 'الجيزة' }),
      items: JSON.stringify([{ name: 'حذاء', quantity: 1, price: 700, total: 700 }]),
      total: '700', shippingCost: '70', finalTotal: '770', paymentMethod: 'CASH',
    };
    expect(await printLocal({ guestOrder })).toEqual({ products: 700, shipping: 70, due: 770 });
    expect((await printLocal({ guestOrder: { ...guestOrder, paymentMethod: 'PREPAID' } })).due).toBe(0);
  });
});
