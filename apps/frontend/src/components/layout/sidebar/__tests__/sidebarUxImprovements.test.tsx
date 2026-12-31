/* @vitest-environment jsdom */

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import PolarisSidebar from "../PolarisSidebar";
import PolarisHeader from "../../PolarisHeader";
import AdminBottomNav from "../../app-dashboard/AdminBottomNav";
import type { SidebarSection } from "../../../../types/layout";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: {
      id: "u-1",
      role: "OWNER",
      company: { id: "c-1", name: "Swan Store", plan: "PRO" },
    },
  }),
}));

vi.mock("../../../../hooks/useRoutePrefetch", () => ({
  useRoutePrefetch: () => vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
    i18n: { language: "ar", dir: () => "rtl" },
  }),
}));

vi.mock("../../../ui/theme-toggle", () => ({
  default: () => <button type="button">Theme</button>,
}));

vi.mock("../../../common/LanguageSwitcher", () => ({
  default: () => <button type="button">Lang</button>,
}));

vi.mock("../../../notifications/NotificationDropdown", () => ({
  default: () => <button type="button">Notifs</button>,
}));

vi.mock("../../../common/CompanySwitcher", () => ({
  default: () => <button type="button">Company</button>,
}));

vi.mock("../../../common/ManagedByAgencyBadge", () => ({
  default: () => <span>AgencyBadge</span>,
}));

vi.mock("../../../wallet/HeaderWalletShortcut", () => ({
  default: () => null,
}));

vi.mock("../../../trial/TrialCountdownBadge", () => ({
  default: () => null,
}));

vi.mock("../../../merchant-copilot", () => ({
  toggleMerchantCopilot: vi.fn(),
}));

const sampleSections: SidebarSection[] = [
  {
    id: "orders",
    title: "الطلبات",
    items: [
      { to: "/orders", label: "كل الطلبات" },
      { to: "/settings/orders", label: "إعدادات الطلبات" },
    ],
  },
  {
    id: "settings",
    title: "الإعدادات",
    items: [{ to: "/settings/appearance", label: "إعدادات المظهر" }],
  },
];

describe("Sidebar & Header UX improvements", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("PolarisSidebar auto-expands collapsed sections while searching and provides desktop collapse button", () => {
    const toggleSidebar = vi.fn();

    render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <PolarisSidebar
          isCollapsed={false}
          mobileMode={false}
          toggleSidebar={toggleSidebar}
          sections={sampleSections}
          collapsedSections={{ orders: true, settings: true }}
          toggleSection={vi.fn()}
          currentPath="/company-dashboard"
          t={(k) => k}
          searchQuery="الطلبات"
          setSearchQuery={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("كل الطلبات")).toBeInTheDocument();
    expect(screen.getByText("إعدادات الطلبات")).toBeInTheDocument();

    const collapseBtn = screen.getByRole("button", { name: "sidebar.collapse" });
    fireEvent.click(collapseBtn);
    expect(toggleSidebar).toHaveBeenCalledTimes(1);
  });

  it("PolarisSidebar closes mobile drawer when tapping bottom Settings link", () => {
    const toggleSidebar = vi.fn();

    render(
      <MemoryRouter initialEntries={["/orders"]}>
        <PolarisSidebar
          isCollapsed={false}
          mobileMode={true}
          toggleSidebar={toggleSidebar}
          sections={sampleSections}
          collapsedSections={{}}
          toggleSection={vi.fn()}
          currentPath="/orders"
          t={(k) => k}
          searchQuery=""
          setSearchQuery={vi.fn()}
        />
      </MemoryRouter>,
    );

    const settingsLink = screen.getByRole("link", { name: "sidebar.settings" });
    fireEvent.click(settingsLink);
    expect(toggleSidebar).toHaveBeenCalledTimes(1);
  });

  it("PolarisHeader opens command palette on Ctrl+K and navigates to selected menu page", () => {
    render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <PolarisHeader
          isMobile={false}
          handleMobileToggle={vi.fn()}
          currentCompany={{ name: "Swan Store" }}
          user={{ role: "OWNER" }}
          isSuperAdmin={false}
          isExternalPortalUser={false}
          hasStore={true}
          hasEcommerce={true}
          storeUrl="https://swan.maxp.online"
          profileMenu={<div>Profile</div>}
          menuSections={sampleSections}
        />
      </MemoryRouter>,
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    const option = screen.getByRole("option", { name: /إعدادات المظهر/ });
    expect(option).toBeInTheDocument();
    fireEvent.click(option);
    expect(mockNavigate).toHaveBeenCalledWith("/settings/appearance");
  });

  it("PolarisHeader hides AgencyBadge wrapper on mobile", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <PolarisHeader
          isMobile={true}
          handleMobileToggle={vi.fn()}
          currentCompany={{ name: "Swan Store" }}
          user={{ role: "OWNER" }}
          isSuperAdmin={false}
          isExternalPortalUser={false}
          hasStore={true}
          hasEcommerce={true}
          storeUrl="https://swan.maxp.online"
          profileMenu={<div>Profile</div>}
          menuSections={sampleSections}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("AgencyBadge").parentElement).toHaveClass("hidden", "lg:block");
    unmount();

    render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <PolarisHeader
          isMobile={true}
          handleMobileToggle={vi.fn()}
          currentCompany={{ name: "Swan Store" }}
          user={{ role: "OWNER", hasMultipleCompanies: true }}
          isSuperAdmin={false}
          isExternalPortalUser={false}
          hasStore={true}
          hasEcommerce={true}
          storeUrl="https://swan.maxp.online"
          profileMenu={<div>Profile</div>}
          menuSections={sampleSections}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("AgencyBadge").parentElement).toHaveClass("hidden", "lg:block");
  });

  it("PolarisHeader hides platform admin switch on mobile for super admin", () => {
    render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <PolarisHeader
          isMobile={true}
          handleMobileToggle={vi.fn()}
          currentCompany={{ name: "Swan Store" }}
          user={{ role: "SUPER_ADMIN" }}
          isSuperAdmin={true}
          isExternalPortalUser={false}
          hasStore={true}
          hasEcommerce={true}
          storeUrl="https://swan.maxp.online"
          profileMenu={<div>Profile</div>}
          menuSections={sampleSections}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTitle("التبديل إلى إدارة المنصة المركزية")).toHaveClass("hidden", "sm:inline-flex");
  });

  it("AdminBottomNav renders live notification count badge when passed", () => {
    render(
      <MemoryRouter initialEntries={["/company-dashboard"]}>
        <AdminBottomNav sections={sampleSections} notificationCount={7} />
      </MemoryRouter>,
    );

    expect(screen.getByText("7")).toBeInTheDocument();
  });
});
