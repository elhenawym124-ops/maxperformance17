// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ShippingStatusMapping from "../ShippingStatusMapping";

const mockApiGet = vi.fn();
const mockApiPut = vi.fn();
const mockApiDelete = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ar" } }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    info: (...args: unknown[]) => mockToastInfo(...args),
  },
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
    put: (...args: unknown[]) => mockApiPut(...args),
    delete: (...args: unknown[]) => mockApiDelete(...args),
  },
}));

const defaults = {
  DELIVERED: { orderStatus: "DELIVERED", paymentStatus: "COMPLETED" },
  RETURNED: { orderStatus: "RETURNED", paymentStatus: null },
};

const mappingPayload = {
  data: {
    success: true,
    data: {
      providers: [
        {
          providerKey: "MEGA",
          name: "Mega (ميجا)",
          carrierIds: ["carrier-mega"],
          accounts: [
            {
              id: "carrier-mega",
              name: "Mega Account 1",
              isActive: true,
              hasOverride: false,
              mapping: defaults,
              customized: false,
              updatedAt: null,
              updatedByName: null,
              history: [],
            },
            {
              id: "carrier-mega-2",
              name: "Mega Account 2",
              isActive: true,
              hasOverride: true,
              mapping: {
                DELIVERED: { orderStatus: "PROCESSING", paymentStatus: "REFUNDED" },
                RETURNED: { orderStatus: "RETURNED", paymentStatus: null },
              },
              customized: true,
              updatedAt: new Date().toISOString(),
              updatedByName: "مدير",
              history: [],
            },
          ],
          isActive: true,
          supported: true,
          statuses: [
            {
              key: "DELIVERED",
              labelAr: "تم التسليم",
              labelEn: "Delivered",
              defaultOrderStatus: "DELIVERED",
              defaultPaymentStatus: "COMPLETED",
            },
            {
              key: "RETURNED",
              labelAr: "مرتجع",
              labelEn: "Returned",
              defaultOrderStatus: "RETURNED",
              defaultPaymentStatus: null,
            },
          ],
          rawStatuses: [
            {
              key: "150",
              statusId: "150",
              bucket: "DELIVERED",
              labelAr: "عنوان خطأ",
              labelEn: "Wrong address",
            },
            {
              key: "4",
              statusId: "4",
              bucket: "DELIVERED",
              labelAr: "قيد التوصيل",
              labelEn: "Out for delivery",
            },
          ],
          mapping: defaults,
          rawMapping: {},
          defaults,
          customized: false,
          updatedAt: null,
          updatedByName: null,
          history: [],
        },
      ],
      paymentStatuses: [
        { value: "PENDING", labelAr: "قيد الانتظار", labelEn: "Pending" },
        { value: "COMPLETED", labelAr: "مكتمل", labelEn: "Completed" },
        { value: "REFUNDED", labelAr: "مسترد", labelEn: "Refunded" },
      ],
      canEdit: true,
    },
  },
};

const statusesPayload = {
  data: {
    success: true,
    data: [
      { code: "DELIVERED", name: "تم التسليم" },
      { code: "RETURNED", name: "مرتجع" },
      { code: "PROCESSING", name: "قيد التنفيذ" },
    ],
  },
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/settings/shipping-status-mapping"]}>
      <ShippingStatusMapping />
    </MemoryRouter>,
  );

describe("ShippingStatusMapping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockApiGet.mockImplementation((url: string) =>
      Promise.resolve(url === "/settings/shipping-status-mappings" ? mappingPayload : statusesPayload),
    );
    mockApiPut.mockImplementation((_url: string, body: { mapping: Record<string, unknown>; rawMapping?: unknown }) =>
      Promise.resolve({
        data: {
          success: true,
          data: {
            mapping: body.mapping,
            rawMapping: body.rawMapping || {},
            defaults,
            customized: true,
            updatedAt: new Date().toISOString(),
            updatedByName: "مدير",
            history: [],
            changed: true,
            changes: [],
          },
        },
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("maps order status and payment status independently for a selected carrier", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: /ربط حالات شركات الشحن/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Mega (ميجا)" })).toBeInTheDocument();

    const orderSelect = screen.getByLabelText("حالة الطلب لحالة تم التسليم");
    const paymentSelect = screen.getByLabelText("حالة الدفع لحالة تم التسليم");
    expect((orderSelect as HTMLSelectElement).value).toBe("DELIVERED");
    expect((paymentSelect as HTMLSelectElement).value).toBe("COMPLETED");

    fireEvent.change(orderSelect, { target: { value: "" } });
    fireEvent.change(paymentSelect, { target: { value: "REFUNDED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    await waitFor(() => {
      expect(mockApiPut).toHaveBeenCalledWith(
        "/settings/shipping-status-mappings/MEGA",
        expect.objectContaining({
          mapping: expect.objectContaining({
            DELIVERED: { orderStatus: null, paymentStatus: "REFUNDED" },
          }),
        }),
      );
    });
  });

  it("shows a retry state when loading fails and does not allow saving empty data", async () => {
    mockApiGet.mockRejectedValueOnce(new Error("network down"));
    renderPage();

    expect(await screen.findByText("تعذر تحميل ربط حالات شركات الشحن")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /حفظ جدول الحالات/ })).not.toBeInTheDocument();

    mockApiGet.mockImplementation((url: string) =>
      Promise.resolve(url === "/settings/shipping-status-mappings" ? mappingPayload : statusesPayload),
    );
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));

    expect(await screen.findByRole("button", { name: /حفظ جدول الحالات/ })).toBeInTheDocument();
  });

  it("disables the mapping controls while a save is in flight", async () => {
    let resolveSave: ((value: unknown) => void) | undefined;
    mockApiPut.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderPage();

    const orderSelect = await screen.findByLabelText("حالة الطلب لحالة تم التسليم");
    fireEvent.change(orderSelect, { target: { value: "RETURNED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    expect((await screen.findAllByText("جاري الحفظ...")).length).toBeGreaterThan(0);
    expect(orderSelect).toBeDisabled();
    expect(screen.getByLabelText("حالة الدفع لحالة تم التسليم")).toBeDisabled();

    resolveSave?.({
      data: {
        success: true,
        data: {
          mapping: { ...defaults, DELIVERED: { orderStatus: "RETURNED", paymentStatus: "COMPLETED" } },
          defaults,
          customized: true,
          updatedAt: new Date().toISOString(),
          updatedByName: "مدير",
          history: [],
          changed: true,
          changes: [],
        },
      },
    });
    await waitFor(() => expect(screen.queryAllByText("جاري الحفظ...")).toHaveLength(0));
  });

  it("renders a read-only view when the API reports no write permission", async () => {
    const data = mappingPayload.data.data as { canEdit?: boolean };
    data.canEdit = false;
    try {
      renderPage();
      expect(await screen.findByText(/وضع العرض فقط/)).toBeInTheDocument();
      expect(screen.getByLabelText("حالة الطلب لحالة تم التسليم")).toBeDisabled();
      expect(screen.getByLabelText("حالة الدفع لحالة تم التسليم")).toBeDisabled();
      expect(screen.getByRole("button", { name: /حفظ جدول الحالات/ })).toBeDisabled();
    } finally {
      data.canEdit = true;
    }
  });

  it("edits and saves a per-account override", async () => {
    renderPage();
    await screen.findByLabelText("حساب الشحن");

    fireEvent.change(screen.getByLabelText("حساب الشحن"), { target: { value: "carrier-mega-2" } });
    const orderSelect = screen.getByLabelText("حالة الطلب لحالة تم التسليم") as HTMLSelectElement;
    expect(orderSelect.value).toBe("PROCESSING");
    fireEvent.change(orderSelect, { target: { value: "RETURNED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    await waitFor(() => {
      expect(mockApiPut).toHaveBeenCalledWith(
        "/settings/shipping-status-mappings/MEGA",
        expect.objectContaining({
          shippingCompanyId: "carrier-mega-2",
          mapping: expect.objectContaining({
            DELIVERED: { orderStatus: "RETURNED", paymentStatus: "REFUNDED" },
          }),
        }),
      );
    });
  });

  it("propagates a provider save to accounts without an override", async () => {
    renderPage();
    await screen.findByLabelText("حساب الشحن");

    const providerOrderSelect = screen.getByLabelText("حالة الطلب لحالة تم التسليم") as HTMLSelectElement;
    fireEvent.change(providerOrderSelect, { target: { value: "RETURNED" } });
    fireEvent.change(screen.getByLabelText("حالة الطلب للحالة الخام عنوان خطأ"), { target: { value: "DELIVERED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    await waitFor(() => expect(mockApiPut).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/آخر تعديل: مدير/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("حساب الشحن"), { target: { value: "carrier-mega" } });

    await waitFor(() => {
      expect(
        (screen.getByLabelText("حالة الطلب لحالة تم التسليم") as HTMLSelectElement).value,
      ).toBe("RETURNED");
    });
    expect((screen.getByLabelText("حالة الطلب للحالة الخام عنوان خطأ") as HTMLSelectElement).value).toBe("DELIVERED");

    const paymentSelect = screen.getByLabelText("حالة الدفع لحالة تم التسليم");
    fireEvent.change(paymentSelect, { target: { value: "REFUNDED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    await waitFor(() => {
      expect(mockApiPut).toHaveBeenLastCalledWith(
        "/settings/shipping-status-mappings/MEGA",
        expect.objectContaining({
          shippingCompanyId: "carrier-mega",
          mapping: expect.objectContaining({
            DELIVERED: { orderStatus: "RETURNED", paymentStatus: "REFUNDED" },
          }),
        }),
      );
    });
  });

  it("removes an account override after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockApiDelete.mockResolvedValue({
      data: {
        success: true,
        data: {
          mapping: defaults,
          defaults,
          customized: false,
          updatedAt: null,
          updatedByName: null,
          history: [],
          changed: true,
        },
      },
    });
    renderPage();
    await screen.findByLabelText("حساب الشحن");
    fireEvent.change(screen.getByLabelText("حساب الشحن"), { target: { value: "carrier-mega-2" } });
    fireEvent.click(screen.getByRole("button", { name: "إلغاء تخصيص الحساب" }));

    await waitFor(() => {
      expect(mockApiDelete).toHaveBeenCalledWith(
        "/settings/shipping-status-mappings/MEGA/accounts/carrier-mega-2",
      );
    });
  });

  it("saves raw Mega status overrides above the coarse bucket mapping", async () => {
    renderPage();
    const rawOrder = await screen.findByLabelText("حالة الطلب للحالة الخام عنوان خطأ");
    expect((rawOrder as HTMLSelectElement).value).toBe("__inherit__");
    fireEvent.change(rawOrder, { target: { value: "RETURNED" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ جدول الحالات/ })[0]);

    await waitFor(() => {
      expect(mockApiPut).toHaveBeenCalledWith(
        "/settings/shipping-status-mappings/MEGA",
        expect.objectContaining({
          rawMapping: {
            "150": { orderStatus: "RETURNED", paymentStatus: "COMPLETED" },
          },
        }),
      );
    });
  });
});
