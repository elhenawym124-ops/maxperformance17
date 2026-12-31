/* @vitest-environment jsdom */

import React from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SidebarSettings from "../SidebarSettings";
import { apiClient } from "../../../services/apiClient";
import { toast } from "sonner";

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../../contexts/SidebarSettingsContext", () => ({
  useSidebarSettings: () => ({
    refreshSettings: vi.fn(),
    userLayout: null,
    setUserLayout: vi.fn(),
  }),
}));

describe("SidebarSettings Page (Unified Single-List UX)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (apiClient.get as any).mockResolvedValue({
      data: {
        success: true,
        data: {
          settings: [
            { key: "dashboard", order: 0, visible: true, labelAr: "لوحة التحكم", labelEn: "Dashboard" },
            { key: "inbox", order: 1, visible: true, labelAr: "صندوق المحادثات", labelEn: "Inbox" },
            { key: "orders", order: 2, visible: true, labelAr: "الطلبات", labelEn: "Orders" },
          ],
        },
      },
    });
    (apiClient.put as any).mockResolvedValue({
      data: {
        success: true,
        message: "تم حفظ إعدادات القائمة الجانبية بنجاح",
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders unified control list, layout picker without horizontal, and live preview", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    expect(screen.getByText("المعاينة المباشرة")).toBeTruthy();
    expect(screen.getByText("MaxP Menu")).toBeTruthy();
    expect(screen.getByText(/Polaris/i)).toBeTruthy();
    expect(screen.getByText(/Launchpad|لوحة التطبيقات/i)).toBeTruthy();
    expect(screen.queryByText(/horizontal/i)).toBeNull();
  });

  it("moves an item up and down using keyboard fallback buttons", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    const downButtons = screen.getAllByRole("button", { name: "تحريك لأسفل" });
    expect(downButtons.length).toBeGreaterThan(0);

    fireEvent.click(downButtons[0]!);

    const moveUpButtons = screen.getAllByRole("button", { name: "تحريك لأعلى" });
    fireEvent.click(moveUpButtons[1]!);
  });

  it("toggles item visibility and prevents hiding locked items", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    const lockedBadges = screen.getAllByText("محمي");
    expect(lockedBadges.length).toBeGreaterThanOrEqual(2);

    const visibleButtons = screen.getAllByRole("button", { name: "ظاهر" });
    expect(visibleButtons.length).toBeGreaterThan(0);

    fireEvent.click(visibleButtons[0]!);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "مخفي" })).toBeTruthy();
    });
  });

  it("renames an item inline in Arabic/English and resets to default", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    // Open inline rename editor for Orders
    const editBtn = screen.getByRole("button", { name: "تعديل اسم الطلبات" });
    fireEvent.click(editBtn);

    const arInput = screen.getByPlaceholderText("الطلبات");
    fireEvent.change(arInput, { target: { value: "طلبات المتجر" } });
    expect(arInput).toHaveProperty("value", "طلبات المتجر");

    // Live preview reflects updated name
    expect(screen.getAllByText("طلبات المتجر").length).toBeGreaterThan(0);

    // Reset item label
    fireEvent.click(screen.getByRole("button", { name: /استعادة الاسم الافتراضي/i }));
    expect(arInput).toHaveProperty("value", "الطلبات");
  });

  it("filters items by search query and includes vertical sections like dental-lab & education", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    expect(screen.getByText("education")).toBeTruthy();
    expect(screen.getByText("dental-lab")).toBeTruthy();

    const searchInput = screen.getByLabelText("بحث في عناصر القائمة");
    fireEvent.change(searchInput, { target: { value: "dental-lab" } });

    expect(screen.getByText("dental-lab")).toBeTruthy();
    expect(screen.queryByText("education")).toBeNull();
  });

  it("calls PUT /settings/sidebar with expected payload on save and toasts success", async () => {
    render(<SidebarSettings />);

    await waitFor(() => {
      expect(screen.getByText("إعدادات القائمة الجانبية")).toBeTruthy();
    });

    const saveButton = screen.getByRole("button", { name: /حفظ التغييرات/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(apiClient.put).toHaveBeenCalledWith(
        "/settings/sidebar",
        expect.arrayContaining([
          expect.objectContaining({
            key: "dashboard",
            order: 0,
            visible: true,
          }),
        ]),
      );
      expect(toast.success).toHaveBeenCalledWith("تم حفظ إعدادات القائمة الجانبية بنجاح");
    });
  });
});
