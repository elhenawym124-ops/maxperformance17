const mockUser = { id: 'u1', companyId: 'c1', role: 'EMPLOYEE', userPermissions: [] };

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => { req.user = { ...mockUser }; next(); },
  requireCompanyAccess: (_req, _res, next) => next(),
}));
jest.mock('../../middleware/checkAppAccess', () => ({
  checkAppAccess: () => (_req, _res, next) => next(),
  filterActiveCompanyAppSlugs: () => [],
}));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({}), getSharedPrismaClientAsync: async () => ({}), executeWithRetry: (run) => run(),
}));
jest.mock('../../services/pos/posSaleService', () => ({ createSale: jest.fn() }));
jest.mock('../../services/pos/posSettingsService', () => ({ updateSettings: jest.fn(async () => ({ ok: 1 })) }));
jest.mock('../../services/pos/posShiftService', () => ({}));
jest.mock('../../services/pos/posReturnService', () => ({}));
jest.mock('../../services/pos/posCatalogService', () => ({}));
jest.mock('../../services/pos/posTabService', () => ({}));
jest.mock('../../services/pos/posTabSync', () => ({}));
jest.mock('../../services/pos/posReportService', () => ({ getReport: jest.fn(async () => ({})), recentSales: jest.fn(async () => []) }));
jest.mock('../../services/wooCommerceAutoExportService', () => ({
  getWooCommerceAutoExportService: () => ({ exportOrderAsync: jest.fn() }),
}));
jest.mock('../../services/orderStatusAlertService', () => ({ alertNewOrder: jest.fn(async () => {}) }));

const express = require('express');
const request = require('supertest');
const { createSale } = require('../../services/pos/posSaleService');
const { alertNewOrder } = require('../../services/orderStatusAlertService');
const { PosError } = require('../../services/pos/posMoney');

const app = express().use(express.json()).use('/pos', require('../../routes/pos'));
const sell = () => request(app).post('/pos/orders').send({ cart: [] });

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockUser, { role: 'EMPLOYEE', userPermissions: ['orders.pos.view'] });
  createSale.mockResolvedValue({ sale: { id: 's1', order: { id: 'o1', orderNumber: 'K1-1' } }, duplicate: false });
});

test('selling needs a cashier permission', async () => {
  mockUser.userPermissions = ['orders.view'];
  expect((await sell()).status).toBe(403);
  expect(createSale).not.toHaveBeenCalled();
  // The built-in employee role.
  mockUser.userPermissions = ['orders.view', 'orders.create'];
  expect((await sell()).status).toBe(200);
  expect((await request(app).get('/pos/report')).status).toBe(403);
});

test('a company admin sells and manages, as the menu promises, whatever is stored', async () => {
  Object.assign(mockUser, { role: 'COMPANY_ADMIN', userPermissions: [] });
  expect((await sell()).status).toBe(200);
  expect(createSale.mock.calls[0][0].canManage).toBe(true);
  expect((await request(app).get('/pos/report')).status).toBe(200);
});

test('the answer keeps the shape the cashier page reads', async () => {
  const res = await sell();
  expect(res.body).toMatchObject({ success: true, data: { id: 'o1', orderNumber: 'K1-1', sale: { id: 's1' } } });
  expect(createSale.mock.calls[0][0]).toMatchObject({ companyId: 'c1', canManage: false });
});

test('a sale sent again does not alert the owner again', async () => {
  createSale.mockResolvedValue({ sale: { id: 's1', order: { id: 'o1' } }, duplicate: true });
  expect((await sell()).body.duplicate).toBe(true);
  expect(alertNewOrder).not.toHaveBeenCalled();
});

test('known errors keep their code; unexpected ones hide their text', async () => {
  createSale.mockRejectedValueOnce(new PosError(409, 'OUT_OF_STOCK', 'خلص'));
  expect((await sell())).toMatchObject({ status: 409, body: { code: 'OUT_OF_STOCK' } });
  jest.spyOn(console, 'error').mockImplementationOnce(() => {});
  createSale.mockRejectedValueOnce(new Error('relation "x" secret'));
  const res = await sell();
  expect(res.status).toBe(500);
  expect(JSON.stringify(res.body)).not.toContain('secret');
});

test('settings and reports are for managers', async () => {
  expect((await request(app).get('/pos/report')).status).toBe(403);
  expect((await request(app).get('/pos/sales/recent')).status).toBe(200);
  expect((await request(app).put('/pos/settings').send({})).status).toBe(403);
  mockUser.userPermissions = ['orders.pos.manage'];
  expect((await request(app).put('/pos/settings').send({})).status).toBe(200);
  expect((await request(app).get('/pos/report')).status).toBe(200);
});
