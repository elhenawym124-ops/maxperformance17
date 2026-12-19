import { getOrderCarrierLabel, getSuggestedCarrierLabel } from "./carrierDisplay";

describe("getOrderCarrierLabel", () => {
  it("prefers the order's configured shipping company name", () => {
    expect(
      getOrderCarrierLabel({
        shippingCompany: { name: "Mega (ميجا)", providerKey: "MEGA" },
        shipments: [],
      }),
    ).toBe("Mega (ميجا)");
  });

  it("uses the active non-cancelled shipment when order-level company is absent", () => {
    expect(
      getOrderCarrierLabel({
        shippingCompany: null,
        shipments: [
          { status: "CANCELLED", carrierType: "BOSTA", shippingCompany: { name: "Bosta" } },
          { status: "CREATED", carrierType: "QP_EXPRESS", shippingCompany: { name: "QP Express" } },
        ],
      }),
    ).toBe("QP Express");
  });

  it("falls back to provider labels from carrierType or metadata", () => {
    expect(getOrderCarrierLabel({ carrierType: "TURBO" })).toBe("Turbo");
    expect(getOrderCarrierLabel({ metadata: { shippingCarrier: "MEGA" } })).toBe("Mega");
  });

  it("returns null for unassigned orders", () => {
    expect(getOrderCarrierLabel({})).toBeNull();
    expect(getOrderCarrierLabel(null)).toBeNull();
  });
});

describe("getSuggestedCarrierLabel", () => {
  it("returns the proposed carrier name or derives it from the provider key", () => {
    expect(
      getSuggestedCarrierLabel({
        suggestedCarrierName: "QP Express",
        suggestedCarrierProviderKey: "QP_EXPRESS",
      }),
    ).toBe("QP Express");
    expect(getSuggestedCarrierLabel({ suggestedCarrierProviderKey: "MEGA" })).toBe("Mega");
  });

  it("returns null when no suggestion was attached", () => {
    expect(getSuggestedCarrierLabel({})).toBeNull();
    expect(getSuggestedCarrierLabel(null)).toBeNull();
  });
});
