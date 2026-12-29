const shippingProviderService = require("../../services/shippingProviderService");

describe("shippingProviderService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("ensures the temporary demo carriers for a company", async () => {
    const prisma = {
      shippingCompany: {
        upsert: jest.fn(async ({ create }) => ({
          id: `carrier-${create.providerKey}`,
          ...create,
        })),
      },
    };

    const carriers = await shippingProviderService.ensureDemoShippingCompanies(
      prisma,
      "company-1",
    );

    expect(carriers).toHaveLength(4);
    expect(carriers.map((carrier) => carrier.providerKey)).toEqual([
      "BOSTA_DEMO",
      "QP_EXPRESS",
      "MYLERZ_DEMO",
      "ARAMEX_DEMO",
    ]);
    expect(prisma.shippingCompany.upsert).toHaveBeenCalledTimes(4);
    expect(prisma.shippingCompany.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId_slug: {
            companyId: "company-1",
            slug: "bosta-demo",
          },
        },
      }),
    );
  });

  test("creates a deterministic demo shipment reference and label", async () => {
    const prisma = {
      shipment: {
        update: jest.fn(async ({ data }) => ({
          id: "shipment-1",
          ...data,
        })),
      },
    };
    const shipment = {
      id: "shipment-1",
      companyId: "company-1",
      merchantOrderId: "merchant-order-1",
      trackingNumber: null,
      externalShipmentId: null,
      labelUrl: null,
      serviceLevel: null,
      cost: null,
      metadata: null,
      destinationCity: "Cairo",
      shippingCompany: {
        id: "carrier-1",
        name: "Bosta Demo",
        providerKey: "BOSTA_DEMO",
        integrationMode: "DEMO",
        settings: JSON.stringify({
          autoCreateShipments: true,
          serviceLevel: "Next-day demo",
        }),
      },
    };

    const updated = await shippingProviderService.createProviderShipment(
      prisma,
      shipment,
    );

    expect(updated.trackingNumber).toMatch(/^BOSTA-/);
    expect(updated.externalShipmentId).toMatch(/^BOSTA-SHIP-/);
    expect(updated.labelUrl).toContain("/labels/bosta/");
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "shipment-1" },
        data: expect.objectContaining({
          carrierType: "BOSTA_DEMO",
          status: "CREATED",
        }),
      }),
    );
  });

  test("does not create live Turbo shipments without explicit confirmation", async () => {
    const prisma = {
      shipment: {
        update: jest.fn(async ({ data }) => ({
          id: "shipment-2",
          ...data,
        })),
      },
    };
    const shipment = {
      id: "shipment-2",
      companyId: "company-1",
      merchantOrderId: "merchant-order-2",
      trackingNumber: null,
      externalShipmentId: null,
      labelUrl: null,
      serviceLevel: null,
      cost: null,
      metadata: null,
      shippingCompany: {
        id: "carrier-2",
        name: "Turbo",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        settings: JSON.stringify({
          autoCreateShipments: true,
        }),
      },
    };

    const updated = await shippingProviderService.createProviderShipment(
      prisma,
      shipment,
    );
    const metadata = JSON.parse(updated.metadata);

    expect(updated.trackingNumber).toBeUndefined();
    expect(metadata.providerSkipReason).toBe(
      "LIVE_CREATE_REQUIRES_EXPLICIT_CONFIRMATION",
    );
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          carrierType: "TURBO",
        }),
      }),
    );
  });

  test("persists numeric Turbo shipment IDs as strings on shipment and order", async () => {
    const TurboService = require("../../services/turboService");
    jest.spyOn(TurboService.prototype, "getGovernments").mockResolvedValue({ governments: [] });
    jest.spyOn(TurboService.prototype, "formatOrderForTurbo").mockReturnValue({
      orderNumber: "ORD-942132-023",
      customerName: "رضوى صبرى",
      customerPhone: "01116633943",
      shippingAddress: "الصداقة الجديدة ورا حضانه أنصار السنة",
      governorate: "أسوان",
      city: "الصداقة الجديدة",
      items: [{ name: "سنيكرات سوان", quantity: 1 }],
      totalValue: 460,
      shipping: 110,
    });
    jest.spyOn(TurboService.prototype, "createShipment").mockResolvedValue({
      success: true,
      shipmentId: 39489180,
      trackingNumber: 39489180,
      status: "turbo_sent",
      labelUrl: null,
      data: { code: 39489180, bar_code: 39489180, invoice_number: "ORD-942132-023" },
    });
    const prisma = {
      shipment: {
        update: jest.fn(async ({ data }) => ({ id: "shipment-numeric-1", ...data })),
      },
      order: {
        update: jest.fn(async ({ data }) => ({ id: "order-numeric-1", ...data })),
      },
    };
    const shipment = {
      id: "shipment-numeric-1",
      companyId: "company-1",
      orderId: "order-numeric-1",
      shippingCompanyId: "carrier-turbo",
      trackingNumber: null,
      externalShipmentId: null,
      labelUrl: null,
      serviceLevel: null,
      cost: 110,
      metadata: JSON.stringify({ source: "AUTO_CREATE_DISTRIBUTION" }),
      order: {
        id: "order-numeric-1",
        status: "confirmed",
        shipping: 110,
        metadata: "{}",
      },
      shippingCompany: {
        id: "carrier-turbo",
        name: "Turbo",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        settings: JSON.stringify({
          autoCreateShipments: true,
          apiKey: "turbo-test-key",
          integrationMode: "LIVE",
        }),
      },
    };

    const updated = await shippingProviderService.createProviderShipment(prisma, shipment, {
      allowLiveCreate: true,
      force: true,
    });

    expect(updated.trackingNumber).toBe("39489180");
    expect(updated.externalShipmentId).toBe("39489180");
    expect(prisma.shipment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          trackingNumber: "39489180",
          externalShipmentId: "39489180",
          status: "turbo_sent",
        }),
      }),
    );
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          providerKey: "TURBO",
          trackingNumber: "39489180",
          turboTrackingNumber: "39489180",
          turboShipmentId: "39489180",
          turboShipmentStatus: "turbo_sent",
        }),
      }),
    );
  });
});
