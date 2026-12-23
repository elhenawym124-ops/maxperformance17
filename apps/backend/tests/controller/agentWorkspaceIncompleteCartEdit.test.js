jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn()
}));

jest.mock('../../services/orderService', () => ({
  updateGuestOrderStatus: jest.fn(),
  updateOrderStatus: jest.fn()
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const agentWorkspaceController = require('../../controller/agentWorkspaceController');

const createResponse = () => {
  const response = {
    statusCode: 200,
    payload: null,
    status: jest.fn((code) => {
      response.statusCode = code;
      return response;
    }),
    json: jest.fn((payload) => {
      response.payload = payload;
      return response;
    })
  };
  return response;
};

const buildCartPrisma = ({ updates }) => {
  const cart = {
    id: 'cart-row-1',
    cartId: 'cart_edit_abc',
    companyId: 'company-1',
    items: JSON.stringify([{ productId: 'prod-1', variantId: 'var-1', name: 'Old Item', quantity: 1, price: 100 }]),
    total: 100,
    checkoutData: JSON.stringify({
      guestName: 'Old Name',
      guestPhone: '01000000000',
      phone: '01000000000',
      governorate: 'Giza',
      city: 'Giza',
      address: 'Old Address',
      notes: 'Old note'
    })
  };

  return {
    cart,
    prisma: {
      orderAssignment: { findFirst: jest.fn().mockResolvedValue(null) },
      order: { findFirst: jest.fn().mockResolvedValue(null) },
      guestOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      guestCart: {
        findFirst: jest.fn().mockResolvedValue(cart),
        update: jest.fn(({ data }) => {
          updates.push(data);
          return Promise.resolve({ ...cart, ...data });
        })
      },
      product: { findUnique: jest.fn().mockResolvedValue({ id: 'prod-1', companyId: 'company-1' }) },
      productVariant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'var-2',
          productId: 'prod-1',
          product: { id: 'prod-1', companyId: 'company-1' }
        })
      }
    }
  };
};

describe('agentWorkspaceController incomplete cart editing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('updateOrderItems persists edited items and totals to the guest cart before conversion', async () => {
    const updates = [];
    const { prisma, cart } = buildCartPrisma({ updates });
    getSharedPrismaClient.mockReturnValue(prisma);
    const res = createResponse();

    await agentWorkspaceController.updateOrderItems({
      params: { id: cart.cartId },
      user: { id: 'user-1', role: 'AGENT', effectiveCompanyId: 'company-1' },
      body: {
        items: [
          {
            productId: 'prod-1',
            variantId: 'var-2',
            productName: 'Fixed Item',
            quantity: 2,
            price: 100,
            productColor: 'Black',
            productSize: '42'
          }
        ],
        shipping: 20,
        discount: 5,
        notes: 'fixed note'
      }
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(res.payload.data).toEqual(expect.objectContaining({
      subtotal: 200,
      shipping: 20,
      discount: 5,
      total: 215
    }));

    const update = updates[0];
    const savedItems = JSON.parse(update.items);
    expect(savedItems).toHaveLength(1);
    expect(savedItems[0]).toEqual(expect.objectContaining({
      productId: 'prod-1',
      variantId: 'var-2',
      name: 'Fixed Item',
      productName: 'Fixed Item',
      quantity: 2,
      price: 100,
      total: 200,
      productColor: 'Black',
      productSize: '42'
    }));
    const savedCheckout = JSON.parse(update.checkoutData);
    expect(savedCheckout).toEqual(expect.objectContaining({
      shippingCost: 20,
      discountAmount: 5,
      total: 215,
      notes: 'fixed note'
    }));
    expect(Number(update.total)).toBe(215);
  });

  test('updateOrderCustomer updates all checkout aliases used by the converter', async () => {
    const updates = [];
    const { prisma, cart } = buildCartPrisma({ updates });
    getSharedPrismaClient.mockReturnValue(prisma);
    const res = createResponse();

    await agentWorkspaceController.updateOrderCustomer({
      params: { id: cart.cartId },
      user: { id: 'user-1', role: 'AGENT', effectiveCompanyId: 'company-1' },
      body: {
        customerName: 'New Name',
        customerPhone: '01111111111',
        governorate: 'Cairo',
        city: 'Nasr City',
        shippingAddress: 'New Address 5',
        notes: 'updated'
      }
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    const update = updates[0];
    const savedCheckout = JSON.parse(update.checkoutData);
    expect(savedCheckout).toEqual(expect.objectContaining({
      customerName: 'New Name',
      guestName: 'New Name',
      customerPhone: '01111111111',
      guestPhone: '01111111111',
      phone: '01111111111',
      governorate: 'Cairo',
      city: 'Nasr City',
      address: 'New Address 5',
      notes: 'updated'
    }));
  });
});
