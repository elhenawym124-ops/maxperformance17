const mockUpsert = jest.fn(async ({ create }) => create);
const mockPrisma = {
  facebookAdAccount: { findFirst: jest.fn(async () => null) },
  $transaction: (run) => run({ facebookAdAccount: { updateMany: jest.fn(), upsert: mockUpsert } }),
};
jest.mock('../../controller/facebookAds/_shared/dependencies', () => ({
  getSharedPrismaClient: () => mockPrisma,
  FacebookAdsService: class {},
}));
jest.mock('../../services/agencyVaultService', () => ({
  holdsMetaToken: jest.fn(async (_companyId, token) => token === 'vault-token'),
}));

const { upsertAdAccount } = require('../../controller/facebookAds/_shared/accountHelpers');

describe('saving an ad account reached with a vault token', () => {
  test('keeps no copy of the token on the account', async () => {
    const saved = await upsertAdAccount('c1', 'vault-token', { accountId: 'act_1', name: 'A' });
    expect(saved.accessToken).toBeNull();
    expect(JSON.stringify(mockUpsert.mock.calls)).not.toContain('vault-token');
  });

  test('still keeps the token of an ordinary login', async () => {
    const saved = await upsertAdAccount('c1', 'login-token', { accountId: 'act_2', name: 'B' });
    expect(saved.accessToken).toBe('login-token');
  });
});
