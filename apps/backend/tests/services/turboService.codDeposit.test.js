// A paid COD deposit must come off what Turbo collects, both when the shipment is created and when it is edited.
jest.mock('axios', () => ({ post: jest.fn(), get: jest.fn() }));

const axios = require('axios');
const { formatOrderForTurbo } = require('../../utils/turbo/orderFormatter');
const ShipmentService = require('../../services/turbo/shipmentService');

const service = new ShipmentService({
  getApiKey: async () => 'key',
  getHeaders: async () => ({}),
  getMainClientCode: async () => '1',
  getSenderNumber: async () => '01000000000',
  baseUrl: 'https://turbo.test',
  timeout: 1000,
});
service._fetchGovernments = async () => [];
service._fetchAreas = async () => [];

const order = (overrides) => ({
  id: 'ord-1',
  orderNumber: 'ORD-1',
  customerName: 'عميل تجربة',
  customerPhone: '01012345678',
  shippingAddress: 'شارع التحرير الدقي',
  governorate: 'الجيزة',
  city: 'الدقي',
  total: 770,
  shipping: 70,
  paymentMethod: 'CASH',
  paymentStatus: 'PENDING',
  orderItems: [],
  ...overrides,
});

const send = {
  'add-order': (data) => service.createShipment(data),
  'edit-order': (data) => service.updateShipment('T-1', data),
};

beforeEach(() => {
  axios.post.mockReset();
  axios.post.mockResolvedValue({ data: { success: 1, result: { code: 'T-1', bar_code: 'B-1' } } });
});

describe.each(Object.keys(send))('%s amount_to_be_collected', (endpoint) => {
  test.each([
    ['deposit paid', { codDepositPaid: true, codDepositAmount: 200, paymentStatus: 'PARTIALLY_PAID' }, 570],
    ['deposit paid, Decimal strings', { total: '100.10', codDepositPaid: true, codDepositAmount: '33.37' }, 66.73],
    ['deposit covers the total', { codDepositPaid: true, codDepositAmount: 800 }, 0],
    ['deposit requested but unpaid', { codDepositPaid: false, codDepositAmount: 200 }, 770],
    ['prepaid', { paymentStatus: 'COMPLETED', codDepositPaid: true, codDepositAmount: 200 }, 0],
    ['return', { orderType: 'RETURN', codDepositPaid: true, codDepositAmount: 200 }, 0],
    ['plain COD', {}, 770],
  ])('%s', async (_label, overrides, expected) => {
    await send[endpoint](formatOrderForTurbo(order(overrides), null, []));

    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, payload] = axios.post.mock.calls[0];
    expect(url).toBe(`https://turbo.test/${endpoint}`);
    expect(payload.amount_to_be_collected).toBe(expected);
  });
});

test('an unformatted order edited without a governorate still loses its deposit', async () => {
  await service.updateShipment('T-1', order({ governorate: null, city: 'الجيزة', codDepositPaid: true, codDepositAmount: 200 }));
  expect(axios.post.mock.calls[0][1].amount_to_be_collected).toBe(570);
});
