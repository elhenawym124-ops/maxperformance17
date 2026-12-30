jest.mock('../../services/educationChatLeadService', () => ({
  ensureChatLeadRequest: jest.fn().mockResolvedValue({ status: 'created' }),
}));
const { ensureChatLeadRequest } = require('../../services/educationChatLeadService');
const {
  extractCustomerPhone,
  upsertCustomerByPhone,
  capturePhoneFromInboundMessage,
} = require('../../utils/customerPhoneCapture');

function createFakePrisma({ customer = null, owner = null, conversation = null } = {}) {
  const state = {
    customer: customer ? { ...customer } : null,
    owner,
    updates: [],
    creates: [],
    conversationUpdates: [],
  };

  const prisma = {
    customer: {
      findFirst: jest.fn(async ({ where }) => {
        if (where.OR) return state.owner; // findCustomerByPhone
        if (where.id && state.customer && where.id === state.customer.id) return state.customer;
        if (where.id) return state.customer;
        return null;
      }),
      update: jest.fn(async ({ where, data }) => {
        state.updates.push(data);
        state.customer = { ...state.customer, id: where.id, ...data };
        return state.customer;
      }),
      create: jest.fn(async ({ data }) => {
        state.creates.push(data);
        state.customer = { id: 'cust-new', ...data };
        return state.customer;
      }),
    },
    conversation: {
      findFirst: jest.fn(async () => conversation),
      updateMany: jest.fn(async (args) => {
        state.conversationUpdates.push(args);
        return { count: 1 };
      }),
    },
  };

  return { prisma, state };
}

describe('extractCustomerPhone', () => {
  it.each([
    ['01149336241', '+201149336241'],
    ['011 4933 6241', '+201149336241'],
    ['رقمي 011-4933-6241 تمام', '+201149336241'],
    ['+20 114 933 6241', '+201149336241'],
    ['00201149336241', '+201149336241'],
    ['٠١١٤٩٣٣٦٢٤١', '+201149336241'],
    // Real order-form shapes that used to be glued into one long number and dropped.
    ['الاسم\n01149336241\n01012345678\nالمدينة', '+201149336241'],
    ['الاسم\n01149336241\n15 شارع كذا', '+201149336241'],
    ['وزن 100 01149336241', '+201149336241'],
    ['9\n01149336241', '+201149336241'],
    ['+2 01149336241', '+201149336241'],
  ])('extracts %s as %s', (text, expected) => {
    expect(extractCustomerPhone(text)).toBe(expected);
  });

  it.each([
    ['كود الخصم 2026 ومفيش رقم', null],
    ['كودتريبس من 6 لـ 17 سنة', null],
    ['', null],
    [null, null],
    ['0101234567', null], // أقصر من رقم موبايل مصري
  ])('returns null for %s', (text, expected) => {
    expect(extractCustomerPhone(text)).toBe(expected);
  });
});

describe('upsertCustomerByPhone', () => {
  it('attaches the number to the conversation customer when their phone is empty', async () => {
    const { prisma, state } = createFakePrisma({
      customer: { id: 'cust-1', companyId: 'comp-1', phone: '', phoneNormalized: null, firstContactAt: null },
      conversation: { id: 'conv-1', customerId: 'cust-1' },
    });

    const result = await upsertCustomerByPhone(prisma, {
      companyId: 'comp-1',
      phone: '01149336241',
      conversationId: 'conv-1',
      channel: 'facebook',
    });

    expect(result.ok).toBe(true);
    expect(result.created).toBe(false);
    expect(result.saved.phone).toBe(true);
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]).toMatchObject({
      phone: '+201149336241',
      phoneNormalized: '+201149336241',
      leadSource: 'FACEBOOK',
    });
  });

  it('never overwrites an existing phone', async () => {
    const { prisma, state } = createFakePrisma({
      customer: { id: 'cust-1', companyId: 'comp-1', phone: '+201000000000', phoneNormalized: '+201000000000' },
      conversation: { id: 'conv-1', customerId: 'cust-1' },
    });

    const result = await upsertCustomerByPhone(prisma, {
      companyId: 'comp-1',
      phone: '01149336241',
      conversationId: 'conv-1',
    });

    expect(result.alreadyHadPhone).toBe(true);
    expect(result.saved.phone).toBe(false);
    expect(state.updates).toHaveLength(0);
  });

  it('reports a conflict instead of merging two CRM rows', async () => {
    const { prisma, state } = createFakePrisma({
      customer: { id: 'cust-1', companyId: 'comp-1', phone: '' },
      owner: { id: 'cust-2', companyId: 'comp-1', phone: '+201149336241' },
      conversation: { id: 'conv-1', customerId: 'cust-1' },
    });

    const result = await upsertCustomerByPhone(prisma, {
      companyId: 'comp-1',
      phone: '01149336241',
      conversationId: 'conv-1',
    });

    expect(result.conflict).toBe('PHONE_OWNED_BY_OTHER_CUSTOMER');
    expect(result.phoneOwnerCustomerId).toBe('cust-2');
    expect(state.updates).toHaveLength(0);
  });

  it('creates a lead when neither the conversation nor the number has a customer', async () => {
    const { prisma, state } = createFakePrisma({ conversation: { id: 'conv-1', customerId: null } });

    const result = await upsertCustomerByPhone(prisma, {
      companyId: 'comp-1',
      phone: '01149336241',
      conversationId: 'conv-1',
      channel: 'instagram',
    });

    expect(result.ok).toBe(true);
    expect(result.created).toBe(true);
    expect(state.creates).toHaveLength(1);
    expect(state.creates[0]).toMatchObject({
      firstName: 'عميل 6241',
      company: { connect: { id: 'comp-1' } },
      status: 'LEAD',
      leadSource: 'INSTAGRAM',
      phone: '+201149336241',
      phoneNormalized: '+201149336241',
    });
    expect(state.conversationUpdates).toHaveLength(1);
  });

  it('keeps the child slots as a lead draft for the booking step', async () => {
    const { prisma, state } = createFakePrisma({
      customer: { id: 'cust-1', companyId: 'comp-1', phone: '', metadata: JSON.stringify({ kept: true }) },
      conversation: { id: 'conv-1', customerId: 'cust-1' },
    });

    const result = await upsertCustomerByPhone(prisma, {
      companyId: 'comp-1',
      phone: '01149336241',
      childName: 'زياد',
      childAge: 8,
      conversationId: 'conv-1',
    });

    expect(result.saved.childName).toBe(true);
    expect(result.saved.childAge).toBe(true);
    expect(result.nextMissingDemoDay).toEqual(['demo_day_id']);

    const metadata = JSON.parse(state.updates[0].metadata);
    expect(metadata.kept).toBe(true);
    expect(metadata.leadDraft).toMatchObject({ childName: 'زياد', childAge: 8 });
  });

  it('rejects a number that is not an Egyptian mobile', async () => {
    const { prisma } = createFakePrisma({ customer: { id: 'cust-1', companyId: 'comp-1', phone: '' } });
    const result = await upsertCustomerByPhone(prisma, { companyId: 'comp-1', phone: '12345' });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_PHONE' });
  });
});

describe('capturePhoneFromInboundMessage', () => {
  it('captures the number once and stays idempotent afterwards', async () => {
    const { prisma, state } = createFakePrisma({
      customer: { id: 'cust-1', companyId: 'comp-1', phone: '' },
      conversation: { id: 'conv-1', customerId: 'cust-1' },
    });

    const first = await capturePhoneFromInboundMessage(prisma, {
      companyId: 'comp-1',
      conversationId: 'conv-1',
      customerId: 'cust-1',
      text: '01149336241',
    });
    expect(first).toMatchObject({ captured: true, phone: '+201149336241' });

    const second = await capturePhoneFromInboundMessage(prisma, {
      companyId: 'comp-1',
      conversationId: 'conv-1',
      customerId: 'cust-1',
      text: '01149336241',
    });
    expect(second).toMatchObject({ captured: false, reason: 'ALREADY_HAS_PHONE' });
    expect(state.updates).toHaveLength(1);
    // A number on a known card still reaches the team's list.
    expect(ensureChatLeadRequest).toHaveBeenCalledTimes(2);
  });

  it('still saves the number when the follow-up list fails', async () => {
    ensureChatLeadRequest.mockRejectedValueOnce(new Error('down'));
    const { prisma } = createFakePrisma({ customer: { id: 'cust-1', companyId: 'comp-1', phone: '' } });
    const result = await capturePhoneFromInboundMessage(prisma, {
      companyId: 'comp-1', customerId: 'cust-1', text: '01149336241',
    });
    expect(result).toMatchObject({ captured: true });
  });

  it('ignores messages without a mobile number', async () => {
    const { prisma } = createFakePrisma({ customer: { id: 'cust-1', companyId: 'comp-1', phone: '' } });
    const result = await capturePhoneFromInboundMessage(prisma, {
      companyId: 'comp-1',
      customerId: 'cust-1',
      text: 'بكام يا فندم؟',
    });
    expect(result).toMatchObject({ captured: false, reason: 'NO_PHONE_IN_TEXT' });
  });
});
