/** The calling page: due callbacks, then the newest number nobody called, then families already called. */
jest.mock('../../services/educationDemoDayService', () => ({ ensureTablesExist: jest.fn() }));
jest.mock('../../services/educationDemoLeads/config', () => ({
  getDistributionConfig: jest.fn(async () => ({ sla: {}, callCycle: {} })),
}));
const { getConfirmationQueue } = require('../../services/educationDemoLeads/queue');

test('orders uncalled families newest first, after the callbacks that are due', async () => {
  const seen = [];
  await getConfirmationQueue({
    companyId: 'comp-1',
    isSupervisor: true,
    prismaClient: { $queryRawUnsafe: async (sql) => { seen.push(sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')); return []; } },
  });
  const order = seen.find((sql) => sql.includes('b."nextCallbackAt" END ASC')).split('ORDER BY').pop();
  const parts = ['b."nextCallbackAt" END ASC NULLS LAST', 'CASE WHEN b."firstContactAt" IS NULL THEN b."createdAt" END DESC NULLS LAST', 'b."createdAt" ASC'];
  const at = parts.map((part) => order.indexOf(part));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});
