const express = require('express');
const request = require('supertest');

let mockUser;
const mockSeen = {};
const mockAnswer = (data) => (req, res) => { mockSeen.body = req.body; res.json({ success: true, data }); };
const mockTeam = {
  users: [
    { id: 'u1', firstName: 'أنا', employee: { id: 'e1', employeeNumber: '1', hireDate: new Date('2026-01-01T00:00:00Z'), baseSalary: 4000 } },
    { id: 'u2', firstName: 'زميل', employee: { id: 'e2', employeeNumber: '2', baseSalary: 9000 } },
  ],
};
const mockHr = {
  getDepartmentStats: { departments: [{ id: 'd1', name: 'المبيعات', employeeCount: 1, totalSalary: 9000 }] },
  getPromotions: [{ id: 'p1', userId: 'u2', reason: 'أداء', fromSalary: 8000, toSalary: 9000 }, { id: 'p2', userId: 'u1', fromSalary: 3000, toSalary: 4000 }],
  getPositions: [{ id: 'j1', title: 'بائع', minSalary: 3000, maxSalary: 9000 }],
  getMyPayrollProjection: { projection: { baseSalary: 4000 } },
};
const mockAnswers = (answers, other) => new Proxy({}, { get: (_, name) => (name === '__esModule' ? undefined : mockAnswer(answers[name] ?? other)) });
const mockPass = (req, res, next) => next();

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}) }));
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => { req.user = mockUser; next(); },
  requireCompanyAccess: mockPass,
  requireSuperAdmin: mockPass,
  requireRole: () => mockPass,
}));
jest.mock('../../middleware/checkAppAccess', () => Object.assign(() => mockPass, { checkAppAccess: () => mockPass }));
jest.mock('../../middleware/hrPermissionGate', () => mockPass);
jest.mock('../../controller/companiesController', () => mockAnswers({}, mockTeam));
jest.mock('../../controller/hrController', () => mockAnswers(mockHr, {}));
jest.mock('../../controller/hr/hrExternalController', () => mockAnswers({}, { rawKey: 'k' }));
jest.mock('../../controller/workReportController', () => mockAnswers({}, {}));
jest.mock('../../controller/hr/hrReportsController', () => mockAnswers({}, {}));

const { canViewSalaries } = require('../../middleware/salaryAccess');

const app = express();
app.use(express.json());
app.use('/companies', require('../../routes/companyRoutes'));
app.use('/hr', require('../../routes/hrRoutes'));

const as = (role, ...userPermissions) => { mockUser = { id: 'u1', companyId: 'c1', role, userPermissions }; };

it('is for the owner, the admins and roles granted staff or payroll', () => {
  for (const role of ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN']) expect(canViewSalaries({ role })).toBe(true);
  for (const permission of ['hr.employees', 'hr.payroll']) expect(canViewSalaries({ role: 'MANAGER', userPermissions: [permission] })).toBe(true);
  for (const role of ['MANAGER', 'AGENT', 'AI_BRIDGE', 'AI_SERVICE', 'custom']) {
    expect(canViewSalaries({ role, service: true, userPermissions: ['users.view', 'orders.assign', 'customers.edit', 'users.manage', 'hr.attendance'] })).toBe(false);
  }
  expect(canViewSalaries(undefined)).toBe(false);
});

it.each(['/companies/c1/users', '/companies/c1/users/u2'])('GET %s: other staff get the team without salaries, and their own', async (path) => {
  as('AGENT', 'users.view');
  const { users } = (await request(app).get(path)).body.data;
  expect(users[1]).toEqual({ id: 'u2', firstName: 'زميل', employee: { id: 'e2', employeeNumber: '2' } });
  expect(users[0].employee).toEqual({ id: 'e1', employeeNumber: '1', hireDate: '2026-01-01T00:00:00.000Z', baseSalary: 4000 });
  as('OWNER');
  expect((await request(app).get(path)).body.data.users[1].employee.baseSalary).toBe(9000);
  as('MANAGER', 'hr.employees');
  expect((await request(app).get(path)).body.data.users[1].employee.baseSalary).toBe(9000);
});

it('a salary sent by someone who cannot see it changes nothing', async () => {
  as('custom', 'users.manage');
  await request(app).put('/companies/c1/users/u2').send({ firstName: 'x', baseSalary: null });
  expect(mockSeen.body).toEqual({ firstName: 'x' });
  as('OWNER');
  await request(app).put('/companies/c1/users/u2').send({ firstName: 'x', baseSalary: 9500 });
  expect(mockSeen.body).toEqual({ firstName: 'x', baseSalary: 9500 });
});

it('department totals, positions and the promotions of others come without the money', async () => {
  as('AGENT');
  expect((await request(app).get('/hr/departments/stats')).body.data.departments).toEqual([{ id: 'd1', name: 'المبيعات', employeeCount: 1 }]);
  expect((await request(app).get('/hr/positions')).body.data).toEqual([{ id: 'j1', title: 'بائع' }]);
  expect((await request(app).get('/hr/promotions')).body.data).toEqual([{ id: 'p1', userId: 'u2', reason: 'أداء' }, mockHr.getPromotions[1]]);
  as('OWNER');
  expect((await request(app).get('/hr/departments/stats')).body.data).toEqual(mockHr.getDepartmentStats);
});

it('their own payroll pages are untouched', async () => {
  as('AGENT');
  expect((await request(app).get('/hr/payroll/my-projection')).body.data.projection.baseSalary).toBe(4000);
});

it.each([['get', 'keys'], ['post', 'keys'], ['delete', 'keys/1'], ['get', 'webhooks'], ['post', 'webhooks']])('%s external-api/%s follows the same rule', async (method, path) => {
  as('AGENT');
  expect((await request(app)[method](`/hr/external-api/${path}`)).status).toBe(403);
  as('MANAGER', 'hr.employees');
  expect((await request(app)[method](`/hr/external-api/${path}`)).status).toBe(200);
});
