const mockPrisma = {
  customer: {
    findMany: jest.fn(),
    createManyAndReturn: jest.fn(async ({ data }) => data.map((_, i) => ({ id: `new_${i}` }))),
    updateMany: jest.fn(),
  },
  customerWallet: { createMany: jest.fn() },
  whatsAppContact: { updateMany: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: async (fn) => fn(mockPrisma),
}));

const { importCustomersFromCSV } = require('../../controller/customerController');

const run = async (customers, { role = 'OWNER', tag } = {}) => {
  const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
  await importCustomersFromCSV({ user: { companyId: 'comp_1', role }, body: { customers, tag } }, res);
  return { res, body: res.json.mock.calls[0][0] };
};
const created = () => mockPrisma.customer.createManyAndReturn.mock.calls[0][0].data;

describe('customer import', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.customer.findMany.mockResolvedValue([]);
  });

  it('lets the company owner import and still refuses an agent', async () => {
    expect((await run([{ firstName: 'أ', phone: '01012345678' }])).body.importedCount).toBe(1);
    expect((await run([{ firstName: 'أ', phone: '01012345678' }], { role: 'AGENT' })).res.status).toHaveBeenCalledWith(403);
  });

  it('counts registered, repeated and malformed numbers and saves the rest', async () => {
    mockPrisma.customer.findMany.mockResolvedValue([{ id: 'old', phone: '01112345678', phoneNormalized: '+201112345678' }]);
    const { body } = await run([
      { firstName: 'أ', phone: '01012345678' },
      { firstName: 'ب', phone: '+201012345678' },
      { firstName: 'ج', phone: '201112345678' },
      { firstName: 'د', phone: '2.01012E+11' },
      { firstName: 'بلا رقم', email: 'a@example.com' },
    ]);
    expect(body).toMatchObject({ importedCount: 2, skippedDuplicates: 2, invalidPhones: 1 });
    expect(created().map((c) => c.firstName)).toEqual(['أ', 'بلا رقم']);
  });

  it('does not reject the sheet for an unknown status', async () => {
    await run([{ firstName: 'أ', phone: '01012345678', status: 'عميل جديد' }, { firstName: 'ب', phone: '01112345678', status: 'active' }]);
    expect(created().map((c) => c.status)).toEqual(['LEAD', 'ACTIVE']);
  });

  it('opens wallets for the new customers only', async () => {
    await run([{ firstName: 'أ', phone: '01012345678' }]);
    expect(mockPrisma.customerWallet.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.customerWallet.createMany.mock.calls[0][0].data).toEqual([{ customerId: 'new_0', companyId: 'comp_1' }]);
  });

  it('tags the whole sheet, registered customers included, and keeps their other tags', async () => {
    mockPrisma.customer.findMany.mockResolvedValue([
      { id: 'vip', phone: '01112345678', phoneNormalized: '+201112345678', tags: '["VIP"]' },
      { id: 'has', phone: '01212345678', phoneNormalized: '+201212345678', tags: '["شيت"]' },
    ]);
    await run([{ phone: '01012345678' }, { phone: '01112345678' }, { phone: '01212345678' }], { tag: ' شيت ' });
    expect(created()[0].tags).toBe('["شيت"]');
    expect(mockPrisma.customer.updateMany.mock.calls).toEqual([
      [{ where: { id: { in: ['vip'] }, companyId: 'comp_1' }, data: { tags: '["VIP","شيت"]' } }],
    ]);
  });
});
