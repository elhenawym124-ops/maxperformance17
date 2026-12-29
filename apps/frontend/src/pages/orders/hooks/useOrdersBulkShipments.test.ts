import { renderHook, act } from "@testing-library/react";
import { useOrdersBulkShipments } from "./useOrdersBulkShipments";
import { apiClient } from "../../../services/apiClient";

jest.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const CARRIERS = [
  { id: "carrier-turbo", providerKey: "TURBO" },
  { id: "carrier-qp", providerKey: "QP_EXPRESS" },
  { id: "carrier-bosta", providerKey: "BOSTA" },
  { id: "carrier-mega", providerKey: "MEGA" },
];

describe("useOrdersBulkShipments", () => {
  const mockFetchOrders = jest.fn();
  const mockSetSelectedOrders = jest.fn();
  const mockSetBulkProcessing = jest.fn();
  const mockGetApiErrorMessage = jest.fn((_err, fallback) => fallback);
  const mockT = jest.fn((key, options) => options?.defaultValue || key);

  beforeEach(() => {
    jest.clearAllMocks();
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { success: true, data: CARRIERS },
    });
    (apiClient.post as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          success: 2,
          failed: 0,
          skipped: 0,
          results: { success: [], failed: [], skipped: [] },
        },
      },
    });
    jest.spyOn(window, "confirm").mockImplementation(() => true);
    jest.spyOn(window, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const defaultProps = {
    selectedOrders: ["ord-1", "ord-2"],
    setSelectedOrders: mockSetSelectedOrders,
    fetchOrders: mockFetchOrders,
    setBulkProcessing: mockSetBulkProcessing,
    getApiErrorMessage: mockGetApiErrorMessage,
    t: mockT as any,
  };

  const expectUnifiedDispatch = async (
    handler: "handleBulkCreateTurboShipments" | "handleBulkCreateQpExpressShipments" | "handleBulkCreateBostaShipments" | "handleBulkCreateMegaShipments",
    shippingCompanyId: string,
  ) => {
    const { result } = renderHook(() => useOrdersBulkShipments(defaultProps));

    await act(async () => {
      await result.current[handler]();
    });

    expect(apiClient.get).toHaveBeenCalledWith("/shipping-companies/active-carriers", {
      params: { includeAllAccounts: "true" },
    });
    expect(apiClient.post).toHaveBeenCalledWith("/shipments/bulk-dispatch", {
      orderIds: ["ord-1", "ord-2"],
      shippingCompanyId,
    }, { timeout: 300000 });
    expect(mockSetSelectedOrders).toHaveBeenCalledWith([]);
    expect(mockFetchOrders).toHaveBeenCalled();
  };

  it("dispatches selected orders to Turbo through the unified bulk-dispatch endpoint", async () => {
    await expectUnifiedDispatch("handleBulkCreateTurboShipments", "carrier-turbo");
  });

  it("dispatches selected orders to QP Express through the unified bulk-dispatch endpoint", async () => {
    await expectUnifiedDispatch("handleBulkCreateQpExpressShipments", "carrier-qp");
  });

  it("dispatches selected orders to Bosta through the unified bulk-dispatch endpoint", async () => {
    await expectUnifiedDispatch("handleBulkCreateBostaShipments", "carrier-bosta");
  });

  it("dispatches selected orders to Mega through the unified bulk-dispatch endpoint", async () => {
    await expectUnifiedDispatch("handleBulkCreateMegaShipments", "carrier-mega");
  });

  it("does not proceed if user cancels confirmation", async () => {
    jest.spyOn(window, "confirm").mockReturnValue(false);

    const { result } = renderHook(() => useOrdersBulkShipments(defaultProps));

    await act(async () => {
      await result.current.handleBulkCreateTurboShipments();
    });

    expect(apiClient.get).not.toHaveBeenCalled();
    expect(apiClient.post).not.toHaveBeenCalled();
    expect(mockSetSelectedOrders).not.toHaveBeenCalled();
  });

  it("warns instead of dispatching when the selected carrier is not active", async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { success: true, data: [{ id: "carrier-mega", providerKey: "MEGA" }] },
    });

    const { result } = renderHook(() => useOrdersBulkShipments(defaultProps));

    await act(async () => {
      await result.current.handleBulkCreateTurboShipments();
    });

    expect(apiClient.post).not.toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining("غير مفعّلة"));
  });
});
