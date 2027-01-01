const mockTickets = {
  load: jest.fn(), solve: jest.fn(async () => ({ id: 't1' })), addNote: jest.fn(async () => ({ id: 't1' })),
  detail: jest.fn(), list: jest.fn(async () => ({ tickets: [] })),
};
let mockPermissions = [];
jest.mock('../../../services/orderTickets', () => mockTickets);
jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => null }));
jest.mock('../../../services/permissionService', () => ({
  getUserPermissions: async () => mockPermissions,
  hasPermission: (held, wanted) => [].concat(wanted).some((one) => held.includes(one)),
}));

const express = require('express');
const request = require('supertest');

const appFor = (user) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = user; next(); });
  app.use('/tickets', require('../../../routes/orderTicketRoutes'));
  return app;
};
const seller = { id: 'u1', firstName: 'سارة', role: 'AGENT', companyId: 'c1' };

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissions = ['orders.view'];
  mockTickets.load.mockResolvedValue({ id: 't1', assignedTo: 'u2', createdBy: 'u3' });
});

test('somebody else\'s ticket can be read and noted, not closed', async () => {
  await request(appFor(seller)).post('/tickets/t1/solve').send({}).expect(403);
  expect(mockTickets.solve).not.toHaveBeenCalled();
  await request(appFor(seller)).post('/tickets/t1/note').send({ text: 'كلمتها' }).expect(200);
  mockTickets.detail.mockResolvedValue({ ticket: { id: 't1', assignedTo: 'u2', createdBy: 'u3' }, events: [], links: [] });
  const res = await request(appFor(seller)).get('/tickets/t1').expect(200);
  expect(res.body.data.canWork).toBe(false);
});

test('whoever holds it, opened it or may change orders closes it', async () => {
  mockTickets.load.mockResolvedValue({ id: 't1', assignedTo: 'u1', createdBy: 'u3' });
  await request(appFor(seller)).post('/tickets/t1/solve').send({ resolution: 'تم' }).expect(200);
  mockTickets.load.mockResolvedValue({ id: 't1', assignedTo: 'u2', createdBy: 'u1' });
  await request(appFor(seller)).post('/tickets/t1/solve').send({}).expect(200);
  mockTickets.load.mockResolvedValue({ id: 't1', assignedTo: 'u2', createdBy: 'u3' });
  mockPermissions = ['orders.view', 'orders.status.change'];
  await request(appFor(seller)).post('/tickets/t1/solve').send({}).expect(200);
  expect(mockTickets.solve).toHaveBeenCalledTimes(3);
});

test('merchants and affiliates are refused, and the open company decides', async () => {
  await request(appFor({ ...seller, role: 'MERCHANT' })).get('/tickets').expect(403);
  await request(appFor({ ...seller, role: 'AFFILIATE' })).get('/tickets').expect(403);
  await request(appFor({ ...seller, effectiveCompanyId: 'c9' })).get('/tickets?view=late').expect(200);
  expect(mockTickets.list).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c9', userId: 'u1', view: 'late' }));
});

test('an unexpected fault hides its text', async () => {
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockTickets.list.mockRejectedValueOnce(new Error('relation "x" does not exist'));
  const res = await request(appFor(seller)).get('/tickets').expect(500);
  expect(JSON.stringify(res.body)).not.toContain('relation');
  quiet.mockRestore();
});
