/** An automatic approval must never go past the ceiling the owner set. */
let mockPolicies;
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $executeRawUnsafe: async () => 1,
    $queryRawUnsafe: async (sql) => (sql.includes('COUNT(*)') ? [{ cnt: 0 }] : mockPolicies),
  }),
}));
const { evaluatePolicy } = require('../../services/agentTrustPolicyService');

const allowed = async (tool, args, maxValue = 1500) => {
  mockPolicies = [{ id: 'p1', tool, maxValue, dailyLimit: 20 }];
  return (await evaluatePolicy('c1', { tool, args })).allowed;
};

test.each([
  ['order_refund', { amount: 1000 }],
  ['returns_request_review', { refund_amount: 1500 }],
  ['ads_manage', { new_daily_budget: 900, current_daily_budget: 5000 }],
  ['ads_bulk', { budget_updates: [{ id: '1', daily_budget: 100 }, { id: '2', daily_budget: 200 }] }],
  ['order_cancel', { order_number: '9000', reason: 'x' }],
])('approves %s within the ceiling', async (tool, args) => {
  expect(await allowed(tool, args)).toBe(true);
});

test.each([
  ['order_refund', { amount: 2000 }],
  ['returns_request_review', { refund_amount: 2000 }],
  ['ads_manage', { new_daily_budget: 5000 }],
  ['ads_manage', { newDailyBudget: '5000' }],
  ['ads_bulk', { budget_updates: [{ id: '1', daily_budget: 100 }, { id: '2', daily_budget: 9000 }] }],
  ['discount_create', { discount_percent: 10, amount: 4000 }],
])('leaves %s above the ceiling to a person', async (tool, args) => {
  expect(await allowed(tool, args)).toBe(false);
});

test('leaves a refund that names no amount to a person: it is the whole order', async () => {
  expect(await allowed('order_refund', { order_number: '100', reason: 'x' })).toBe(false);
  expect(await allowed('order_refund', { order_number: '100', amount: null })).toBe(false);
});
