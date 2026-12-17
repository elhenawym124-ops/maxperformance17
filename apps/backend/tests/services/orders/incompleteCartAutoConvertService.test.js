jest.mock('axios');
jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../../services/sharedDatabase');

const {
  isValidCustomerPhone,
  convertSingleIncompleteCart,
} = require('../../../services/orders/incompleteCartAutoConvertService');

describe('Incomplete Cart Auto Convert Service - Phone Validation Safeguards', () => {
  test('rejects empty or missing phone numbers', () => {
    expect(isValidCustomerPhone('')).toBe(false);
    expect(isValidCustomerPhone(null)).toBe(false);
    expect(isValidCustomerPhone(undefined)).toBe(false);
  });

  test('accepts valid Egyptian mobile numbers', () => {
    expect(isValidCustomerPhone('01012345678')).toBe(true);
    expect(isValidCustomerPhone('01198765432')).toBe(true);
    expect(isValidCustomerPhone('01287654321')).toBe(true);
    expect(isValidCustomerPhone('01511223344')).toBe(true);
    expect(isValidCustomerPhone('+201012345678')).toBe(true);
  });

  test('rejects dummy repeating numbers', () => {
    expect(isValidCustomerPhone('01000000000')).toBe(false);
    expect(isValidCustomerPhone('01111111111')).toBe(false);
    expect(isValidCustomerPhone('01222222222')).toBe(false);
    expect(isValidCustomerPhone('0000000000')).toBe(false);
    expect(isValidCustomerPhone('1111111111')).toBe(false);
  });

  test('rejects sequential dummy numbers and too short numbers', () => {
    expect(isValidCustomerPhone('0123456789')).toBe(false);
    expect(isValidCustomerPhone('01234567890')).toBe(false);
    expect(isValidCustomerPhone('1234567890')).toBe(false);
    expect(isValidCustomerPhone('123')).toBe(false);
  });
});

describe('convertSingleIncompleteCart permanent catalog error dismissal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each([
    'الاختيار غير موجود للمنتج: Luma',
    'يرجى اختيار المقاس أو اللون للمنتج: كرتونة حجر خفاف اسود',
  ])('records cartContactLog dismissed on 400 permanent error "%s" without prisma scope error', async (errMsg) => {
    const mockPrisma = {
      cartConversionLog: { findFirst: jest.fn(async () => null) },
      cartContactLog: { create: jest.fn(async () => ({ id: 'log-1' })) },
    };
    getSharedPrismaClient.mockReturnValue(mockPrisma);

    const err = new Error('Request failed with status code 400');
    err.response = { status: 400, data: { error: errMsg } };
    axios.post.mockRejectedValue(err);

    const result = await convertSingleIncompleteCart({
      companyId: 'comp-1',
      cartId: 'cart_test_perm',
      forceConvert: true,
      channel: 'auto-convert',
      cart: {
        cartId: 'cart_test_perm',
        total: 595,
        checkoutData: JSON.stringify({ guestName: 'Test', phone: '01111716848', address: 'Cairo' }),
        items: JSON.stringify([{ productId: 'p1', quantity: 1 }]),
      },
    });

    expect(result).toEqual(expect.objectContaining({
      success: false,
      code: 'PERMANENT_CATALOG_ERROR',
    }));
    expect(mockPrisma.cartContactLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        cartId: 'cart_test_perm',
        companyId: 'comp-1',
        method: 'dismissed',
        result: 'auto_convert_permanent_error',
      }),
    });
  });
});
