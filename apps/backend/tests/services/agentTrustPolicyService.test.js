/** An automatic approval must never go past the ceiling or context boundaries the owner set. */
let mockPolicies;
let mockUsage = { cnt: 0, total_amount: 0 };

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $executeRawUnsafe: async () => 1,
    $queryRawUnsafe: async (sql) => (sql.includes('COUNT(*)') ? [mockUsage] : mockPolicies),
  }),
}));

const {
  evaluatePolicy,
  createPolicy,
  getToolPolicyProfile,
  FULL_PERMISSIONS_TOOL,
} = require('../../services/agentTrustPolicyService');

beforeEach(() => {
  mockUsage = { cnt: 0, total_amount: 0 };
});

const allowed = async (tool, args, maxValue = 1500, extra = {}, evalOpts = {}) => {
  mockPolicies = [{ id: 'p1', tool, maxValue, dailyLimit: 20, enabled: true, ...extra }];
  return (await evaluatePolicy('c1', { tool, args, ...evalOpts })).allowed;
};

test.each([
  ['order_refund', { amount: 1000 }],
  ['returns_request_review', { refund_amount: 1500 }],
  ['ads_manage', { new_daily_budget: 900, current_daily_budget: 5000 }],
  ['ads_bulk', { budget_updates: [{ id: '1', daily_budget: 100 }, { id: '2', daily_budget: 200 }] }],
  ['report_platform_request', { title: 'مشكلة ربط', summary: 'تفاصيل' }],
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
  ['agency_client_update', { base_retainer: 20000 }],
])('leaves %s above the ceiling to a person', async (tool, args) => {
  expect(await allowed(tool, args)).toBe(false);
});

test('cancels an order unattended only when a known member of staff asked', async () => {
  const ask = (evalOpts) => allowed('order_cancel', { order_number: '9000', reason: 'x' }, null, {}, evalOpts);
  expect(await ask({ actorRole: 'OWNER', channelType: 'owner_studio' })).toBe(true);
  expect(await ask({ channelType: 'customer' })).toBe(false);
  expect(await ask({ actorRole: 'OWNER', channelType: 'customer' })).toBe(false);
  expect(await ask({ channelType: 'owner_studio' })).toBe(false);
  expect(await ask({})).toBe(false); // /internal/notify names nobody
});

test('leaves a refund that names no amount to a person: it is the whole order', async () => {
  expect(await allowed('order_refund', { order_number: '100', reason: 'x' })).toBe(false);
  expect(await allowed('order_refund', { order_number: '100', amount: null })).toBe(false);
});

test('closes the 100% <= 1500 EGP confusion by separating percentage and monetary caps', async () => {
  // Monetary ceiling (1500 EGP) must NOT approve a 100% or 50% discount when maxPercent is absent.
  expect(await allowed('discount_create', { discount_percent: 100 }, 1500)).toBe(false);
  expect(await allowed('discount_create', { discount_percent: 50 }, 1500)).toBe(false);

  // Explicit maxPercent governs percentage discounts independently from maxValue (EGP).
  expect(await allowed('discount_create', { discount_percent: 20 }, 1500, { maxPercent: 25 })).toBe(true);
  expect(await allowed('discount_create', { discount_percent: 30 }, 1500, { maxPercent: 25 })).toBe(false);
  expect(await allowed('discount_create', { discount_value: 1000 }, 1500, { maxPercent: 25 })).toBe(true);
  expect(await allowed('discount_create', { discount_value: 2000 }, 1500, { maxPercent: 25 })).toBe(false);
});

test('checks price percent deviation on product_update_price when maxPercent is configured', async () => {
  // Dropping a 5000 EGP item to 10 EGP is a 99.8% drop — blocked even though 10 <= 1500.
  expect(await allowed('product_update_price', { old_price: 5000, new_price: 10 }, null, { maxPercent: 20 })).toBe(false);
  // 10% reduction is within 20%.
  expect(await allowed('product_update_price', { old_price: 1000, new_price: 900 }, null, { maxPercent: 20 })).toBe(true);
  // Missing baseline price fails closed when governed by maxPercent.
  expect(await allowed('product_update_price', { new_price: 100 }, null, { maxPercent: 20 })).toBe(false);
});

test('enforces cumulative daily spend cap (dailyAmountLimit) to block split transactions', async () => {
  mockUsage = { cnt: 3, total_amount: 4500 };
  expect(await allowed('order_refund', { amount: 1000 }, 1500, { dailyAmountLimit: 5000 })).toBe(false);
  expect(await allowed('order_refund', { amount: 500 }, 1500, { dailyAmountLimit: 5000 })).toBe(true);
});

test('wildcard full-permissions policy (*) supports operational vs unrestricted modes with strict role/channel guards', async () => {
  // Operational full permissions (allowAllTools: false): approves normal/agency tools, keeps critical tools gated.
  mockPolicies = [{ id: 'pol_full', tool: FULL_PERMISSIONS_TOOL, maxValue: null, dailyLimit: null, allowAllTools: false, enabled: true }];
  expect((await evaluatePolicy('c1', { tool: 'report_platform_request', args: { title: 'x' }, actorRole: 'OWNER', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(true);
  expect((await evaluatePolicy('c1', { tool: 'agency_client_update', args: { base_retainer: 20000 }, actorRole: 'OWNER', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(true);
  expect((await evaluatePolicy('c1', { tool: 'email_send', args: { to: 'a@b.com' }, actorRole: 'OWNER', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(false);

  // Unrestricted full permissions (allowAllTools: true): approves even critical tools for owner in studio.
  mockPolicies = [{ id: 'pol_all', tool: FULL_PERMISSIONS_TOOL, maxValue: null, dailyLimit: null, allowAllTools: true, enabled: true }];
  expect((await evaluatePolicy('c1', { tool: 'email_send', args: { to: 'a@b.com' }, actorRole: 'OWNER', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(true);
  expect((await evaluatePolicy('c1', { tool: 'update_agent_instructions', args: { target: 'SOUL' }, actorRole: 'COMPANY_ADMIN', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(true);

  // Privilege escalation & customer channel safety floor: ALWAYS blocked.
  expect((await evaluatePolicy('c1', { tool: 'report_platform_request', args: {}, actorRole: 'EMPLOYEE', channelType: 'owner_studio', allowFullAccessOverride: true })).allowed).toBe(false);
  expect((await evaluatePolicy('c1', { tool: 'email_send', args: {}, actorRole: 'OWNER', channelType: 'customer', allowFullAccessOverride: true })).allowed).toBe(false);
  expect((await evaluatePolicy('c1', { tool: 'order_refund', args: { amount: 50 }, actorRole: 'OWNER', channelType: 'customer', allowFullAccessOverride: true })).allowed).toBe(false);
});

test('createPolicy strips monetary ceiling on count_only tools and supports unlimited wildcard full permissions', async () => {
  expect(getToolPolicyProfile('report_platform_request').kind).toBe('count_only');
  const nonFinancial = await createPolicy('c1', { tool: 'report_platform_request', maxValue: 5000, dailyLimit: 10 });
  expect(nonFinancial.maxValue).toBeNull();
  expect(nonFinancial.dailyLimit).toBe(10);

  const full = await createPolicy('c1', { tool: '*', agentId: 'ag-1', allowAllTools: true });
  expect(full.tool).toBe('*');
  expect(full.allowAllTools).toBe(true);
  expect(full.dailyLimit).toBeNull();
});

test('enforces allowedDomains (fail-closed) and expiresInMinutes for desktop_browser_act policies', async () => {
  const pol = await createPolicy('c1', {
    tool: 'desktop_browser_act',
    agentId: 'ag-1',
    allowedDomains: ['https://maxp.online/auth/login', '*.facebook.com'],
    expiresInMinutes: 60,
  });
  expect(pol.allowedDomains).toEqual(['maxp.online', '*.facebook.com']);
  expect(pol.expiresAt).toBeInstanceOf(Date);

  mockPolicies = [
    {
      id: 'pol_dom',
      tool: 'desktop_browser_act',
      allowedDomains: ['maxp.online', '*.facebook.com'],
      dailyLimit: 20,
      enabled: true,
    },
  ];
  expect(
    (
      await evaluatePolicy('c1', {
        tool: 'desktop_browser_act',
        args: { action: 'batch', steps: [{ action: 'type', selector: '#email', text: 'a@b.com' }] },
        currentUrl: 'https://maxp.online/auth/login',
      })
    ).allowed,
  ).toBe(true);
  expect(
    (
      await evaluatePolicy('c1', {
        tool: 'desktop_browser_act',
        args: { action: 'click', selector: 'button' },
        currentUrl: 'https://adsmanager.facebook.com/ads',
      })
    ).allowed,
  ).toBe(true);
  // Disallowed domain, missing domain (fail-closed), lookalike suffix, and sneaked open step are blocked.
  expect(
    (
      await evaluatePolicy('c1', {
        tool: 'desktop_browser_act',
        args: { action: 'click', selector: 'button' },
        currentUrl: 'https://evilmaxp.online/login',
      })
    ).allowed,
  ).toBe(false);
  expect(
    (
      await evaluatePolicy('c1', {
        tool: 'desktop_browser_act',
        args: { action: 'click', selector: 'button' },
      })
    ).allowed,
  ).toBe(false);
  expect(
    (
      await evaluatePolicy('c1', {
        tool: 'desktop_browser_act',
        args: { action: 'batch', steps: [{ action: 'open', url: 'https://evil.com' }] },
        currentUrl: 'https://maxp.online/auth/login',
      })
    ).allowed,
  ).toBe(false);
});

test('a daily money ceiling alone does not let an unknown amount through', async () => {
  expect(await allowed('order_refund', { order_number: '100' }, null, { dailyAmountLimit: 500 })).toBe(false);
  expect(await allowed('order_refund', { order_number: '100', amount: 400 }, null, { dailyAmountLimit: 500 })).toBe(true);
  expect(await allowed('facebook_ad_publish_draft', { draft_id: 'd' }, 1500)).toBe(false);
});

test('a list of budgets counts all of its entries', async () => {
  const budget_updates = Array.from({ length: 10 }, (_, i) => ({ id: String(i), daily_budget: 1000 }));
  expect(await allowed('ads_bulk', { budget_updates }, 1000)).toBe(false);
  expect(await allowed('ads_bulk', { budget_updates }, 10000)).toBe(true);
});
