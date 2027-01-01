import { renderHook, act } from "@testing-library/react";
import { apiClient } from "../../../../services/apiClient";
import { usePreparationInvoicePrinting } from "../usePreparationInvoicePrinting";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock("../helpers", () => ({ getApiErrorMessage: () => "" }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));
jest.mock("../../../../services/apiClient", () => ({
  apiClient: { post: jest.fn().mockResolvedValue({ data: { success: false } }) },
}));

it("bulk print sends batch: true", async () => {
  const { result } = renderHook(() =>
    usePreparationInvoicePrinting({ selectedOrders: ["o1", "o2"], navigate: jest.fn(), user: null }),
  );
  await act(async () => {
    await result.current.handlePrintInvoices();
  });
  expect(apiClient.post).toHaveBeenCalledWith("/order-invoices/bulk-generate", {
    orderIds: ["o1", "o2"],
    batch: true,
  });
});
