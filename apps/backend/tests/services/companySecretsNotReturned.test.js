/** Partners and employees see which company a record belongs to, never its integration keys. */

const mockCompany = {
  id: 'comp-1',
  name: 'Store',
  isActive: true,
  turboApiKey: 'fake-turbo-key',
  bostaApiKey: 'fake-bosta-key',
  facebookUserAccessToken: 'fake-facebook-token',
};

// Returns the relation the way Prisma does: the full row for `true`, the picked columns for a select.
const mockLoad = (arg) =>
  arg === true
    ? mockCompany
    : Object.fromEntries(Object.keys(arg.select).map((key) => [key, mockCompany[key]]));

const mockPrisma = {
  platformPartner: {
    findUnique: async ({ include }) => ({
      id: 'partner-1',
      totalEarnings: 10,
      pendingEarnings: 0,
      paidEarnings: 0,
      referredCompanies: [{ company: mockLoad(include.referredCompanies.include.company) }],
    }),
  },
  partnerCommission: {
    findMany: async ({ include }) => [{ id: 'com-1', amount: 10, company: mockLoad(include.company) }],
    count: async () => 1,
    aggregate: async () => ({ _sum: { amount: 10 } }),
  },
  partnerPayout: { findMany: async () => [], count: async () => 0 },
  partnerReferredCompany: {
    findMany: async ({ include }) => [{ joinedAt: new Date(), company: mockLoad(include.company) }],
    count: async () => 1,
  },
  feedback: {
    findFirst: async ({ include }) => ({ id: 'fb-1', content: 'Thanks', company: mockLoad(include.company) }),
  },
};

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

test('partner dashboard', async () => {
  const dashboard = await require('../../services/platformPartner.service').getPartnerDashboardData('user-1');

  expect(dashboard.recentCommissions[0].company).toEqual({ id: 'comp-1', name: 'Store' });
  expect(dashboard.referredCompanies[0]).toMatchObject({ name: 'Store', status: 'ACTIVE' });
  expect(JSON.stringify(dashboard)).not.toContain('fake-');
});

test('HR feedback details', async () => {
  const feedback = await require('../../services/hr/feedbackService').getFeedbackById('comp-1', 'fb-1');

  expect(feedback).toMatchObject({ content: 'Thanks', company: { id: 'comp-1', name: 'Store' } });
  expect(JSON.stringify(feedback)).not.toContain('fake-');
});
