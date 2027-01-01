// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import UnifiedShippingCard from "../../UnifiedShippingCard";
import { isDeliveredShipmentStatus } from "../shippingStatusLabels";
import { useShipmentDetection } from "../useShipmentDetection";

vi.mock("../../../../../hooks/useCurrency", () => ({ useCurrency: () => ({ currency: "EGP" }) }));
vi.mock("../../../../../services/apiClient", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: { success: true, data: [] } }), post: vi.fn() },
}));
afterEach(cleanup);

const order = (shipment: object, more: object = {}) => ({ id: "o", orderNumber: "ORD-1", total: 649, shipments: [shipment], ...more });

describe("shipment sent by hand", () => {
  it("shows as saved when it has no waybill number, with the courier and without the form", () => {
    render(<UnifiedShippingCard order={order({ id: "s", carrierType: "MANUAL", status: "PENDING", trackingNumber: null, metadata: JSON.stringify({ notes: "المندوب أحمد" }) })} />);
    expect(screen.getByTestId("manual-shipment-summary")).toHaveTextContent("المندوب أحمد");
    expect(screen.getByTestId("shipment-status-badge")).toBeInTheDocument();
    expect(screen.queryByText("حفظ بيانات الشحن اليدوي")).not.toBeInTheDocument();
  });

  it("names the courier when it has a waybill number too", () => {
    render(<UnifiedShippingCard order={order({ id: "s", carrierType: "MANUAL", status: "PENDING", trackingNumber: "A-1", metadata: JSON.stringify({ notes: "المندوب أحمد" }) })} />);
    expect(screen.getByText("A-1")).toBeInTheDocument();
    expect(screen.getByText("شحن يدوي")).toBeInTheDocument();
    expect(screen.getByText("المندوب أحمد")).toBeInTheDocument();
  });

  it("opens the order for shipping again once cancelled", () => {
    const { result } = renderHook(() => useShipmentDetection(order({ id: "s", carrierType: "MANUAL", status: "CANCELLED", trackingNumber: "A-1" }, { trackingNumber: "A-1" })));
    expect(result.current.existingTracking).toBeNull();
    expect(result.current.isManualWithoutNumber).toBe(false);
  });

  it("leaves carrier shipments as they were", () => {
    const failed = renderHook(() => useShipmentDetection(order({ id: "s", carrierType: "TURBO", status: "PENDING", trackingNumber: null })));
    expect(failed.result.current.isManualWithoutNumber).toBe(false);
    const cancelled = renderHook(() => useShipmentDetection(order({ id: "s", carrierType: "BOSTA", status: "CANCELLED", trackingNumber: "B-1" })));
    expect(cancelled.result.current.existingTracking).toBe("B-1");
  });
});

describe("isDeliveredShipmentStatus", () => {
  it.each(["DELIVERED", "delivered", "PARTIALLY_DELIVERED", "تم التسليم", "تم تسليم الشحنة للعميل"])("%s is delivered", (s) => expect(isDeliveredShipmentStatus(s)).toBe(true));
  it.each(["OUT_FOR_DELIVERY", "out for delivery", "FAILED_DELIVERY", "خرج للتسليم", "خارج للتوصيل", "فشل التسليم", "PENDING", null])("%s is not", (s) => expect(isDeliveredShipmentStatus(s)).toBe(false));
});
