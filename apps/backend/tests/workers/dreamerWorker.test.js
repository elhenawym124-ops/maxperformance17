jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
jest.mock('../../services/aiSdkClient', () => ({ consolidateDreamer: jest.fn() }));

const aiSdkClient = require('../../services/aiSdkClient');
const DreamerWorker = require('../../workers/dreamerWorker');

const HOUR = 60 * 60 * 1000;
const ago = ms => new Date(Date.now() - ms);

function makeWorker({ conversations = [], messages = [], knownFacts = [], storedFacts = [], overflow = [] } = {}) {
  const prisma = {
    conversation: {
      findMany: jest.fn().mockResolvedValue(conversations),
      findUnique: jest.fn(async ({ where }) => conversations.find(c => c.id === where.id) || null),
      update: jest.fn().mockResolvedValue({}),
    },
    message: { findMany: jest.fn().mockResolvedValue(messages) },
    agenticMemoryFact: {
      findFirst: jest.fn(async ({ where }) => (knownFacts.includes(where.content) ? { id: 'known' } : null)),
      create: jest.fn().mockResolvedValue({}),
      // The first read lists what is already remembered; the read with `skip` is the size check.
      findMany: jest.fn(async ({ skip }) => (skip ? overflow : storedFacts)),
      updateMany: jest.fn().mockResolvedValue({}),
    },
  };
  const worker = new DreamerWorker();
  worker.prisma = prisma;
  return { worker, prisma };
}

const conv = (over = {}) => ({
  id: 'conv1',
  customerId: 'cust1',
  metadata: null,
  lastMessageAt: ago(2 * HOUR),
  createdAt: ago(5 * HOUR),
  ...over,
});

describe('DreamerWorker', () => {
  beforeEach(() => jest.clearAllMocks());

  test('picks a processed conversation again once the customer wrote after the last pass', async () => {
    const { worker } = makeWorker({
      conversations: [
        conv({ id: 'continued', metadata: JSON.stringify({ dreamerAt: ago(3 * HOUR).toISOString() }) }),
        conv({ id: 'done', metadata: JSON.stringify({ dreamerAt: ago(1 * HOUR).toISOString() }) }),
        conv({ id: 'new' }),
      ],
    });

    const picked = await worker.getUnprocessedConversations('c1');

    expect(picked.map(c => c.id)).toEqual(['continued', 'new']);
  });

  test('stores new facts once, with the marker the ai-service reads', async () => {
    const { worker, prisma } = makeWorker({
      conversations: [conv({ metadata: JSON.stringify({ assignedTeam: 'sales' }) })],
      messages: [{ content: 'انا منى ومقاسي 40', isFromCustomer: true }],
      knownFacts: ['اسمها منى'],
    });
    aiSdkClient.consolidateDreamer.mockResolvedValue({
      results: [{
        conversation_id: 'conv1',
        facts: [
          { type: 'FACT', content: 'اسمها منى' },
          { type: 'PREFERENCE', content: 'مقاسها 40' },
          { type: 'PREFERENCE', content: 'مقاسها 40' },
        ],
        summary: 'سألت عن مقاس',
        sentiment: 'NEUTRAL',
      }],
    });

    const result = await worker.consolidateMemory('c1');

    expect(aiSdkClient.consolidateDreamer.mock.calls[0][0].consolidationType).toBe('customer_facts');
    expect(result).toMatchObject({ processed: 1, factsCreated: 1 });
    const created = prisma.agenticMemoryFact.create.mock.calls[0][0].data;
    expect(created).toMatchObject({ companyId: 'c1', customerId: 'cust1', type: 'PREFERENCE', content: 'مقاسها 40' });
    expect(created.metadata).toContain('"source":"DREAMER_V2"');
    const meta = JSON.parse(prisma.conversation.update.mock.calls[0][0].data.metadata);
    expect(meta).toMatchObject({ assignedTeam: 'sales', dreamerProcessed: true, summary: 'سألت عن مقاس' });
  });

  test('never stores phone, card or ID numbers, also when written with spaces', async () => {
    const { worker, prisma } = makeWorker({
      conversations: [conv()],
      messages: [{ content: 'رقمي معاكم', isFromCustomer: true }],
    });
    aiSdkClient.consolidateDreamer.mockResolvedValue({
      results: [{
        conversation_id: 'conv1',
        facts: [
          { type: 'FACT', content: 'رقمها 01012345678' },
          { type: 'FACT', content: 'لا تستلم من المندوب رقم +20 10 12345678' },
          { type: 'FACT', content: 'رقمها 010-1234-5678' },
          { type: 'FACT', content: 'رقمها ٠١٠ ١٢٣٤ ٥٦٧٨' },
          { type: 'PREFERENCE', content: 'مقاسها 39 وتفضل التسليم الساعة 5' },
          { type: 'FACT', content: 'طلبت يوم 2026-12-27 قطعتين بسعر 1500' },
        ],
      }],
    });

    await worker.consolidateMemory('c1');

    expect(prisma.agenticMemoryFact.create.mock.calls.map(c => c[0].data.content)).toEqual([
      'مقاسها 39 وتفضل التسليم الساعة 5',
      'طلبت يوم 2026-12-27 قطعتين بسعر 1500',
    ]);
  });

  test('leaves a conversation unprocessed when the ai-service gave no answer for it', async () => {
    const { worker, prisma } = makeWorker({
      conversations: [conv()],
      messages: [{ content: 'عايزة اطلب', isFromCustomer: true }],
    });
    aiSdkClient.consolidateDreamer.mockRejectedValue(new Error('Dreamer service error 502'));

    const result = await worker.consolidateMemory('c1');

    expect(result.processed).toBe(0);
    expect(result.errors).toHaveLength(1);
    expect(prisma.agenticMemoryFact.create).not.toHaveBeenCalled();
    expect(prisma.conversation.update).not.toHaveBeenCalled();
  });

  test('does not call the ai-service when the customer wrote nothing', async () => {
    const { worker, prisma } = makeWorker({
      conversations: [conv()],
      messages: [{ content: 'أهلا بيك', isFromCustomer: false }],
    });

    const result = await worker.consolidateMemory('c1');

    expect(aiSdkClient.consolidateDreamer).not.toHaveBeenCalled();
    expect(result.processed).toBe(1);
    expect(prisma.conversation.update).toHaveBeenCalledTimes(1);
  });
  test("expires only the stored facts the conversation replaced, and tells the ai-service what is known", async () => {
    const { worker, prisma } = makeWorker({
      conversations: [conv()],
      messages: [{ content: "نقلت القاهرة", isFromCustomer: true }],
      storedFacts: [{ id: "f-city", content: "مدينتها الإسكندرية" }],
    });
    aiSdkClient.consolidateDreamer.mockResolvedValue({
      results: [{
        conversation_id: "conv1",
        facts: [{ type: "FACT", content: "مدينتها القاهرة" }],
        outdatedIds: ["f-city", "someone-elses-fact"],
      }],
    });

    await worker.consolidateMemory("c1");

    expect(aiSdkClient.consolidateDreamer.mock.calls[0][0].conversations[0].known_facts)
      .toEqual([{ id: "f-city", content: "مدينتها الإسكندرية" }]);
    const expired = prisma.agenticMemoryFact.updateMany.mock.calls[0][0];
    expect(expired.where).toMatchObject({ id: { in: ["f-city"] }, companyId: "c1", customerId: "cust1" });
    expect(expired.data.validTo).toBeInstanceOf(Date);
    expect(prisma.agenticMemoryFact.create).toHaveBeenCalledTimes(1);
  });

  test("stops reading the oldest facts once a customer has more than the limit", async () => {
    const { worker, prisma } = makeWorker({ overflow: [{ id: "old1" }, { id: "old2" }] });

    await worker.trimCustomerFacts("c1", "cust1", new Date());

    expect(prisma.agenticMemoryFact.findMany.mock.calls[0][0].skip).toBe(20);
    expect(prisma.agenticMemoryFact.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ["old1", "old2"] } });
  });
});
