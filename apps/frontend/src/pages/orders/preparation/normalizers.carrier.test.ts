import { normalizeSimpleOrder } from "./normalizers";

describe("preparation normalizer — carrier display fields", () => {
  it("derives the active carrier from the latest non-cancelled shipment", () => {
    const order = normalizeSimpleOrder({
      id: "order-1",
      orderNumber: "1001",
      status: "CONFIRMED",
      shipments: [
        {
          id: "old",
          status: "CANCELLED",
          carrierType: "TURBO",
          shippingCompanyId: "turbo-1",
          shippingCompanyName: "Turbo",
          trackingNumber: "T-OLD",
        },
        {
          id: "active",
          status: "CREATED",
          carrierType: "QP_EXPRESS",
          shippingCompanyId: "qp-1",
          shippingCompanyName: "QP Express",
          trackingNumber: "QP-7710",
        },
      ],
    });

    expect(order.carrierCompanyId).toBe("qp-1");
    expect(order.carrierName).toBe("QP Express");
    expect(order.carrierProviderKey).toBe("QP_EXPRESS");
    expect(order.carrierTrackingNumber).toBe("QP-7710");
    expect(order.carrierShipmentStatus).toBe("CREATED");
  });

  it("keeps orders without any shipping company unassigned", () => {
    const order = normalizeSimpleOrder({
      id: "order-2",
      orderNumber: "1002",
      status: "PENDING",
    });

    expect(order.carrierCompanyId).toBeNull();
    expect(order.carrierName).toBeNull();
    expect(order.carrierProviderKey).toBeNull();
    expect(order.carrierTrackingNumber).toBeNull();
  });

  it("falls back to the order's carrier fields when shipments are absent", () => {
    const order = normalizeSimpleOrder({
      id: "order-3",
      orderNumber: "1003",
      status: "CONFIRMED",
      carrierName: "Bosta",
      carrierProviderKey: "BOSTA",
      carrierTrackingNumber: "B-9312",
    });

    expect(order.carrierName).toBe("Bosta");
    expect(order.carrierProviderKey).toBe("BOSTA");
    expect(order.carrierTrackingNumber).toBe("B-9312");
  });
});
