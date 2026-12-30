// The shared client refuses the array form of $transaction, after its statements have already run.
const mockRun = [];
const mockTx = { $executeRawUnsafe: jest.fn(async (sql) => { mockRun.push(sql.trim().split(' ')[0]); }) };
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
    $transaction: async (work) => {
      if (Array.isArray(work)) throw new Error('array-form $transaction is not supported');
      return work(mockTx);
    },
  }),
}));

const { replaceMailbox } = require('../../services/agentConnectionsService');

it('replaces the mailbox in one transaction and hides the token in its answer', async () => {
  const saved = await replaceMailbox('c1', { label: 'Gmail', config: { user: 'shop@example.com', refreshTokenEncrypted: 'enc:v1:x' }, createdBy: 'u1' });
  expect(mockRun).toEqual(['DELETE', 'INSERT']);
  expect(saved).toMatchObject({ companyId: 'c1', provider: 'email_smtp', config: { user: 'shop@example.com' } });
  expect(JSON.stringify(saved)).not.toContain('enc:v1:x');
});
