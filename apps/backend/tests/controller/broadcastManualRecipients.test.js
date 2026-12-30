const saved = [];
const mockPrisma = {
  broadcastCampaign: {
    create: jest.fn(async ({ data }) => data),
    update: jest.fn(),
  },
  broadcastCampaignSnapshot: { createMany: jest.fn() },
  customerList: { findFirst: jest.fn() },
  customer: {
    findMany: jest.fn(async () => saved),
    createMany: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: async (fn) => fn(mockPrisma),
}));
jest.mock('../../utils/statsRecorder', () => ({ recordSentMessageStat: jest.fn() }));
jest.mock('../../services/socketService', () => ({ getIO: jest.fn() }));
jest.mock('../../utils/allFunctions', () => ({ sendFacebookMessage: jest.fn() }));
jest.mock('../../services/whatsapp', () => ({ WhatsAppMessageHandler: {} }));
jest.mock('../../services/whatsapp/providers/MetaCloudProvider', () => ({}));

const { createCampaign } = require('../../controller/broadcastController');
const { isValidPhone } = require('../../utils/phoneNormalization');
const { buildBroadcastBodyParams } = require('../../utils/broadcastTemplateParams');

const create = async (body) => {
  const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
  await createCampaign({
    user: { companyId: 'comp_1', id: 'u1' },
    body: {
      name: 'c', channel: 'whatsapp', message: 'm', targetAudience: 'manual', audienceMode: 'fixed',
      scheduledAt: '2030-01-01T10:00', maxRecipientsPerRun: '500', ...body,
    },
  }, res);
  expect(res.status).toHaveBeenCalledWith(201);
  return mockPrisma.broadcastCampaignSnapshot.createMany.mock.calls[0]?.[0].data || [];
};

describe('campaign to people picked by hand or from a sheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    saved.length = 0;
  });

  it('keeps everyone when more than 500 people are scheduled', async () => {
    const phones = Array.from({ length: 1200 }, (_, i) => `2010${10000000 + i}`);
    expect(await create({ manualPhones: JSON.stringify(phones) })).toHaveLength(1200);
    expect(mockPrisma.broadcastCampaign.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { maxRecipientsPerRun: 1200 } })
    );
  });

  it('creates a missing customer with the name from the sheet and links the recipient to them', async () => {
    const rows = await create({
      manualPhones: JSON.stringify(['201012345678']),
      manualNames: JSON.stringify({ 201012345678: 'أحمد علي حسن' }),
    });
    const [customer] = mockPrisma.customer.createMany.mock.calls[0][0].data;
    expect(customer).toMatchObject({
      phone: '01012345678', phoneNormalized: '+201012345678', firstName: 'أحمد', lastName: 'علي حسن',
    });
    expect(rows).toEqual([expect.objectContaining({ customerId: customer.id, customerName: 'أحمد علي حسن' })]);
  });

  it('uses the registered customer, also when the number is saved another way', async () => {
    saved.push({ id: 'old', phone: '01012345678', phoneNormalized: null, firstName: 'سارة', lastName: '' });
    const rows = await create({
      manualPhones: JSON.stringify(['201012345678', '٠١٠١٢٣٤٥٦٧٨']),
      manualNames: JSON.stringify({ 201012345678: 'اسم آخر' }),
    });
    expect(mockPrisma.customer.createMany).not.toHaveBeenCalled();
    expect(rows).toEqual([expect.objectContaining({ customerId: 'old', customerName: 'سارة' })]);
  });

  it('leaves malformed new numbers out', async () => {
    const rows = await create({ manualPhones: JSON.stringify(['2.01012E+11', '0101234567', '201112345678']) });
    expect(rows.map((r) => r.phoneNormalized)).toEqual(['+201112345678']);
  });

  it('does not bring back a person removed from the chosen list', async () => {
    await create({ manualPhones: JSON.stringify(['201012345678']), targetAudience: 'list_1', audienceListId: 'list_1' });
    expect(mockPrisma.customerList.findFirst).not.toHaveBeenCalled();
  });
});

describe('isValidPhone', () => {
  it.each(['01012345678', 1012345678, '+20 101 234 5678', '٠١٠١٢٣٤٥٦٧٨', '00201012345678', '966501234567', '0223456789'])(
    'accepts %s', (v) => expect(isValidPhone(v)).toBe(true)
  );
  it.each(['0101234567', '01312345678', '2.01012E+11', '01012345678 / 01112345678', 'لا يوجد', '', null])(
    'refuses %s', (v) => expect(isValidPhone(v)).toBe(false)
  );
});

describe('greeting', () => {
  const greet = (customer) => buildBroadcastBodyParams('أهلاً {{1}}', customer)[0].text;
  it('never greets with a phone number or a placeholder', () => {
    expect(greet({ firstName: '01012345678', phone: '01012345678' })).toBe('عزيزي العميل');
    expect(greet({ firstName: 'غير معروف' })).toBe('عزيزي العميل');
    expect(greet(null)).toBe('عزيزي العميل');
    expect(greet({ firstName: 'أحمد' })).toBe('أحمد');
  });
});
