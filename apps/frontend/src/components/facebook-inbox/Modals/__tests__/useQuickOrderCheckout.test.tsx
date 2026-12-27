// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { apiGet, submitMock } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  submitMock: vi.fn(),
}));

vi.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => apiGet(...args),
    post: vi.fn(),
  },
}));

vi.mock("../quick-order-modal/quickOrderSubmitService", () => ({
  submitQuickOrder: (...args: unknown[]) => submitMock(...args),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { useQuickOrderCheckout } from "../quick-order-modal/useQuickOrderCheckout";

const baseProps = {
  isOpen: true,
  convId: "conv-1",
  convCustomerId: "cust-1",
  convPlatform: "facebook",
  cartItems: [
    {
      productId: "p1",
      name: "منتج",
      price: 100,
      originalPrice: 100,
      quantity: 1,
      image: "",
      stock: 5,
    },
  ],
  phone: "01012345678",
  customerName: "عميل",
  address: "شارع 9",
  city: "القاهرة",
  area: "",
  notes: "",
  customerBlock: null,
  allowBlockedCustomerOverride: false,
  canOverrideBlockedCustomer: false,
  eligiblePreviousOrders: [],
  exchangeReturnPolicy: null,
  selectedPreviousOrder: "",
};

const zone = (price: number, governorate: string, zoneId = "zone-1") => ({
  data: {
    success: true,
    data: {
      zoneId,
      price,
      deliveryTime: "2-3 أيام",
      governorate,
    },
  },
});

const advanceDebounce = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  await act(async () => {
    await Promise.resolve();
  });
};

describe("useQuickOrderCheckout shipping", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiGet.mockReset();
    submitMock.mockReset();
    submitMock.mockResolvedValue({ id: "order-1" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fills shipping input and cost from the zone price", async () => {
    apiGet.mockResolvedValue(zone(50, "القاهرة"));
    const { result } = renderHook(() => useQuickOrderCheckout(baseProps));

    expect(result.current.loadingShipping).toBe(true);
    await advanceDebounce();

    expect(apiGet).toHaveBeenCalledWith(
      "/shipping-zones/find-price?governorate=%D8%A7%D9%84%D9%82%D8%A7%D9%87%D8%B1%D8%A9",
    );
    expect(result.current.shippingInfo?.price).toBe(50);
    expect(result.current.shippingInput).toBe("50");
    expect(result.current.shippingCost).toBe(50);
    expect(result.current.loadingShipping).toBe(false);
  });

  it("manual value wins and is included in grandTotal", async () => {
    apiGet.mockResolvedValue(zone(50, "القاهرة"));
    const { result } = renderHook(() => useQuickOrderCheckout(baseProps));
    await advanceDebounce();

    act(() => {
      result.current.setManualShipping("75");
    });

    expect(result.current.manualShipping).toBe("75");
    expect(result.current.shippingInput).toBe("75");
    expect(result.current.shippingCost).toBe(75);
    expect(result.current.grandTotal).toBe(175);
  });

  it("changing city drops the manual value", async () => {
    apiGet.mockResolvedValue(zone(50, "القاهرة"));
    const { result, rerender } = renderHook(
      (props) => useQuickOrderCheckout(props),
      { initialProps: baseProps },
    );
    await advanceDebounce();

    act(() => {
      result.current.setManualShipping("75");
    });
    expect(result.current.manualShipping).toBe("75");

    rerender({ ...baseProps, city: "الجيزة" });
    expect(result.current.manualShipping).toBeNull();
  });

  it("changing only area keeps the manual value", async () => {
    apiGet.mockResolvedValue(zone(50, "القاهرة"));
    const { result, rerender } = renderHook(
      (props) => useQuickOrderCheckout(props),
      { initialProps: baseProps },
    );
    await advanceDebounce();

    act(() => {
      result.current.setManualShipping("75");
    });

    rerender({ ...baseProps, area: "المعادي" });
    expect(result.current.manualShipping).toBe("75");
    await advanceDebounce();
    expect(apiGet).toHaveBeenLastCalledWith(
      "/shipping-zones/find-price?governorate=%D8%A7%D9%84%D9%82%D8%A7%D9%87%D8%B1%D8%A9&city=%D8%A7%D9%84%D9%85%D8%B9%D8%A7%D8%AF%D9%8A",
    );
  });

  it("ignores a stale response after city changes", async () => {
    let resolveFirst!: (value: unknown) => void;
    let resolveSecond!: (value: unknown) => void;
    apiGet
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const { result, rerender } = renderHook(
      (props) => useQuickOrderCheckout(props),
      { initialProps: baseProps },
    );
    await advanceDebounce();
    expect(apiGet).toHaveBeenCalledTimes(1);

    rerender({ ...baseProps, city: "الجيزة" });
    await advanceDebounce();
    expect(apiGet).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveSecond(zone(80, "الجيزة", "zone-2"));
      await Promise.resolve();
    });
    expect(result.current.shippingInfo?.price).toBe(80);

    await act(async () => {
      resolveFirst(zone(50, "القاهرة", "zone-1"));
      await Promise.resolve();
    });
    expect(result.current.shippingInfo?.price).toBe(80);
    expect(result.current.shippingInfo?.governorate).toBe("الجيزة");
  });

  it("submits a typed 0 as shippingCost 0 with shippingCostManual true", async () => {
    apiGet.mockResolvedValue(zone(50, "القاهرة"));
    const { result } = renderHook(() => useQuickOrderCheckout(baseProps));
    await advanceDebounce();

    act(() => {
      result.current.setManualShipping("0");
    });
    expect(result.current.shippingCost).toBe(0);

    await act(async () => {
      await result.current.handleCreateOrder();
    });

    expect(submitMock).toHaveBeenCalledTimes(1);
    const params = submitMock.mock.calls[0][0] as {
      shippingCost: number;
      shippingCostManual: boolean;
    };
    expect(params.shippingCost).toBe(0);
    expect(params.shippingCostManual).toBe(true);
  });
});
