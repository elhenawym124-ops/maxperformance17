jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn()
}));

jest.mock('../../services/orderService', () => ({
  updateGuestOrderStatus: jest.fn(),
  updateOrderStatus: jest.fn()
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const agentWorkspaceController = require('../../controller/agentWorkspaceController');
const workspaceOrderPrisma = require('../helpers/workspaceOrderPrisma');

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

describe('agentWorkspaceController.updateOrderItems — variant tenant isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('ignores a variantId belonging to another company', async () => {
    const { prisma, created: createdItems } = workspaceOrderPrisma({
      products: [{ id: 'prod-local', companyId: 'company-1' }, { id: 'prod-foreign', companyId: 'company-2' }],
      variants: [{ id: 'v-local', productId: 'prod-local' }, { id: 'v-foreign', productId: 'prod-foreign' }]
    });
    getSharedPrismaClient.mockReturnValue(prisma);

    const res = createResponse();
    await agentWorkspaceController.updateOrderItems({
      params: { id: 'order-1' },
      user: { id: 'user-1', role: 'AGENT', effectiveCompanyId: 'company-1' },
      body: {
        items: [{ name: 'بند', quantity: 1, price: 10, variantId: 'v-foreign' }]
      }
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    // المتغير الأجنبي تُهمل: البند يُنشأ بلا variantId ولا productId أجنبي
    expect(createdItems).toHaveLength(1);
    expect(createdItems[0].variantId).toBeNull();
    expect(createdItems[0].productId).toBeNull();
  });

  test('accepts a variantId of the same company', async () => {
    const { prisma, created: createdItems } = workspaceOrderPrisma({
      products: [{ id: 'prod-local', companyId: 'company-1' }, { id: 'prod-foreign', companyId: 'company-2' }],
      variants: [{ id: 'v-local', productId: 'prod-local' }, { id: 'v-foreign', productId: 'prod-foreign' }]
    });
    getSharedPrismaClient.mockReturnValue(prisma);

    const res = createResponse();
    await agentWorkspaceController.updateOrderItems({
      params: { id: 'order-1' },
      user: { id: 'user-1', role: 'AGENT', effectiveCompanyId: 'company-1' },
      body: {
        items: [{ name: 'بند', quantity: 1, price: 10, variantId: 'v-local' }]
      }
    }, res);

    expect(res.statusCode).toBe(200);
    expect(createdItems[0].variantId).toBe('v-local');
    expect(createdItems[0].productId).toBe('prod-local');
  });
});
