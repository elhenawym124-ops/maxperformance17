const mockSend = jest.fn();
const mockPrisma = {
  message: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  conversation: { findUnique: jest.fn(), update: jest.fn() },
  facebookPage: { findFirst: jest.fn() },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));
jest.mock("../../utils/production-facebook-fix", () => ({
  sendProductionFacebookMessage: (...args) => mockSend(...args),
}));
jest.mock("../../controller/conversation/conversationShared", () => ({
  getPageToken: jest.fn(async () => ({ pageAccessToken: "test-token" })),
}));
jest.mock("../../services/socketService", () => ({ getIO: () => null }));
jest.mock("../../utils/deliveryFailureMonitor", () => ({ recordDeliveryAttempt: jest.fn() }));

const EnhancedOrderService = require("../../services/enhancedOrderService");

const row = {
  id: "conv-1",
  companyId: "company-1",
  customerId: "customer-1",
  channel: "FACEBOOK",
  metadata: JSON.stringify({ pageId: "page-1" }),
};
const order = (id) => ({ id, orderNumber: id, conversationId: "conv-1", total: 100, shipping: 0, orderItems: [] });
const data = { companyId: "company-1", createdBy: "user-1" };
const lastUpdate = () => mockPrisma.message.update.mock.calls.at(-1)[0].data;

describe("order confirmation on Messenger", () => {
  let service;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new EnhancedOrderService();
    mockPrisma.message.findFirst.mockResolvedValue(null);
    mockPrisma.message.create.mockImplementation(async ({ data: saved }) => saved);
    mockPrisma.message.update.mockResolvedValue({});
    mockPrisma.conversation.update.mockResolvedValue({});
    mockSend.mockResolvedValue({ success: true, messageId: "mid-1" });
  });

  test("reaches the customer when the conversation came without its customer", async () => {
    mockPrisma.conversation.findUnique.mockImplementation(async ({ include }) =>
      include?.customer ? { ...row, customer: { facebookId: "psid-1" } } : row,
    );
    const conversation = await service.findConversation("conv-1");

    await service.sendConversationOrderConfirmation(order("order-1"), conversation, data);

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toBe("psid-1");
    expect(mockSend.mock.calls[0][3]).toBe("page-1");
    expect(lastUpdate()).toMatchObject({ deliveryStatus: "SENT", failureReason: null });
  });

  test("still reports a customer who has no Facebook ID", async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue({ ...row, customer: { facebookId: null } });

    await service.sendConversationOrderConfirmation(order("order-2"), row, data);

    expect(mockSend).not.toHaveBeenCalled();
    expect(lastUpdate().deliveryStatus).toBe("FAILED");
  });

  test("never sends for a conversation of another company", async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue({ ...row, companyId: "company-2", customer: { facebookId: "psid-1" } });

    await service.sendConversationOrderConfirmation(order("order-3"), row, data);

    expect(mockSend).not.toHaveBeenCalled();
    expect(mockPrisma.message.create).not.toHaveBeenCalled();
  });
});
