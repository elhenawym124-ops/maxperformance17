jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
jest.mock('../../utils/production-facebook-fix', () => ({ sendProductionFacebookMessage: jest.fn() }));
jest.mock('../../controller/conversation/conversationShared', () => ({
  getPageToken: jest.fn(async () => ({ pageAccessToken: 'test-token' })),
}));
jest.mock('../../services/socketService', () => ({ getIO: () => null }));
jest.mock('../../services/aiReplyPolicy', () => ({
  getHumanPauseMinutes: jest.fn(async () => 120),
  buildHumanReplyMetadata: (meta) => ({ meta, disableAi: false, resumeAi: false, pausedUntil: null }),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
const { sendUnifiedMessage } = require('../../controller/unifiedInboxController');

const before = new Date('2026-12-28T10:00:00Z');

function setup() {
  const prisma = {
    conversation: {
      findFirst: jest.fn(async () => ({
        id: 'c1', companyId: 'co', channel: 'FACEBOOK', metadata: '{"pageId":"p1"}',
        lastMessageAt: before, lastMessagePreview: 'سؤال', lastMessageIsFromCustomer: true,
        customer: { facebookId: '1234567890' },
      })),
      update: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    message: {
      create: jest.fn(async ({ data }) => ({ id: 'm1', createdAt: new Date(), ...data })),
      update: jest.fn(async () => ({})),
    },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  return prisma;
}

async function send(aiReply) {
  const res = { status() { return this; }, json: jest.fn() };
  await sendUnifiedMessage({ params: { id: 'c1' }, body: { content: 'رد', aiReply }, user: { id: 'u', companyId: 'co' } }, res);
  return res.json.mock.calls[0][0];
}

describe('sendUnifiedMessage when Facebook refuses the message', () => {
  test('an agent reply is marked failed and the thread waits for an answer again', async () => {
    const prisma = setup();
    sendProductionFacebookMessage.mockResolvedValue({ success: false, message: 'الشخص غير متاح' });
    const body = await send(true);
    expect(body.warnings).toEqual(['الشخص غير متاح']);
    expect(prisma.message.update).toHaveBeenCalledWith({
      where: { id: 'm1' }, data: { deliveryStatus: 'FAILED', failureReason: 'الشخص غير متاح' },
    });
    const sentAt = prisma.conversation.update.mock.calls[0][0].data.lastMessageAt;
    expect(prisma.conversation.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', companyId: 'co', lastMessageAt: sentAt },
      data: { lastMessageAt: before, lastMessagePreview: 'سؤال', lastMessageIsFromCustomer: true },
    });
  });

  test('a delivered reply is left as it was', async () => {
    const prisma = setup();
    sendProductionFacebookMessage.mockResolvedValue({ success: true, messageId: 'mid' });
    const body = await send(true);
    expect(body.warnings).toBeUndefined();
    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(prisma.conversation.updateMany).not.toHaveBeenCalled();
  });

  test('a staff message is marked failed but the thread keeps its place', async () => {
    const prisma = setup();
    sendProductionFacebookMessage.mockResolvedValue({ success: false, message: 'رفض' });
    const body = await send(false);
    expect(body.success).toBe(true);
    expect(prisma.message.update).toHaveBeenCalledTimes(1);
    expect(prisma.conversation.updateMany).not.toHaveBeenCalled();
  });
});
