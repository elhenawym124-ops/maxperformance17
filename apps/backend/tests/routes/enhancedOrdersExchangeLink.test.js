const express = require("express");
const request = require("supertest");

const mockPrisma = {
  order: {
    findFirst: jest.fn(),
  },
  $queryRawUnsafe: jest.fn(),
};

let mockCurrentUser;
const mockCreateEnhancedOrder = jest.fn();
const mockGetPolicy = jest.fn();
const mockFindEligible = jest.fn();

jest.mock("../../utils/verifyToken", () => ({
  authenticateToken: (req, res, next) => {
    if (!mockCurrentUser) {
      return res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
    }
    req.user = mockCurrentUser;
    return next();
  },
  requireRole: (roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    return next();
  },
  requireSuperAdmin: (req, res, next) => next(),
  requireCompanyAccess: (req, res, next) => next(),
  optionalAuth: (req, res, next) => next(),
}));

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock("../../services/enhancedOrderService", () =>
  jest.fn().mockImplementation(() => ({
    createEnhancedOrder: mockCreateEnhancedOrder,
    disconnect: jest.fn(),
  })),
);

jest.mock("../../services/orderService", () => ({
  getExchangeReturnPolicy: (...args) => mockGetPolicy(...args),
  findEligiblePreviousOrders: (...args) => mockFindEligible(...args),
}));

jest.mock("../../services/customerBlocklistService", () => ({
  evaluateCustomerBlock: jest.fn().mockResolvedValue({ blocked: false }),
  sendBlockedResponse: jest.fn(),
}));

jest.mock("../../utils/planLimitPayloads", () => ({
  ensureWithinPlanLimit: jest.fn(),
}));

jest.mock("../../services/whatsapp/WhatsAppNotificationService", () => ({
  sendOrderCreatedNotification: jest.fn().mockResolvedValue({ success: true }),
  sendOrderStatusNotification: jest.fn().mockResolvedValue({ success: true }),
  sendOrderCreationNotification: jest.fn().mockResolvedValue({ success: true }),
}));

const enhancedOrdersRoutes = require("../../routes/enhancedOrders");

describe("enhancedOrders manual exchange linking", () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrentUser = {
      id: "owner-1",
      email: "owner@test.local",
      role: "OWNER",
      companyId: "company-1",
      firstName: "Own",
      lastName: "er",
    };
    app = express();
    app.use(express.json());
    app.use("/orders-enhanced", enhancedOrdersRoutes);

    mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
    mockCreateEnhancedOrder.mockResolvedValue({
      success: true,
      order: {
        id: "new-order-1",
        orderNumber: "ORD-NEW",
        status: "PENDING_PREPARATION",
        customerName: "Customer",
        customerPhone: "01001234508",
        total: 450,
        items: [],
      },
    });
  });

  test("auto-links the latest delivered order when policy is open and no original order was sent", async () => {
    mockGetPolicy.mockResolvedValue({
      requirePreviousOrder: false,
      allowedStatuses: ["DELIVERED"],
      timeLimitDays: 14,
      requireExplicitOrderLink: false,
    });
    mockFindEligible.mockResolvedValue([
      {
        id: "orig-1",
        orderNumber: "ORD-OLD",
        status: "DELIVERED",
        createdAt: new Date("2026-11-10T10:00:00.000Z"),
      },
    ]);

    const res = await request(app)
      .post("/orders-enhanced")
      .send({
        requestType: "exchange",
        status: "EXCHANGED",
        customerPhone: "01001234508",
        products: [{ productName: "بخور عود كمبودي", price: 450, quantity: 1 }],
      });

    expect(res.status).toBe(201);
    expect(mockFindEligible).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: "company-1",
        customerPhone: "01001234508",
        policy: expect.objectContaining({
          requirePreviousOrder: false,
          allowedStatuses: ["DELIVERED"],
          timeLimitDays: 0,
        }),
      }),
    );
    expect(mockCreateEnhancedOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        requestType: "exchange",
        originalOrderId: "orig-1",
        originalOrderNumber: "ORD-OLD",
      }),
    );
  });

  test("accepts an original order number sent in originalOrderId and forwards the resolved link", async () => {
    mockGetPolicy.mockResolvedValue({
      requirePreviousOrder: false,
      allowedStatuses: ["DELIVERED"],
      timeLimitDays: 14,
      requireExplicitOrderLink: false,
    });
    mockPrisma.order.findFirst.mockResolvedValue({
      id: "orig-1",
      orderNumber: "ORD-OLD",
      status: "DELIVERED",
      turboShipmentStatus: null,
    });

    const res = await request(app)
      .post("/orders-enhanced")
      .send({
        requestType: "exchange",
        customerPhone: "01001234508",
        originalOrderId: "ORD-OLD",
        products: [{ productName: "بخور عود كمبودي", price: 450, quantity: 1 }],
      });

    expect(res.status).toBe(201);
    expect(mockFindEligible).not.toHaveBeenCalled();
    expect(mockCreateEnhancedOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        originalOrderId: "orig-1",
        originalOrderNumber: "ORD-OLD",
      }),
    );
  });

  test("returns ORIGINAL_ORDER_REQUIRED with a clear message when the customer has no delivered order", async () => {
    mockGetPolicy.mockResolvedValue({
      requirePreviousOrder: false,
      allowedStatuses: ["DELIVERED"],
      timeLimitDays: 14,
      requireExplicitOrderLink: false,
    });
    mockFindEligible.mockResolvedValue([]);

    const res = await request(app)
      .post("/orders-enhanced")
      .send({
        requestType: "exchange",
        customerPhone: "01000000000",
        products: [{ productName: "بخور عود كمبودي", price: 450, quantity: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("ORIGINAL_ORDER_REQUIRED");
    expect(res.body.message).toContain("لا يوجد طلب سابق مُسلّم");
    expect(mockCreateEnhancedOrder).not.toHaveBeenCalled();
  });

  test("rejects an invalid explicit previous order for returns without throwing a TDZ error", async () => {
    mockGetPolicy.mockResolvedValue({
      requirePreviousOrder: true,
      allowedStatuses: ["DELIVERED"],
      timeLimitDays: 14,
      requireExplicitOrderLink: true,
    });
    mockFindEligible.mockResolvedValue([
      { id: "orig-1", orderNumber: "ORD-1", status: "DELIVERED" },
    ]);

    const res = await request(app)
      .post("/orders-enhanced")
      .send({
        requestType: "return",
        status: "RETURNED",
        customerPhone: "01001234508",
        originalOrderId: "NOT-ELIGIBLE",
        products: [{ productName: "بخور عود كمبودي", price: 450, quantity: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_PREVIOUS_ORDER");
    expect(mockCreateEnhancedOrder).not.toHaveBeenCalled();
  });
});
