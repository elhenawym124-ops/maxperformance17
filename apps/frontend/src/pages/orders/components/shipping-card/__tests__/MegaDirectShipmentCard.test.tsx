// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const get = vi.fn();
vi.mock("../../../../../services/apiClient", () => ({ apiClient: { get: (...args: unknown[]) => get(...args) } }));
vi.mock("../../../../../hooks/useCurrency", () => ({
  useCurrency: () => ({ formatPrice: (amount: number) => `${amount} EGP` }),
}));

import { MegaDirectShipmentCard } from "../MegaDirectShipmentCard";
import { ShippingDeliveryTelemetry } from "../ShippingDeliveryTelemetry";

afterEach(() => cleanup());

describe("MegaDirectShipmentCard", () => {
  beforeEach(() => get.mockReset());

  it("shows the sector, the collectable amount (not the order total) and Mega's cost", async () => {
    get.mockResolvedValue({
      data: {
        success: true,
        data: {
          sectorId: 22,
          sectorName: "الهرم",
          governorate: "الجيزة",
          keyword: null,
          source: "address",
          deliveryCost: { delivery: 65, replace: 30 },
          codAmount: 450,
          error: null,
        },
      },
    });
    const onSend = vi.fn();
    render(<MegaDirectShipmentCard orderId="ORD-1" orderTotal={600} loading={false} onMegaDirectShipment={onSend} />);

    await waitFor(() => expect(screen.getByText("الهرم — الجيزة")).toBeInTheDocument());
    expect(get.mock.calls[0][0]).toBe("/mega/orders/ORD-1/preview");
    expect(screen.getByText("450 EGP")).toBeInTheDocument();
    expect(screen.queryByText("600 EGP")).not.toBeInTheDocument();
    expect(screen.getByText("65 EGP")).toBeInTheDocument();
    expect(screen.queryByText("قطاع افتراضي")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("إرسال وتوليد البوليصة"));
    expect(onSend).toHaveBeenCalled();
  });

  it("flags the fallback sector and surfaces resolution errors", async () => {
    get.mockResolvedValueOnce({
      data: { success: true, data: { sectorId: 11, sectorName: "مدينة نصر", governorate: "القاهرة", source: "default", deliveryCost: null, codAmount: 0, error: null } },
    });
    render(<MegaDirectShipmentCard orderId="ORD-2" orderTotal={0} loading={false} onMegaDirectShipment={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("قطاع افتراضي")).toBeInTheDocument());
    cleanup();

    get.mockRejectedValueOnce({ response: { status: 400, data: { error: "بيانات الربط الخاصة بميجا غير مكتملة." } } });
    render(<MegaDirectShipmentCard orderId="ORD-3" orderTotal={100} loading={false} onMegaDirectShipment={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("غير مكتملة"));
    // Unknown collectable amount: never show the order total in its place.
    expect(screen.queryByText("100 EGP")).not.toBeInTheDocument();
    cleanup();

    get.mockRejectedValueOnce({ response: { status: 404, data: { error: "Not Found" } } });
    render(<MegaDirectShipmentCard orderId="ORD-4" orderTotal={100} loading={false} onMegaDirectShipment={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("تعذر جلب معاينة ميجا"));
    expect(screen.queryByText("Not Found")).not.toBeInTheDocument();
  });

  it("shows the exchange pill and the replacement cost for an exchange order", async () => {
    get.mockResolvedValue({
      data: {
        success: true,
        data: {
          sectorId: 22,
          sectorName: "الهرم",
          governorate: "الجيزة",
          source: "address",
          deliveryCost: { delivery: 65, replace: 30 },
          isExchange: true,
          codAmount: 450,
          error: null,
        },
      },
    });
    render(<MegaDirectShipmentCard orderId="ORD-5" orderTotal={600} loading={false} onMegaDirectShipment={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("استبدال")).toBeInTheDocument());
    expect(screen.getByText("30 EGP")).toBeInTheDocument();
    expect(screen.queryByText("65 EGP")).not.toBeInTheDocument();
  });

  it("never falls back to the normal delivery cost when an exchange has no replacement cost", async () => {
    get.mockResolvedValue({
      data: {
        success: true,
        data: {
          sectorId: 22,
          sectorName: "الهرم",
          governorate: "الجيزة",
          source: "address",
          deliveryCost: { delivery: 65, replace: null },
          isExchange: true,
          codAmount: 450,
          error: null,
        },
      },
    });
    render(<MegaDirectShipmentCard orderId="ORD-6" orderTotal={600} loading={false} onMegaDirectShipment={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("استبدال")).toBeInTheDocument());
    expect(screen.queryByText("65 EGP")).not.toBeInTheDocument();
    expect(screen.queryByText("30 EGP")).not.toBeInTheDocument();
  });

  it("has no exchange pill and keeps the normal delivery cost for a normal order", async () => {
    get.mockResolvedValue({
      data: {
        success: true,
        data: {
          sectorId: 22,
          sectorName: "الهرم",
          governorate: "الجيزة",
          source: "address",
          deliveryCost: { delivery: 65, replace: 30 },
          isExchange: false,
          codAmount: 450,
          error: null,
        },
      },
    });
    render(<MegaDirectShipmentCard orderId="ORD-7" orderTotal={600} loading={false} onMegaDirectShipment={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("65 EGP")).toBeInTheDocument());
    expect(screen.queryByText("استبدال")).not.toBeInTheDocument();
    expect(screen.queryByText("30 EGP")).not.toBeInTheDocument();
  });
});

describe("ShippingDeliveryTelemetry Mega images", () => {
  it("renders the stored status photos as links", () => {
    render(
      <ShippingDeliveryTelemetry
        order={{}}
        shipmentMeta={{}}
        liveStatus={{ source: "mega", images: [{ url: "/uploads/shipping-proof/c1/WY1-abc.png", statusId: "5" }] }}
      />,
    );
    const gallery = screen.getByTestId("mega-proof-images");
    expect(gallery.querySelectorAll("img")).toHaveLength(1);
    expect(gallery.querySelector("a")?.getAttribute("href")).toContain("/uploads/shipping-proof/c1/WY1-abc.png");
  });
});
