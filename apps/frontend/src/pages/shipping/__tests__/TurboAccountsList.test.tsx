// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { TurboAccountsList } from "../components/TurboAccountsList";
import type { ShippingCompany } from "../types";

afterEach(() => {
  cleanup();
});

const baseHandlers = () => ({
  onSetDefault: vi.fn(),
  onOpenSettings: vi.fn(),
  onToggleActive: vi.fn(),
  onDelete: vi.fn(),
  onAddAccount: vi.fn(),
});

const primaryAccount: ShippingCompany = {
  id: "turbo-1",
  name: "تربو - الرئيسي",
  providerKey: "TURBO",
  integrationMode: "LIVE",
  isActive: true,
  hasApiCredentials: true,
  turboAccount: "primary",
  isDefaultAccount: true,
  settings: JSON.stringify({ mainClientCode: "1001" }),
  createdAt: "2026-01-01T00:00:00Z",
};

const extraActiveAccount: ShippingCompany = {
  id: "turbo-2",
  name: "تربو - فرع القاهرة",
  providerKey: "TURBO",
  integrationMode: "LIVE",
  isActive: true,
  hasApiCredentials: true,
  turboAccount: "extra",
  isDefaultAccount: false,
  settings: JSON.stringify({ mainClientCode: "2002" }),
  createdAt: "2026-01-02T00:00:00Z",
};

const extraStoppedAccount: ShippingCompany = {
  id: "turbo-3",
  name: "تربو - فرع الإسكندرية",
  providerKey: "TURBO",
  integrationMode: "LIVE",
  isActive: false,
  hasApiCredentials: true,
  turboAccount: "extra",
  isDefaultAccount: false,
  settings: JSON.stringify({ mainClientCode: "3003" }),
  createdAt: "2026-01-03T00:00:00Z",
};

describe("TurboAccountsList", () => {
  it("renders nothing with one account when adding is disabled", () => {
    const handlers = baseHandlers();
    const { container } = render(
      <TurboAccountsList
        accounts={[primaryAccount]}
        canAddAccount={false}
        togglingId={null}
        {...handlers}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it("hides account rows and renders only add button with one account when canAddAccount is true", () => {
    const handlers = baseHandlers();
    render(
      <TurboAccountsList
        accounts={[primaryAccount]}
        canAddAccount
        togglingId={null}
        {...handlers}
      />
    );

    expect(screen.queryByText("تربو - الرئيسي")).not.toBeInTheDocument();
    const addBtn = screen.getByRole("button", { name: "إضافة حساب" });
    fireEvent.click(addBtn);
    expect(handlers.onAddAccount).toHaveBeenCalledTimes(1);
  });

  it("renders multiple accounts with client codes, default badge, and action rules", () => {
    const handlers = baseHandlers();
    render(
      <TurboAccountsList
        accounts={[primaryAccount, extraActiveAccount, extraStoppedAccount]}
        canAddAccount
        togglingId={null}
        {...handlers}
      />
    );

    expect(screen.getByText("تربو - الرئيسي")).toBeInTheDocument();
    expect(screen.getByText("تربو - فرع القاهرة")).toBeInTheDocument();
    expect(screen.getByText("تربو - فرع الإسكندرية")).toBeInTheDocument();

    const code1 = screen.getByText("1001");
    expect(code1.parentElement).toHaveClass("font-mono", "tabular-nums");
    expect(screen.getByText("2002")).toBeInTheDocument();
    expect(screen.getByText("3003")).toBeInTheDocument();

    expect(screen.getAllByText("افتراضي")).toHaveLength(1);

    const setDefaultBtns = screen.getAllByRole("button", { name: "اجعله الافتراضي" });
    expect(setDefaultBtns).toHaveLength(1);
    fireEvent.click(setDefaultBtns[0]);
    expect(handlers.onSetDefault).toHaveBeenCalledWith(extraActiveAccount, expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "إعدادات تربو - فرع القاهرة" }));
    expect(handlers.onOpenSettings).toHaveBeenCalledWith(extraActiveAccount);

    fireEvent.click(screen.getByRole("switch", { name: "إيقاف تربو - فرع القاهرة" }));
    expect(handlers.onToggleActive).toHaveBeenCalledWith(extraActiveAccount, expect.anything());

    expect(screen.queryByRole("button", { name: "حذف تربو - الرئيسي" })).not.toBeInTheDocument();
    const deleteCairoBtn = screen.getByRole("button", { name: "حذف تربو - فرع القاهرة" });
    const deleteAlexBtn = screen.getByRole("button", { name: "حذف تربو - فرع الإسكندرية" });
    expect(deleteCairoBtn).toBeInTheDocument();
    expect(deleteAlexBtn).toBeInTheDocument();

    fireEvent.click(deleteCairoBtn);
    expect(handlers.onDelete).toHaveBeenCalledWith(extraActiveAccount, expect.anything());
  });

  it("hides delete button when an extra account is currently the default", () => {
    const handlers = baseHandlers();
    const defaultExtra: ShippingCompany = { ...extraActiveAccount, isDefaultAccount: true };
    const nonDefaultPrimary: ShippingCompany = { ...primaryAccount, isDefaultAccount: false };

    render(
      <TurboAccountsList
        accounts={[defaultExtra, nonDefaultPrimary]}
        canAddAccount
        togglingId={null}
        {...handlers}
      />
    );

    expect(screen.queryByRole("button", { name: "حذف تربو - فرع القاهرة" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "حذف تربو - الرئيسي" })).not.toBeInTheDocument();
  });
});
