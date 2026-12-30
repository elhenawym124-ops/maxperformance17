import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { AxiosError } from "axios";
import MainDashboardPage from "../MainDashboardPage";

// Mock dependencies
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { name?: string }) => {
      if (k === "companyDashboard.welcome" && opts?.name) {
        return `أهلًا ${opts.name}`;
      }
      return k;
    },
    i18n: { language: "ar" },
  }),
}));

let mockUser: { role?: string; company?: { name?: string; activeApps?: string[] }; companyId?: string } = {
  company: {
    name: "Harmoney Dental Lab",
    activeApps: ["dental-lab-app"],
  },
  companyId: "dental-lab-123",
};

jest.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: mockUser }),
}));

let mockDashboardData: any = null;
let mockQuery: Record<string, unknown> = {};

jest.mock("../../../hooks/useDashboardData", () => ({
  useDashboardData: () => ({
    data: { data: mockDashboardData },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
    isFetching: false,
    ...mockQuery,
  }),
}));

jest.mock("../../../hooks/useDashboardLiveSync", () => ({
  useDashboardLiveSync: () => ({ activities: [], liveCount: 0 }),
}));

jest.mock("../../../hooks/useWidgetData", () => ({
  useWidgetData: () => ({ data: {} }),
}));

jest.mock("..", () => ({
  DashboardSkeleton: () => <div data-testid="skeleton">Skeleton</div>,
  OnboardingChecklist: () => <div data-testid="onboarding-checklist">Onboarding Checklist</div>,
  DashboardExportMenu: () => <div data-testid="export-menu">Export</div>,
}));

jest.mock("../../../components/dashboard/InstalledAppsDashboard", () => ({
  InstalledAppsDashboard: () => <div data-testid="installed-apps">Installed Apps</div>,
}));

jest.mock("../../../components/dashboard/widgets", () => ({
  AppWidgetGrid: () => <div data-testid="app-widget-grid">Widget Grid</div>,
  getWidgetsForApps: () => [],
}));

jest.mock("../../../utils/storeShortcut", () => ({
  STORE_APP_SLUGS: ["store"],
  hasStoreApp: (apps: string[]) => apps.includes("store"),
}));

jest.mock("../SetupProgressBanner", () => ({
  SetupProgressBanner: () => <div data-testid="setup-progress">Setup Progress</div>,
}));

jest.mock("../DashboardExportMenu", () => ({ DashboardExportMenu: () => null }));
jest.mock("../AttentionList", () => ({ AttentionList: () => <div data-testid="attention">Attention</div> }));
jest.mock("../RecentOrders", () => ({ RecentOrders: () => null }));
jest.mock("../SalesChart", () => ({ __esModule: true, default: ({ showSales }: { showSales: boolean }) => <div data-testid="chart">{String(showSales)}</div> }));

describe("MainDashboardPage Onboarding & Specialty Behavior", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQuery = {};
  });

  it("keeps the figures on screen when a refresh fails, and says how old they are", () => {
    mockUser = { role: "OWNER", company: { name: "My Fashion Store", activeApps: ["store"] }, companyId: "store-456" };
    mockDashboardData = {
      company: { id: "store-456", name: "My Fashion Store", slug: "my-fashion-store" },
      counts: { orders: 9, products: 3, customers: 4 },
      financials: { totalRevenue: 500 },
    };
    mockQuery = { isError: true, error: new Error("timeout of 12000ms exceeded"), dataUpdatedAt: Date.now() };

    render(<MainDashboardPage />);

    expect(screen.getByText("companyDashboard.overview.sales")).toBeInTheDocument();
    expect(screen.getByText("companyDashboard.errors.refreshFailed")).toBeInTheDocument();
    expect(screen.queryByText("companyDashboard.errors.fetchFailed")).not.toBeInTheDocument();
  });

  it("blames the connection, in the merchant's language, when nothing arrived at all", () => {
    mockDashboardData = undefined;
    mockQuery = { data: undefined, isError: true, error: new AxiosError("timeout of 12000ms exceeded", "ECONNABORTED") };

    render(<MainDashboardPage />);

    expect(screen.getByText("companyDashboard.errors.connection")).toBeInTheDocument();
    expect(screen.queryByText(/timeout/)).not.toBeInTheDocument();
    expect(screen.getByText("common.retry")).toBeInTheDocument();
  });

  it("does NOT show store onboarding checklist for dental labs even when counts are 0, and renders the specialty dashboard", () => {
    mockUser = {
      company: {
        name: "Harmoney Dental Lab",
        activeApps: ["dental-lab-app"],
      },
      companyId: "dental-lab-123",
    };

    // Zero retail counts (isEmpty is true)
    mockDashboardData = {
      company: { id: "dental-lab-123", name: "Harmoney Dental Lab", slug: "harmoney-dental-lab" },
      businessSpecialty: { slug: "dental-lab", nameAr: "معمل أسنان" },
      installedApps: [{ slug: "dental-lab-app", name: "Dental Lab App" }],
      specialtyMetrics: { dentalLab: { activeCases: 4, lateCases: 1 } },
      counts: { orders: 0, products: 0, customers: 0 },
      financials: { totalRevenue: 0 },
    };

    render(<MainDashboardPage />);

    // Welcome title should be rendered
    expect(screen.getByText("أهلًا Harmoney Dental Lab")).toBeInTheDocument();

    // The lab's own figures, and none of the store's
    expect(screen.getByText("companyDashboard.specialty.activeCases")).toBeInTheDocument();
    expect(screen.queryByTestId("chart")).not.toBeInTheDocument();
    expect(screen.queryByText("companyDashboard.overview.sales")).not.toBeInTheDocument();

    // The store onboarding checklist MUST NOT be displayed!
    expect(screen.queryByTestId("onboarding-checklist")).not.toBeInTheDocument();
  });

  it("shows store onboarding checklist embedded in the dashboard view when company has store app and counts are 0", () => {
    mockUser = {
      company: {
        name: "My Fashion Store",
        activeApps: ["store"],
      },
      companyId: "store-456",
      role: "OWNER",
    };

    mockDashboardData = {
      company: { id: "store-456", name: "My Fashion Store", slug: "my-fashion-store" },
      businessSpecialty: { slug: "fashion", nameAr: "أزياء وملابس" },
      installedApps: [{ slug: "store", name: "المتجر الإلكتروني" }],
      counts: { orders: 0, products: 0, customers: 0 },
      financials: { totalRevenue: 0 },
    };

    render(<MainDashboardPage />);

    // The dashboard itself must still be there
    expect(screen.getByText("أهلًا My Fashion Store")).toBeInTheDocument();
    expect(screen.getByText("companyDashboard.overview.sales")).toBeInTheDocument();

    // Store onboarding checklist SHOULD be shown embedded
    expect(screen.getByTestId("onboarding-checklist")).toBeInTheDocument();
  });

  it("keeps the store setup steps away from staff", () => {
    mockUser = { role: "AGENT", company: { name: "My Fashion Store", activeApps: ["store"] }, companyId: "store-456" };
    mockDashboardData = {
      company: { id: "store-456", name: "My Fashion Store", slug: "my-fashion-store" },
      counts: { orders: 0, products: 0, customers: 0 },
      financials: { totalRevenue: 0 },
    };

    render(<MainDashboardPage />);

    expect(screen.queryByTestId("onboarding-checklist")).not.toBeInTheDocument();
  });

  it("shows staff without access to revenue the orders only", async () => {
    mockUser = { role: "AGENT", company: { name: "My Fashion Store", activeApps: ["store"] }, companyId: "store-456" };
    mockDashboardData = {
      company: { id: "store-456", name: "My Fashion Store", slug: "my-fashion-store" },
      counts: { orders: 9, products: 3, customers: 4 },
      orderHealth: { trackedOrders: 9, confirmedRate: 50 },
      timeline: [{ key: "2026-12-29", orders: 9, previousOrders: 3 }],
    };

    render(<MainDashboardPage />);

    expect(await screen.findByText("false")).toBeInTheDocument();
    expect(screen.queryByText("companyDashboard.overview.sales")).not.toBeInTheDocument();
    expect(screen.queryByText("companyDashboard.financials.aov")).not.toBeInTheDocument();
  });
});
