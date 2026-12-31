/* @vitest-environment jsdom */

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import OrderSettings from "../OrderSettings";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        "orderSettings.title": "إعدادات الطلبات",
        "orderSettings.k_1": "حالات الطلب",
        "orderSettings.k_2": "تخصيص حالات الطلب",
        "orderSettings.k_139": "إدارة إعدادات الطلبات",
        "orderSettings.k_140": "أقسام الإعدادات",
      };
      return map[key] || key;
    },
    i18n: { language: "ar", dir: () => "rtl" },
  }),
}));

vi.mock("../OrderStatusManager", () => ({ default: () => <div>Order Status Mock</div> }));
vi.mock("../ScheduledOrderSettings", () => ({ default: () => <div>Scheduled Orders Mock</div> }));
vi.mock("../OrderNumberingSettings", () => ({ default: () => <div>Order Numbering Mock</div> }));
vi.mock("../DuplicateOrderSettings", () => ({ default: () => <div>Duplicate Orders Mock</div> }));
vi.mock("../OrderInvoiceSettings", () => ({ default: () => <div>Order Invoice Mock</div> }));
vi.mock("../RatingSettingsManager", () => ({ default: () => <div>Rating Settings Mock</div> }));
vi.mock("../OrderColumnsSettings", () => ({ default: () => <div>Order Columns Mock</div> }));
vi.mock("../IncompleteOrdersSettings", () => ({ default: () => <div>Incomplete Orders Mock</div> }));
vi.mock("../../admin/OrderWorkflow", () => ({ default: () => <div>Order Workflow Mock</div> }));
vi.mock("../OrderConfirmationSettings", () => ({ default: () => <div>Order Confirmation Mock</div> }));
vi.mock("../OrderPreparationSettings", () => ({ default: () => <div>Order Preparation Mock</div> }));
vi.mock("../MinimumOrderSettings", () => ({ default: () => <div>Minimum Order Mock</div> }));
vi.mock("../EasyWarehouseSettings", () => ({ default: () => <div>Easy Warehouse Mock</div> }));
vi.mock("../OrderSoundSettings", () => ({ default: () => <div>Order Sound Mock</div> }));
vi.mock("../LateCancellationSettings", () => ({ default: () => <div>Late Cancellation Mock</div> }));
vi.mock("../../cancellations/CancellationSettingsPage", () => ({ default: () => <div>Cancellation Settings Mock</div> }));
vi.mock("../ExchangeReturnSettings", () => ({ default: () => <div>Exchange Return Mock</div> }));
vi.mock("../DiscountApprovalSettings", () => ({ default: () => <div>Discount Approval Mock</div> }));
vi.mock("../OrderWebhookSettings", () => ({ default: () => <div>Order Webhooks Mock</div> }));
vi.mock("../StatusAlertsSettings", () => ({ default: () => <div>Status Alerts Mock</div> }));

describe("OrderSettings Grouped & Searchable UX", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders grouped navigation sections and filters tabs by search query", async () => {
    render(
      <MemoryRouter initialEntries={["/settings/orders"]}>
        <Routes>
          <Route path="/settings/orders" element={<OrderSettings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Order Status Mock")).toBeInTheDocument();
    expect(screen.getByText("الحالات وسير العمل")).toBeInTheDocument();
    expect(screen.getByText("الطلبات والفواتير والعرض")).toBeInTheDocument();
    expect(screen.getByText("الحدود والحماية والإلغاء")).toBeInTheDocument();
    expect(screen.getByText("التنبيهات والتكاملات")).toBeInTheDocument();

    const searchInput = screen.getByLabelText("بحث في إعدادات الطلبات");
    fireEvent.change(searchInput, { target: { value: "webhooks" } });

    expect(screen.getAllByText(/الويب هوك/).length).toBeGreaterThan(0);
    expect(screen.queryByText("الحالات وسير العمل")).not.toBeInTheDocument();
  });

  it("redirects legacy customer-block query to standalone page", async () => {
    render(
      <MemoryRouter initialEntries={["/settings/orders?tab=customer-block"]}>
        <Routes>
          <Route path="/settings/orders" element={<OrderSettings />} />
          <Route path="/settings/customer-blocks" element={<div>Customer Block Standalone Mock</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Customer Block Standalone Mock")).toBeInTheDocument();
  });
});
