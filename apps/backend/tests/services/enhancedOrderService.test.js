const mockFindShippingInfo = jest.fn();
const mockRouteOrderToMerchant = jest.fn();
const mockCalculateCommissions = jest.fn();
const mockPrisma = {
  company: { findUnique: jest.fn() },
  order: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  customer: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  conversation: { findUnique: jest.fn() },
  guestOrder: { findFirst: jest.fn() },
  shipment: { findFirst: jest.fn() },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  safeQuery: jest.fn(async (operation) => operation()),
}));

jest.mock("../../services/wooCommerceAutoExportService", () => ({
  getWooCommerceAutoExportService: jest.fn(() => ({
    exportOrderAsync: jest.fn(),
  })),
}));

jest.mock("../../services/orderService", () => ({
  getDuplicateSettings: jest.fn(),
  findDuplicateOrder: jest.fn(),
  generateOrderNumber: jest.fn(async () => "ORD-TEST-1"),
}));

jest.mock("../../services/internalSyncService", () => ({
  pushOrderToProvider: jest.fn(),
}));

jest.mock("../../services/shippingService", () => ({
  findShippingInfo: (...args) => mockFindShippingInfo(...args),
}));

jest.mock("../../services/dropshippingService", () => ({
  routeOrderToMerchant: (...args) => mockRouteOrderToMerchant(...args),
}));

jest.mock("../../services/commissionService", () => ({
  calculateCommissions: (...args) => mockCalculateCommissions(...args),
}));

const EnhancedOrderService = require("../../services/enhancedOrderService");

describe("EnhancedOrderService shipping recovery", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("recovers shipping from configured zones when the client sends zero", async () => {
    mockFindShippingInfo.mockResolvedValue({
      found: true,
      zoneId: "zone-cairo",
      price: 70,
      deliveryTime: "3-5 أيام",
      governorate: "القاهرة",
    });

    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "القاهرة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: 0,
    });

    expect(mockFindShippingInfo).toHaveBeenCalledWith("القاهرة", "company-1");
    expect(costs.shipping).toBe(70);
    expect(costs.total).toBe(369);
  });

  test("keeps zero shipping when no matching zone can be recovered", async () => {
    mockFindShippingInfo.mockResolvedValue({
      found: false,
      price: null,
      deliveryTime: null,
      governorate: null,
    });

    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "محافظة غير معروفة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: 0,
    });

    expect(mockFindShippingInfo).toHaveBeenCalledWith("محافظة غير معروفة", "company-1");
    expect(costs.shipping).toBe(0);
    expect(costs.total).toBe(299);
  });

  test("keeps explicit manual zero shipping when shippingCostManual is true", async () => {
    mockFindShippingInfo.mockResolvedValue({
      found: true,
      zoneId: "zone-cairo",
      price: 70,
      deliveryTime: "3-5 أيام",
      governorate: "القاهرة",
    });

    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "القاهرة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: 0,
      shippingCostManual: true,
    });

    expect(mockFindShippingInfo).not.toHaveBeenCalled();
    expect(costs.shipping).toBe(0);
    expect(costs.total).toBe(299);
  });

  test("does not treat the string true as the shippingCostManual flag", async () => {
    mockFindShippingInfo.mockResolvedValue({
      found: true,
      zoneId: "zone-cairo",
      price: 70,
      deliveryTime: "3-5 أيام",
      governorate: "القاهرة",
    });

    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "القاهرة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: 0,
      shippingCostManual: "true",
    });

    expect(mockFindShippingInfo).toHaveBeenCalledWith("القاهرة", "company-1");
    expect(costs.shipping).toBe(70);
    expect(costs.total).toBe(369);
  });

  test("keeps a positive manual shipping cost when shippingCostManual is true", async () => {
    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "القاهرة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: 45,
      shippingCostManual: true,
    });

    expect(mockFindShippingInfo).not.toHaveBeenCalled();
    expect(costs.shipping).toBe(45);
    expect(costs.total).toBe(344);
  });

  test("clamps a negative manual shipping cost to zero", async () => {
    const service = new EnhancedOrderService();
    const costs = await service.calculateOrderCosts({
      companyId: "company-1",
      governorate: "القاهرة",
      products: [
        { price: 299, quantity: 1 },
      ],
      shippingCost: -20,
      shippingCostManual: true,
    });

    expect(mockFindShippingInfo).not.toHaveBeenCalled();
    expect(costs.shipping).toBe(0);
    expect(costs.total).toBe(299);
  });
});

describe("EnhancedOrderService affiliate merchant post creation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteOrderToMerchant.mockResolvedValue([{ id: "merchant-order-1" }]);
    mockCalculateCommissions.mockResolvedValue([
      { id: "commission-affiliate", type: "AFFILIATE" },
      { id: "commission-merchant", type: "MERCHANT" },
      { id: "commission-platform", type: "PLATFORM" },
    ]);
  });

  test("routes direct affiliate orders to merchants and calculates all commission splits", async () => {
    mockPrisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      affiliateId: "affiliate-1",
      status: "PENDING",
      merchantOrders: [],
      commissions: [],
      orderItems: [
        {
          product: {
            isDropshipped: true,
            merchantProducts: [
              {
                id: "merchant-product-1",
                isActive: true,
                syncEnabled: true,
                merchant: { isActive: true },
              },
            ],
          },
        },
      ],
    });

    const service = new EnhancedOrderService();
    const result = await service.runAffiliateMerchantPostCreation({
      id: "order-1",
      status: "PENDING",
    });

    expect(mockRouteOrderToMerchant).toHaveBeenCalledWith("order-1");
    expect(mockCalculateCommissions).toHaveBeenCalledWith("order-1");
    expect(result).toEqual({
      routedToMerchant: true,
      merchantOrdersCount: 1,
      commissionsCount: 3,
    });
  });

  test("does not duplicate merchant orders or commissions when the order was already processed", async () => {
    mockPrisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      affiliateId: "affiliate-1",
      status: "PENDING",
      merchantOrders: [{ id: "merchant-order-existing" }],
      commissions: [{ id: "commission-existing", status: "CONFIRMED" }],
      orderItems: [
        {
          product: {
            isDropshipped: true,
            merchantProducts: [
              {
                id: "merchant-product-1",
                isActive: true,
                syncEnabled: true,
                merchant: { isActive: true },
              },
            ],
          },
        },
      ],
    });

    const service = new EnhancedOrderService();
    const result = await service.runAffiliateMerchantPostCreation({
      id: "order-1",
      status: "PENDING",
    });

    expect(mockRouteOrderToMerchant).not.toHaveBeenCalled();
    expect(mockCalculateCommissions).not.toHaveBeenCalled();
    expect(result).toEqual({
      routedToMerchant: true,
      merchantOrdersCount: 1,
      commissionsCount: 1,
    });
  });
});

describe("EnhancedOrderService findOrCreateCustomer phone matching", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("searches by all phone variants so a WhatsApp international number matches a storefront local one", async () => {
    mockPrisma.customer.findFirst.mockResolvedValue({
      id: "wa-customer",
      phone: "201019046551",
      status: "LEAD",
    });
    mockPrisma.customer.update.mockResolvedValue({
      id: "wa-customer",
      phone: "201019046551",
      status: "ACTIVE",
    });

    const service = new EnhancedOrderService();
    const result = await service.findOrCreateCustomer({
      customerPhone: "01019046551",
      companyId: "company-1",
    });

    expect(mockPrisma.customer.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { phoneNormalized: "+201019046551" },
          {
            phone: {
              in: expect.arrayContaining(["01019046551", "1019046551", "201019046551"]),
            },
          },
        ],
        companyId: "company-1",
      },
    });
    // العميل الموجود يبقى ACTIVE + phoneNormalized بعد أول طلب
    expect(mockPrisma.customer.update).toHaveBeenCalledWith({
      where: { id: "wa-customer" },
      data: { status: "ACTIVE", phoneNormalized: "+201019046551" },
    });
    expect(result.status).toBe("ACTIVE");
  });

  test("creates a new customer when no phone variant matches", async () => {
    mockPrisma.customer.findFirst.mockResolvedValue(null);
    mockPrisma.customer.create.mockResolvedValue({
      id: "new-customer",
      firstName: "Heba",
      lastName: "Mohamed",
      status: "LEAD",
    });

    const service = new EnhancedOrderService();
    const result = await service.findOrCreateCustomer({
      customerName: "Heba Mohamed",
      customerPhone: "01019046551",
      companyId: "company-1",
    });

    expect(mockPrisma.customer.create).toHaveBeenCalled();
    expect(result.id).toBe("new-customer");
  });
});

describe("EnhancedOrderService getOrderById shipment tracking lookup", () => {
  const order = {
    id: "order-1",
    orderNumber: "ORD-686357-990",
    customerName: "سيد الساعدي",
    customerEmail: null,
    customerPhone: "01000000000",
    customerAddress: "3 ش جمال خطاب",
    city: "بشتيل",
    status: "PROCESSING",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    subtotal: 900,
    tax: 0,
    shipping: 70,
    total: 970,
    currency: "EGP",
    confidence: null,
    extractionMethod: "manual",
    conversationId: null,
    notes: null,
    createdAt: new Date("2026-12-23T12:00:00.000Z"),
    updatedAt: new Date("2026-12-23T12:00:00.000Z"),
    isViewed: false,
    orderItems: [],
    statusHistory: [],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.order.findUnique.mockResolvedValue(null);
    mockPrisma.guestOrder.findFirst.mockResolvedValue(null);
    mockPrisma.order.findFirst.mockImplementation(async ({ where }) => {
      if (where?.id === "order-1") return order;
      return null;
    });
  });

  test("resolves a Mega waybill tracking number (HZ...) to its order", async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue({ orderId: "order-1" });

    const service = new EnhancedOrderService();
    const result = await service.getOrderById("HZ6003599", "company-1");

    expect(mockPrisma.shipment.findFirst).toHaveBeenCalledWith({
      where: {
        trackingNumber: { equals: "HZ6003599", mode: "insensitive" },
        companyId: "company-1",
      },
      select: { orderId: true },
    });
    expect(result.success).toBe(true);
    expect(result.order.id).toBe("order-1");
    expect(result.order.orderNumber).toBe("ORD-686357-990");
  });

  test("returns not found when no order or shipment matches", async () => {
    mockPrisma.shipment.findFirst.mockResolvedValue(null);

    const service = new EnhancedOrderService();
    const result = await service.getOrderById("HZ0000000", "company-1");

    expect(result).toEqual({ success: false, message: "الطلب غير موجود" });
  });
});
