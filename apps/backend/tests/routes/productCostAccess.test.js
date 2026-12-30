const express = require('express');
const request = require('supertest');

let mockUser;
const mockSeen = {};
const mockProduct = {
  id: 'p1', name: 'A', sku: 'S', price: 100, cost: 60, createdAt: new Date('2026-12-01T00:00:00Z'),
  productVariants: [{ id: 'v1', price: 100, cost: 61, metadata: { cost: 5 } }],
};
const mockAnswer = (data) => (req, res) => { mockSeen.body = req.body; res.json({ success: true, data }); };
const mockAnswers = (data) => new Proxy({}, { get: (_, name) => (name === '__esModule' ? undefined : mockAnswer(data)) });
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}) }));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => { req.user = mockUser; next(); },
  requireCompanyAccess: (req, res, next) => next(),
}));
jest.mock('../../middleware/checkAppAccess', () => ({ checkAppAccess: () => (req, res, next) => next() }));
jest.mock('../../middleware/rbacMiddleware', () => ({ requireDbPermission: () => (req, res, next) => next() }));
jest.mock('../../controller/productController', () => mockAnswers(mockProduct));
jest.mock('../../controller/volumeDiscountController', () => mockAnswers({}));
jest.mock('../../controller/productPresentationController', () => mockAnswers({}));
jest.mock('../../controller/productConversionController', () => mockAnswers({}));
jest.mock('../../controller/inventoryController', () => mockAnswers([{ id: 'i1', quantity: 4, cost: 60, products: mockProduct }]));
jest.mock('../../controller/inventoryAiController', () => mockAnswers({}));

const { canViewProductCost, hideCostOfProducts } = require('../../middleware/productCostAccess');

const app = express();
app.use(express.json());
app.use('/products', require('../../routes/productRoutes'));
app.use('/inventory', require('../../routes/inventoryRoutes'));
app.patch('/order', (req, res, next) => { req.user = mockUser; next(); }, hideCostOfProducts, mockAnswer({
  id: 'o1', shipments: [{ id: 's1', trackingNumber: 'T', cost: 45 }], orderItems: [{ price: 100, product: mockProduct }],
}));

const as = (role, ...userPermissions) => { mockUser = { id: 'u1', companyId: 'c1', role, userPermissions }; };

it('shows the cost to management and to roles granted cost, purchases or stock', () => {
  for (const role of ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'SUPER_ADMIN', 'AI_SERVICE', 'MERCHANT']) expect(canViewProductCost({ role })).toBe(true);
  for (const permission of ['products.cost.view', 'procurement.view', 'inventory.manage']) {
    expect(canViewProductCost({ role: 'custom', userPermissions: [permission] })).toBe(true);
  }
  for (const role of ['AGENT', 'AFFILIATE', 'custom']) {
    expect(canViewProductCost({ role, userPermissions: ['products.view', 'products.edit', 'inventory.view'] })).toBe(false);
  }
  expect(canViewProductCost(undefined)).toBe(false);
});

it.each(['/products', '/products/p1', '/products/p1/variants', '/products/p1/history', '/products/trash/all', '/inventory', '/inventory/product/p1'])(
  'GET %s leaves the cost out for other staff and keeps the rest', async (path) => {
    as('AGENT', 'products.view');
    const text = (await request(app).get(path)).text;
    expect(text).not.toMatch(/cost/);
    expect(text).toMatch(/"price":100/);
    expect(text).toMatch(/2026-12-01T00:00:00.000Z/);
    as('OWNER');
    expect((await request(app).get(path)).text).toMatch(/"cost":60/);
  });

it('ignores a cost sent by someone who cannot see it, instead of wiping the real one', async () => {
  as('editor', 'products.view', 'products.edit');
  const body = { name: 'B', cost: null, price: 5, productVariants: [{ id: 'v1', cost: null }] };
  await request(app).patch('/products/p1').send(body);
  expect(mockSeen.body).toEqual({ name: 'B', price: 5, productVariants: [{ id: 'v1' }] });
  await request(app).put('/products/p1/variants/v1').send({ cost: null, price: 5 });
  expect(mockSeen.body).toEqual({ price: 5 });
  as('MANAGER');
  await request(app).patch('/products/p1').send(body);
  expect(mockSeen.body).toEqual(body);
});

it('keeps the shipping cost of an order', async () => {
  as('AGENT', 'orders.view');
  const { data } = (await request(app).patch('/order').send({})).body;
  expect(data.shipments[0].cost).toBe(45);
  expect(data.orderItems[0].product.cost).toBeUndefined();
  expect(data.orderItems[0].product.productVariants[0].cost).toBeUndefined();
});
