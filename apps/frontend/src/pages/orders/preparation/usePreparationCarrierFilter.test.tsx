import { renderHook, waitFor } from "@testing-library/react";
import { apiClient } from "../../../services/apiClient";
import { usePreparationCarrierFilter } from "./usePreparationCarrierFilter";

jest.mock("../../../services/apiClient", () => ({
  apiClient: { get: jest.fn() },
}));

const STORAGE_KEY = "preparation:queue:carrier-filter:v1";

describe("usePreparationCarrierFilter", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
  });

  it("requests active carriers and hides inactive ones even if returned", async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: [
          { id: "active-1", name: "Mega", isActive: true },
          { id: "inactive-1", name: "Bosta", isActive: false },
          { id: "legacy-active", name: "QP Express" },
        ],
      },
    });

    const { result } = renderHook(() => usePreparationCarrierFilter());
    await waitFor(() => expect(result.current.carriersLoading).toBe(false));

    expect(apiClient.get).toHaveBeenCalledWith("/shipping-companies", {
      params: { all: "true", includeAllAccounts: "true", status: "active" },
    });
    expect(result.current.carrierOptions.map((option) => option.id)).toEqual([
      "active-1",
      "legacy-active",
    ]);
  });

  it("clears a previously stored filter that points to an inactive carrier", async () => {
    window.localStorage.setItem(STORAGE_KEY, "inactive-1");
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: [{ id: "active-1", name: "Mega", isActive: true }],
      },
    });

    const { result } = renderHook(() => usePreparationCarrierFilter());
    await waitFor(() => expect(result.current.carriersLoading).toBe(false));

    expect(result.current.carrierFilter).toBe("");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeFalsy();
  });
});
