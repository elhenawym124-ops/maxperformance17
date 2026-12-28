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
const sentText = () => mockSend.mock.calls[0][1];
const preview = () => mockPrisma.conversation.update.mock.calls.at(-1)[0].data.lastMessagePreview;
const conversationOf = (currency) => ({
  ...row,
  customer: { facebookId: "psid-1" },
  company: { currency },
});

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

  test("uses the store currency for items, shipping, total and preview", async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue(conversationOf("SAR"));
    const sarOrder = {
      ...order("order-4"),
      currency: "EGP",
      total: 1250,
      shipping: 50,
      orderItems: [{ productName: "حذاء", quantity: 2, price: 600 }],
    };

    await service.sendConversationOrderConfirmation(sarOrder, row, data);

    const text = sentText();
    expect(mockPrisma.conversation.findUnique).toHaveBeenCalledWith({
      where: { id: "conv-1" },
      include: { customer: true, company: { select: { currency: true } } },
    });
    expect(text).toContain("1,200 ر.س");
    expect(text).toContain("🚚 الشحن: 50 ر.س");
    expect(text).toContain("💰 الإجمالي النهائي: 1,250 ر.س");
    expect(preview()).toContain("1,250 ر.س");
    expect(text).not.toContain("ج.م");
    expect(preview()).not.toContain("ج.م");
  });

  test("omits the shipping line and never calls a free order final", async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue(conversationOf("EGP"));

    await service.sendConversationOrderConfirmation(order("order-5"), row, data);

    const text = sentText();
    expect(text).not.toContain("الشحن");
    expect(text).not.toContain("مجاني");
    expect(text).toContain("💰 الإجمالي: 100 ج.م");
    expect(text).not.toContain("الإجمالي النهائي");
  });

  test("falls back to EGP when the store has no currency", async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue(conversationOf(null));
    const orderWithShipping = { ...order("order-6"), total: 150, shipping: 50 };

    await service.sendConversationOrderConfirmation(orderWithShipping, row, data);

    const text = sentText();
    expect(text).toContain("🚚 الشحن: 50 ج.م");
    expect(text).toContain("💰 الإجمالي النهائي: 150 ج.م");
  });
});
