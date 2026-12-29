/** The owner's reports cover every owned company, so the filter of the open one must be off for them. */
const express = require('express');
const request = require('supertest');

const mockTenant = require('../../services/tenantContext');
const mockHandler = (req, res) => res.json({ filteredTo: mockTenant.getCompanyId() });
jest.mock('../../controller/ownerController', () => new Proxy({}, { get: () => mockHandler }));
jest.mock('../../middleware/performanceOptimization', () => ({ cacheMiddleware: () => (req, res, next) => next() }));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    req.user = { id: 'u1', role: 'OWNER', companyId: 'open' };
    return mockTenant.run('open', () => next());
  },
  requireCompanyAccess: (req, res, next) => next(),
}));

const app = express().use('/owner', require('../../routes/ownerRoutes'));

test.each(['/companies', '/dashboard', '/users', '/reports/sales', '/reports/attendance', '/reports/today-attendance'])(
  '%s is not answered from the open company',
  async (path) => {
    expect((await request(app).get('/owner' + path)).body).toEqual({ filteredTo: null });
  },
);

test('the orders of one company stay inside the checked company', async () => {
  expect((await request(app).get('/owner/companies/open/orders')).body).toEqual({ filteredTo: 'open' });
});
