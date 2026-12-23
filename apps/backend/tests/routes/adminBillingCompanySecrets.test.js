/** Invoice and payment details show who is billed, never the company's integration keys. */

const mockCompany = {
  id: 'comp-1',
  name: 'Store',
  email: 'store@example.test',
  phone: '01000000000',
  currency: 'EGP',
  turboApiKey: 'fake-turbo-key',
  turboWebhookToken: 'fake-turbo-webhook',
  bostaApiKey: 'fake-bosta-key',
  bostaWebhookToken: 'fake-bosta-webhook',
  facebookUserAccessToken: 'fake-facebook-token',
};

// Returns the relation the way Prisma does: the full row for `true`, the picked columns for a select.
const mockFind = async ({ include }) => ({
  id: 'doc-1',
  invoiceItems: [],
  company: include.company === true
    ? mockCompany
    : Object.fromEntries(Object.keys(include.company.select).map((key) => [key, mockCompany[key]])),
});

jest.mock('../../services/sharedDatabase', () => {
  const prisma = { invoice: { findUnique: mockFind }, payment: { findUnique: mockFind } };
  return { getSharedPrismaClient: () => prisma, executeWithRetry: (operation) => operation() };
});

jest.mock('../../middleware/superAdminMiddleware', () => {
  const pass = (_req, _res, next) => next();
  return { authenticateToken: pass, requireSuperAdmin: pass };
});

const express = require('express');
const request = require('supertest');

const app = express();
app.use('/invoices', require('../../routes/invoiceRoutes'));
app.use('/payments', require('../../routes/paymentRoutes'));

test.each(['/invoices/doc-1', '/payments/doc-1'])('GET %s returns no company secrets', async (url) => {
  const res = await request(app).get(url);

  expect(res.status).toBe(200);
  expect(res.body.data.company).toMatchObject({ id: 'comp-1', name: 'Store', email: 'store@example.test' });
  expect(JSON.stringify(res.body)).not.toContain('fake-');
});
