import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: "ar", dir: () => "rtl" },
  }),
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { role: "SUPER_ADMIN", company: null } }),
}));

vi.mock("../../../components/common/PageExplanations", () => ({
  default: () => null,
}));

import { formatUptime } from "../../super-admin-dashboard/SuperAdminSystemHealth";
import { SuperAdminSystemServices } from "../../super-admin-dashboard/SuperAdminSystemServices";
import { formatAlertCategory } from "../../super-admin-dashboard/SuperAdminAlertsPanel";
import { SuperAdminUsersTelemetry } from "../../super-admin-users/SuperAdminUsersTelemetry";
import { getRoleLabel as getUsersRoleLabel } from "../../super-admin-users/types";
import { MarketplaceAppsToolbar } from "../marketplace/components/MarketplaceAppsToolbar";
import { DailyOrdersStats } from "../daily-orders/DailyOrdersStats";
import { getSuperAdminMenuGroups } from "../../../config/superAdminMenuConfig";
import AppSidebar from "../../../components/layout/app-dashboard/AppSidebar";
import type { SidebarSection } from "../../../types/layout";

describe("Super Admin UX fixes", () => {
  it("formatUptime never shows 0 يوم 0 ساعة for zero or sub-hour uptimes", () => {
    expect(formatUptime(0)).toBe("—");
    expect(formatUptime(undefined)).toBe("—");
    expect(formatUptime(900)).toContain("دقيقة");
    expect(formatUptime(7200)).toContain("ساعة");
    expect(formatUptime(7200)).not.toContain("يوم");
    expect(formatUptime(90000)).toContain("يوم");
  });

  it("SuperAdminSystemServices shows active status instead of unknown next to green indicator", () => {
    render(
      <SuperAdminSystemServices
        systems={[
          {
            systemName: "catalog_overrides",
            displayName: "Catalog Overrides",
            category: "platform",
            isEnabled: true,
            resourceUsage: "unknown",
          } as never,
        ]}
      />,
    );
    expect(screen.queryByText("غير معروف")).toBeNull();
    expect(screen.getByText("نشط")).toBeTruthy();
    expect(screen.getByText("Catalog Overrides").getAttribute("dir")).toBe("auto");
  });

  it("SuperAdminUsersTelemetry displays inactive count instead of page limit config", () => {
    render(
      <SuperAdminUsersTelemetry
        totalCount={12}
        activeCount={9}
        superAdminsCount={2}
        limit={25}
      />,
    );
    expect(screen.getByText("حسابات غير نشطة")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.queryByText("حد العرض للصفحة")).toBeNull();
  });

  it("MarketplaceAppsToolbar uses readable white labels on solid KPI cards", () => {
    render(
      <MarketplaceAppsToolbar
        totalApps={155}
        totalInstallations={2810}
        totalMonthlyRevenue={448577}
        activeApps={143}
        featuredApps={12}
        searchQuery=""
        setSearchQuery={vi.fn()}
        sortBy="installations"
        setSortBy={vi.fn()}
        viewMode="grid"
        onViewModeChange={vi.fn()}
        statusFilter="ALL"
        setStatusFilter={vi.fn()}
        statusCounts={{ ALL: 155, ACTIVE: 143, INACTIVE: 12, FEATURED: 12, PAID: 40, FREE: 115 }}
        filteredAppsCount={155}
        categoryFilter="ALL"
        setCategoryFilter={vi.fn()}
        categories={["ALL", "UTILITIES", "REPORTS"]}
        appsCountByCategory={() => 1}
        onResetFilters={vi.fn()}
        onAddNewApp={vi.fn()}
        onExport={vi.fn()}
        onImport={vi.fn()}
        onToggleCatalogTools={vi.fn()}
      />,
    );
    for (const label of ["إجمالي التطبيقات", "إجمالي التثبيتات", "إيرادات شهرية", "التطبيقات النشطة"]) {
      expect(screen.getByText(label).className).toContain("text-white");
    }
    expect(screen.getByText("أدوات مساعدة")).toBeTruthy();
    expect(screen.getByText("التقارير")).toBeTruthy();
  });

  it("AppSidebar unified Super Admin mode renders collapsible groups and cross-group search", () => {
    const sections: SidebarSection[] = [
      {
        id: "platform-home",
        title: "الرئيسية",
        items: [{ to: "/super-admin/dashboard", label: "لوحة التحكم" }],
      },
      {
        id: "platform-companies",
        title: "إدارة الشركات",
        items: [
          { to: "/super-admin/companies-v2", label: "إدارة الشركات" },
          { to: "/super-admin/companies-reports", label: "تقارير الشركات" },
        ],
      },
      {
        id: "platform-system",
        title: "إدارة النظام",
        items: [{ to: "/super-admin/queue-monitor", label: "مراقبة النظام" }],
      },
    ];

    render(
      <MemoryRouter initialEntries={["/super-admin/companies-v2"]}>
        <AppSidebar
          appName="إدارة المنصة"
          appIcon={() => null}
          appColor="indigo"
          sections={sections}
          onBack={vi.fn()}
          collapsibleGroups
          searchable
        />
      </MemoryRouter>,
    );

    // Active section expanded, inactive collapsed
    expect(screen.getByText("تقارير الشركات")).toBeTruthy();
    expect(screen.queryByText("مراقبة النظام")).toBeNull();

    // Expanding collapsed section reveals its links
    fireEvent.click(screen.getByRole("button", { name: /إدارة النظام/ }));
    expect(screen.getByText("مراقبة النظام")).toBeTruthy();

    // Cross-group search filters items directly
    const input = screen.getByPlaceholderText("بحث في أقسام الإدارة...");
    fireEvent.change(input, { target: { value: "مراقبة" } });
    expect(screen.getByText("مراقبة النظام")).toBeTruthy();
    expect(screen.queryByText("تقارير الشركات")).toBeNull();
  });

  it("DailyOrdersStats wraps negative percentage deltas in dir=ltr", () => {
    render(
      <DailyOrdersStats
        period="today"
        summary={{
          totalOrders: 46,
          prevTotalOrders: 121,
          ordersGrowthPercent: -62,
          totalGMV: 34028,
          prevTotalGMV: 69300,
          gmvGrowthPercent: -50.9,
          avgOrderValue: 740,
          activeCompaniesCount: 6,
          totalCompaniesCount: 175,
          activeRatePercent: 3.4,
          topCompany: null,
        }}
      />,
    );
    expect(screen.getByText("-62%").closest("[dir='ltr']")).toBeTruthy();
    expect(screen.getByText("-50.9%").closest("[dir='ltr']")).toBeTruthy();
  });

  it("Wave 3: translates alert categories, moves business-specialties to storeApps, and renders sidebar sub-groups", () => {
    expect(formatAlertCategory("FACEBOOK")).toBe("فيسبوك");
    expect(formatAlertCategory("EDUCATION")).toBe("التعليم");
    expect(formatAlertCategory("AI_AGENT")).toBe("وكيل ذكي");

    const groups = getSuperAdminMenuGroups((k) => k);
    const billing = groups.find((g) => g.id === "billing");
    const storeApps = groups.find((g) => g.id === "storeApps");
    const companies = groups.find((g) => g.id === "companies");
    expect(billing?.items.some((i) => i.path === "/super-admin/business-specialties")).toBe(false);
    expect(storeApps?.items.some((i) => i.path === "/super-admin/business-specialties")).toBe(true);
    expect(companies?.items.some((i) => i.path === "/super-admin/staff-access")).toBe(false);

    const sections: SidebarSection[] = [
      {
        id: "platform-ai",
        title: "الذكاء الصناعي",
        items: [
          { to: "/super-admin/ai-consumption", label: "استهلاك الشركات", groupLabel: "الاستهلاك والتسعير" },
          { to: "/super-admin/ai-key-manager", label: "مدير المفاتيح", groupLabel: "المفاتيح والـ API" },
        ],
      },
    ];
    render(
      <MemoryRouter initialEntries={["/super-admin/ai-consumption"]}>
        <AppSidebar
          appName="إدارة المنصة"
          appIcon={() => null}
          appColor="indigo"
          sections={sections}
          onBack={vi.fn()}
          collapsibleGroups
          searchable
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("الاستهلاك والتسعير")).toBeTruthy();
    expect(screen.getByText("المفاتيح والـ API")).toBeTruthy();
  });

  it("super-admin-users getRoleLabel translates OWNER and standard roles cleanly in Arabic", () => {
    expect(getUsersRoleLabel("OWNER")).toBe("مالك الشركة");
    expect(getUsersRoleLabel("SUPER_ADMIN")).toBe("مسؤول عام");
    expect(getUsersRoleLabel("COMPANY_ADMIN")).toBe("مدير شركة");
    expect(getUsersRoleLabel(null)).toBe("غير محدد");
  });
});
