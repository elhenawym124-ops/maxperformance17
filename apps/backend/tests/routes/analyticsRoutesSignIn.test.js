jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => ({}) }));
jest.mock('../../utils/verifyToken', () => {
  const authenticateToken = jest.fn();
  return Object.assign(authenticateToken, { authenticateToken, requireSuperAdmin: jest.fn() });
});
const mockHandlers = () => new Proxy({}, { get: (_, name) => (name === '__esModule' ? undefined : function handler() {}) });
jest.mock('../../controller/analyticsController', () => mockHandlers());
jest.mock('../../controller/retentionAnalyticsController', () => mockHandlers());
jest.mock('../../controller/fulfillmentVelocityController', () => mockHandlers());
jest.mock('../../controller/productDeliveryReturnsController', () => mockHandlers());

const { authenticateToken } = require('../../utils/verifyToken');
const router = require('../../routes/analyticsRoutes');

const reports = router.stack.filter((layer) => layer.route?.methods.get).map((layer) => layer.route);

it('has reports to check', () => expect(reports.length).toBeGreaterThan(30));

it.each(reports.map((route) => [route.path, route]))('%s needs a signed-in user', (path, route) => {
  expect(route.stack[0].handle).toBe(authenticateToken);
});
