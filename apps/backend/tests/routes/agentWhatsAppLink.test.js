/** Only the owner of the open company links their phone, and always for themself. */
const express = require('express');
const request = require('supertest');

let mockUser;
const mockLink = { status: jest.fn(async () => ({ linked: false, phone: null })), start: jest.fn(async () => ({ url: 'https://wa.me/1' })), unlink: jest.fn(async () => ({ count: 1 })) };
jest.mock('../../utils/verifyToken', () => ({ authenticateToken: (req, _res, next) => { req.user = mockUser; next(); } }));
jest.mock('../../services/assistantWhatsAppLinkService', () => mockLink);
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}), executeWithRetry: (run) => run() }));
jest.mock('../../services/aiServiceAdminClient', () => ({}));
const app = express().use(express.json()).use('/agent', require('../../routes/agentControlRoutes'));
const send = (method) => request(app)[method]('/agent/whatsapp-link').send({ userId: 'victim', companyId: 'other' });

beforeEach(() => jest.clearAllMocks());

test.each(['get', 'post', 'delete'])('%s works on the signed-in owner, not on what the request names', async (method) => {
  mockUser = { id: 'boss', companyId: 'agency', role: 'OWNER' };
  expect((await send(method)).status).toBe(200);
  const used = { get: mockLink.status, post: mockLink.start, delete: mockLink.unlink }[method];
  expect(used).toHaveBeenCalledWith({ userId: 'boss', companyId: 'agency' });
});

test.each(['COMPANY_ADMIN', 'MANAGER', 'AGENT', 'AI_SERVICE'])('refuses %s', async (role) => {
  mockUser = { id: 'u', companyId: 'agency', role, userPermissions: ['ai.agents'] };
  expect((await send('post')).status).toBe(403);
  expect(mockLink.start).not.toHaveBeenCalled();
});

test('shows a reason written for the owner, and hides a technical one', async () => {
  mockUser = { id: 'boss', companyId: 'agency', role: 'OWNER' };
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockLink.start.mockRejectedValueOnce(Object.assign(new Error('محتاج رقم رسمي'), { statusCode: 409 }));
  expect((await send('post')).body.error).toBe('محتاج رقم رسمي');
  mockLink.start.mockRejectedValueOnce(new Error('relation does not exist'));
  const res = await send('post');
  expect([res.status, res.body.error]).toEqual([500, 'تعذر الربط، جرّب تاني.']);
});
