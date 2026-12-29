/** Every company is judged by the role held there, and read outside the open company's filter. */
const mockTenant = require('../../services/tenantContext');

const mockMembers = [
  { companyId: 'owned', role: 'OWNER', permissions: [] },
  { companyId: 'mod', role: 'AGENT', permissions: ['inbox.view', 'orders.view'] },
  { companyId: 'packer', role: 'AGENT', permissions: ['orders.view'] },
  { companyId: 'seller', role: 'AFFILIATE', permissions: ['inbox.view'] },
];
const withRole = (m) => m && {
  ...m,
  company: { name: `شركة ${m.companyId}` },
  roleRef: { key: m.role, permissions: m.permissions.map((key) => ({ permission: { key } })) },
};
const mockSeen = [];
const mockNote = (model, where) => mockSeen.push({ model, company: where.companyId, open: mockTenant.getCompanyId() });
const mockLate = new Date(Date.now() - 3 * 86400000);
const mockPrisma = {
  user: { findUnique: jest.fn(async () => ({ role: 'AGENT', companyId: 'mod' })) },
  userCompany: {
    findMany: jest.fn(async () => mockMembers.map(withRole)),
    findUnique: jest.fn(async ({ where }) => withRole(mockMembers.find((m) => m.companyId === where.userId_companyId.companyId))),
  },
  whatsAppSession: { findMany: jest.fn(async ({ where }) => [{ id: `s-${where.companyId}` }]) },
  conversation: {
    count: jest.fn(async ({ where }) => { mockNote('chat', where); return 2; }),
    findMany: jest.fn(async ({ where }) => [{
      id: `c-${where.companyId}`, channel: 'FACEBOOK', lastMessageAt: mockLate, lastMessagePreview: 'السعر كام؟', customer: { firstName: 'منى', lastName: null },
    }]),
  },
  whatsAppContact: {
    count: jest.fn(async () => 1),
    findMany: jest.fn(async ({ where }) => [{
      id: `w-${where.sessionId.in[0]}`, name: null, pushName: 'سارة', phoneNumber: '20100', lastMessageAt: new Date(), lastMessagePreview: 'فين الأوردر',
    }]),
  },
  task: {
    count: jest.fn(async () => 1),
    findMany: jest.fn(async ({ where }) => { mockNote('task', where); return [{ id: `t-${where.companyId}`, title: 'مهمة', dueDate: mockLate }]; }),
  },
};
const mockApprovals = jest.fn(async () => [
  { draft_id: 'd1', action_type: 'order.refund' },
  { draft_id: 'd2', action_type: 'facebook_ad_publish_draft' },
]);
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/aiSdkClient', () => ({ listApprovals: async (args) => ({ approvals: await mockApprovals(args) }) }));

const { readSection } = require('../../services/myWorkService');
const read = (section) => mockTenant.run('mod', () => readSection('u1', section));

beforeEach(() => {
  mockSeen.length = 0;
  process.env.AI_SERVICE_MODE = 'primary';
});

describe('myWorkService', () => {
  it('counts messages only where the person may open the inbox', async () => {
    const data = await read('messages');
    expect(data.companies.map(({ id, count }) => [id, count])).toEqual([['owned', 3], ['mod', 3]]);
    expect(data.total).toBe(6);
    expect(data.items[0]).toMatchObject({ title: 'سارة', channel: 'WHATSAPP', id: expect.stringMatching(/^wa_/) });
    expect(data.items.map(({ companyId }) => companyId)).not.toContain('packer');
  });

  it('reads outside the open company, whose filter would answer for all of them', async () => {
    await read('messages');
    expect(mockSeen).toEqual([
      { model: 'chat', company: 'owned', open: null },
      { model: 'chat', company: 'mod', open: null },
    ]);
  });

  it('shows their own tasks in every company they are staff in, and never as an affiliate', async () => {
    const data = await read('tasks');
    expect(data.companies.map(({ id }) => id)).toEqual(['owned', 'mod', 'packer']);
    expect(data.items.every(({ late }) => late)).toBe(true);
    expect(mockPrisma.task.findMany.mock.calls.every(([{ where }]) => where.assignedTo === 'u1')).toBe(true);
  });

  it('shows approvals only to those who decide them', async () => {
    const data = await read('approvals');
    expect(data.companies).toHaveLength(1);
    expect(data.companies[0]).toMatchObject({ id: 'owned', count: 2 });
  });

  it('shows a campaigns employee the ads requests and not the refund', async () => {
    mockMembers[2].permissions = ['marketing.campaigns'];
    const { companies, items } = await read('approvals');
    mockMembers[2].permissions = ['orders.view'];
    expect(companies.map(({ id, count }) => [id, count])).toEqual([['owned', 2], ['packer', 1]]);
    expect(items.filter(({ companyId }) => companyId === 'packer').map(({ title }) => title)).toEqual(['facebook_ad_publish_draft']);
  });

  it('names a company that could not be read instead of showing zero', async () => {
    mockPrisma.task.count.mockRejectedValueOnce(new Error('down'));
    const data = await read('tasks');
    expect(data.missing).toEqual(['شركة owned']);
    expect(data.total).toBe(2);
  });
});
