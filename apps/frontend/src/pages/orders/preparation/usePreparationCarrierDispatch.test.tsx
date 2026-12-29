import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { usePreparationCarrierDispatch } from "./usePreparationCarrierDispatch";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock("../../../services/apiClient", () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
jest.mock("./helpers", () => ({ getApiErrorMessage: () => "" }));

const turbo = { id: "turbo-1", name: "Turbo", providerKey: "TURBO" };
const bosta = { id: "bosta-1", name: "Bosta", providerKey: "BOSTA" };

const shipment = (over = {}) => ({
  shippingCompanyId: "turbo-1",
  carrierType: "TURBO",
  status: "CREATED",
  trackingNumber: "T-1",
  externalShipmentId: null,
  ...over,
});

const orders: Record<string, { shipments: unknown[]; turboTrackingNumber?: string }> = {
  BOOKED: { shipments: [shipment()] },
  BOOKED_NO_COMPANY: { shipments: [shipment({ shippingCompanyId: null })] },
  NEW: { shipments: [] },
  FAILED_ATTEMPT: { shipments: [shipment({ status: "PENDING", trackingNumber: null })] },
  CANCELLED_WAYBILL: { shipments: [shipment({ status: "CANCELLED" })] },
  OTHER_ACCOUNT: { shipments: [shipment({ shippingCompanyId: "turbo-2" })] },
  ON_BOSTA: { shipments: [shipment({ shippingCompanyId: "bosta-1", carrierType: "BOSTA" })] },
  TURBO_ON_ORDER_ONLY: { shipments: [], turboTrackingNumber: "T-9" },
};

const getOrderByNumber = (n: string) => (orders[n] as any) || null;

const setup = async (selectedOrders: string[]) => {
  const props = {
    selectedOrders,
    activeStage: "ALL",
    getOrderByNumber,
    fetchAll: jest.fn(),
    clearBulkControls: jest.fn(),
  };
  const view = renderHook(() => usePreparationCarrierDispatch(props));
  await waitFor(() => expect(view.result.current.activeCarriers.length).toBe(3));
  const carrier = (id: string) => view.result.current.activeCarriers.find((c) => c.id === id)!;
  return { ...view, carrier };
};

describe("usePreparationCarrierDispatch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (apiClient.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [turbo, bosta] } });
    (apiClient.post as jest.Mock).mockResolvedValue({
      data: { success: true, data: { success: 1, failed: 0, skipped: 0, results: {} } },
    });
  });

  it("sends only orders without a waybill", async () => {
    const { result, carrier } = await setup([...Object.keys(orders), "NOT_LOADED"]);
    expect(carrier("turbo-1").bookedOrders).toEqual(["BOOKED", "BOOKED_NO_COMPANY", "TURBO_ON_ORDER_ONLY"]);
    expect(carrier("turbo-1").switchableOrders).toEqual(["OTHER_ACCOUNT", "ON_BOSTA"]);

    await act(async () => result.current.handleDispatchToCarrier(carrier("turbo-1")));

    expect(apiClient.post).toHaveBeenCalledWith("/shipments/bulk-dispatch", {
      orderIds: ["NEW", "FAILED_ATTEMPT", "CANCELLED_WAYBILL", "NOT_LOADED"],
      shippingCompanyId: "turbo-1",
      allowSwitch: false,
    }, { timeout: 300000 });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("adds orders booked with another carrier only when switching is requested", async () => {
    const { result, carrier } = await setup(["BOOKED", "TURBO_ON_ORDER_ONLY", "NEW"]);

    await act(async () => result.current.handleDispatchToCarrier(carrier("bosta-1"), true));

    expect(apiClient.post).toHaveBeenCalledWith("/shipments/bulk-dispatch", {
      orderIds: ["BOOKED", "NEW"],
      shippingCompanyId: "bosta-1",
      allowSwitch: true,
    }, { timeout: 300000 });
  });

  it("never moves booked orders through auto distribution", async () => {
    const { carrier } = await setup(["BOOKED", "ON_BOSTA", "NEW"]);
    expect(carrier("AUTO")).toMatchObject({ bookedOrders: ["BOOKED", "ON_BOSTA"], switchableOrders: [] });
  });

  it("sends nothing when every selected order is already booked", async () => {
    const { result, carrier } = await setup(["BOOKED", "ON_BOSTA"]);
    await act(async () => result.current.handleDispatchToCarrier(carrier("turbo-1")));
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});
