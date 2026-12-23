// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TurboStatusMapping from "../TurboStatusMapping";

const mockApiGet = vi.fn();
const mockApiPut = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockI18nToastError = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ar" } }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("../../../utils/i18n-toast", () => ({
  tToast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockI18nToastError(...args),
  },
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
    put: (...args: unknown[]) => mockApiPut(...args),
  },
}));

const mappingResponse = {
  data: {
    success: true,
    data: {
      mapping: {
        delivered: { orderStatus: "DELIVERED" },
        cancelled: { orderStatus: null },
      },
    },
  },
};

const statusesResponse = {
  data: {
    success: true,
    data: [
      { code: "DELIVERED", name: "تم التسليم" },
      { code: "PROCESSING", name: "قيد التنفيذ" },
      { code: "CANCELLED", name: "ملغي" },
    ],
  },
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/settings/turbo/status-mapping"]}>
      <TurboStatusMapping />
    </MemoryRouter>,
  );

describe("TurboStatusMapping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockApiGet.mockImplementation((url: string) =>
      Promise.resolve(url === "/settings/turbo-status-mapping" ? mappingResponse : statusesResponse),
    );
    mockApiPut.mockResolvedValue({ data: { success: true, data: { mapping: {} } } });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("labels the empty choice as leaving the order status unchanged and saves null", async () => {
    renderPage();

    expect(await screen.findByText(/ربط حالات Turbo Express بحالات النظام/)).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: /لا تغيّر حالة الطلب/ }).length).toBeGreaterThan(0);

    const deliveredSelect = screen
      .getAllByRole("combobox")
      .find((element) => (element as HTMLSelectElement).value === "DELIVERED");
    expect(deliveredSelect).toBeTruthy();

    fireEvent.change(deliveredSelect as HTMLSelectElement, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /حفظ جدول الحالات/ }));

    await waitFor(() => {
      expect(mockApiPut).toHaveBeenCalledWith(
        "/settings/turbo-status-mapping",
        expect.objectContaining({
          mapping: expect.objectContaining({
            delivered: { orderStatus: null },
          }),
        }),
      );
    });
  });

  it("shows a retry state when loading fails and does not allow saving empty data", async () => {
    mockApiGet.mockRejectedValueOnce(new Error("network down"));
    renderPage();

    expect(await screen.findByText("تعذر تحميل جدول ربط الحالات")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /حفظ جدول الحالات/ })).not.toBeInTheDocument();

    mockApiGet.mockImplementation((url: string) =>
      Promise.resolve(url === "/settings/turbo-status-mapping" ? mappingResponse : statusesResponse),
    );
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));

    expect(await screen.findByRole("button", { name: /حفظ جدول الحالات/ })).toBeInTheDocument();
  });
});
