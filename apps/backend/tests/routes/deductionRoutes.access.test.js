/** الخصومات تتبع سياسة الرواتب: المدير يسجّل، والمالك والأدمن (أو من يملك hr.payroll) يعتمدون. */
jest.mock('../../controller/deductionController', () => new Proxy({}, { get: () => (req, res) => res.json({ success: true }) }));

const express = require('express');
const request = require('supertest');
const verifyToken = require('../../utils/verifyToken');

// المصادقة نفسها ليست موضوع الاختبار: نضع المستخدم من الهيدر ونستخدم requireRole الحقيقي.
verifyToken.authenticateToken = (req, res, next) => {
  req.user = JSON.parse(req.headers['x-test-user']);
  next();
};
const app = express().use('/d', require('../../routes/deductionRoutes'));

const call = (method, path, role, userPermissions = []) =>
  request(app)[method](path).set('x-test-user', JSON.stringify({ id: 'u1', companyId: 'c1', role, userPermissions })).then((r) => r.status);

const MANAGE = [['get', '/d'], ['get', '/d/stats'], ['get', '/d/x1'], ['post', '/d'], ['put', '/d/x1']];
const DECIDE = [['post', '/d/x1/approve'], ['post', '/d/x1/reject'], ['delete', '/d/x1']];

describe('deduction routes access', () => {
  it.each([...MANAGE, ...DECIDE])('refuses a regular employee: %s %s', async (method, path) => {
    expect(await call(method, path, 'AGENT')).toBe(403);
  });

  it('lets a manager read and record, not decide', async () => {
    for (const [method, path] of MANAGE) expect(await call(method, path, 'MANAGER')).toBe(200);
    for (const [method, path] of DECIDE) expect(await call(method, path, 'MANAGER')).toBe(403);
  });

  it.each(['OWNER', 'COMPANY_ADMIN'])('lets %s do everything', async (role) => {
    for (const [method, path] of [...MANAGE, ...DECIDE]) expect(await call(method, path, role)).toBe(200);
  });

  it('lets a custom role with hr.payroll do everything', async () => {
    for (const [method, path] of [...MANAGE, ...DECIDE]) expect(await call(method, path, 'TRIAL_HR_MANAGER', ['hr.payroll'])).toBe(200);
  });
});
