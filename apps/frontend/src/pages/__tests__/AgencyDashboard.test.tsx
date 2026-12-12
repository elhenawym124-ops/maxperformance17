/* @vitest-environment jsdom */

import React from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import AgencyDashboard from "../agency/AgencyDashboard";

const mockClients = [
  {
    id: "cl-1",
    name: "براند قمة الأناقة",
    contactPerson: "أحمد ممدوح",
    phone: "01012345678",
    email: "ahmed@example.com",
    pricingModel: "RETAINER",
    baseRetainer: 8000,
    monthlyBudget: 60000,
    currentSpend: 42000,
    monthlySales: 180000,
    monthlyOrders: 350,
    monthlyUnits: 500,
    isOffPlatform: false,
    status: "active",
    createdAt: "2026-01-01T00:00:00Z",
    lastSyncedAt: "2026-10-02T09:00:00Z",
    lastSyncSource: "META",
  },
  {
    id: "cl-2",
    name: "متجر ركن القهوة",
    contactPerson: "سارة إبراهيم",
    phone: "01198765432",
    email: "sara@coffee.test",
    pricingModel: "PERCENT_SPEND",
    pricingRate: 15,
    monthlyBudget: 30000,
    currentSpend: 15000,
    monthlySales: 75000,
    monthlyOrders: 180,
    monthlyUnits: 220,
    isOffPlatform: true,
    status: "active",
    createdAt: "2026-02-01T00:00:00Z",
  },
];

const mockApprovals = [
  {
    id: "app-1",
    clientId: "cl-1",
    clientName: "براند قمة الأناقة",
    title: "ريلز الجمعة البيضاء",
    copyText: "خصومات حصرية تصل إلى 50%",
    channel: "instagram",
    status: "CLIENT_REVIEW",
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-21T10:00:00Z",
    shareToken: "tok-1",
  },
];

const mockProposals = [
  {
    id: "prop-1",
    shareToken: "share-1",
    slug: "brand-summit",
    clientName: "أكاديمية القمة",
    industry: "تعليم",
    title: "خطة نمو — أكاديمية القمة",
    executiveSummary: "خطة تشغيل ونمو",
    status: "VIEWED",
    currency: "ج.م",
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-05T00:00:00Z",
    viewsCount: 3,
    lastViewedAt: "2026-10-06T12:00:00Z",
    acceptedAt: null,
    auditItems: [],
    solutionModules: [],
    funnelConfig: {},
    timeline: [],
    packages: [],
  },
];

const mockInvoices = {
  month: "2026-10",
  agencyName: "وكالة الأداء الرقمي",
  summary: {
    totalClientsCount: 2,
    totalInvoiced: 15250,
    totalPaid: 8000,
    totalUnpaid: 7250,
  },
  statements: [
    {
      clientId: "cl-1",
      clientName: "براند قمة الأناقة",
      pricingModel: "RETAINER",
      isOffPlatform: false,
      month: "2026-10",
      performance: { spend: 42000, sales: 180000, orders: 350, units: 500, roas: 4.28, cpa: 120, aov: 514 },
      baseAgencyFee: 8000,
      calculationExplanation: "اشتراك شهري ثابت",
      extraServices: [],
      extraServicesSum: 0,
      totalAmount: 8000,
      isPaid: true,
      paidAmount: 8000,
      balance: 0,
      paidAt: "2026-10-15T00:00:00Z",
    },
    {
      clientId: "cl-2",
      clientName: "متجر ركن القهوة",
      pricingModel: "PERCENT_SPEND",
      isOffPlatform: true,
      month: "2026-10",
      performance: { spend: 15000, sales: 75000, orders: 180, units: 220, roas: 5.0, cpa: 83, aov: 416 },
      baseAgencyFee: 2250,
      calculationExplanation: "15% من إجمالي الإنفاق الإعلاني",
      extraServices: [
        { id: "srv-1", month: "2026-10", title: "تصميم هوية بصرية إضافية", category: "LOGO_DESIGN", amount: 5000 },
      ],
      extraServicesSum: 5000,
      totalAmount: 7250,
      isPaid: false,
      paidAmount: 2000,
      balance: 5250,
      paidAt: null,
    },
  ],
};

const getMock = vi.fn((url: string) => {
  if (url.includes("/agency/overview")) {
    return Promise.resolve({
      data: {
        success: true,
        data: {
          metrics: {
            totalClients: 2,
            activeClients: 2,
            totalBudget: 90000,
            totalSpend: 57000,
            totalRetainers: 8000,
            totalAgencyRevenue: 15250,
            unpaidInvoicesCount: 1,
            totalUncollected: 7250,
            pendingApprovals: 1,
            expectedPacingPercent: 75,
            currentDay: 24,
            daysInMonth: 31,
          },
          suiteStatus: { hasAgencyPro: true, hasUnifiedInbox: true },
        },
      },
    });
  }
  if (url.includes("/agency/clients")) {
    return Promise.resolve({ data: { success: true, data: mockClients } });
  }
  if (url.includes("/agency/approvals")) {
    return Promise.resolve({ data: { success: true, data: mockApprovals } });
  }
  if (url.includes("/agency/proposals")) {
    return Promise.resolve({
      data: {
        success: true,
        data: {
          proposals: mockProposals,
          agencyInfo: { name: "H2M", subdomain: "h2m", customDomain: null },
        },
      },
    });
  }
  if (url.includes("/agency/invoices")) {
    return Promise.resolve({ data: { success: true, data: mockInvoices } });
  }
  return Promise.resolve({ data: { success: true } });
});

const patchMock = vi.fn(() =>
  Promise.resolve({ data: { success: true, message: "تم تسجيل دفعة 500" } }),
);

vi.mock("../../services/apiClient", () => ({
  apiClient: {
    get: (url: string) => getMock(url),
    post: vi.fn(() => Promise.resolve({ data: { success: true } })),
    put: vi.fn(() => Promise.resolve({ data: { success: true } })),
    delete: vi.fn(() => Promise.resolve({ data: { success: true } })),
    patch: (...args: any[]) => patchMock(...(args as [])),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

const renderDashboard = (entry = "/agency") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <AgencyDashboard />
    </MemoryRouter>,
  );

describe("AgencyDashboard", () => {
  beforeEach(() => {
    patchMock.mockClear();
    getMock.mockClear();
    window.scrollTo = vi.fn();
    window.print = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the header and overview metrics", async () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "إدارة الوكالة" })).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("عملاء الوكالة")).toBeTruthy();
      expect(screen.getByText("أرباح الشهر")).toBeTruthy();
      expect(screen.getByText("استهلاك الميزانية")).toBeTruthy();
      expect(screen.getByText("غير محصّل")).toBeTruthy();
    });

    expect(screen.getByText("استهلاك ميزانيات الحملات")).toBeTruthy();
    // Two client rows in the pacing list.
    expect(screen.getByText("براند قمة الأناقة")).toBeTruthy();
    expect(screen.getByText("متجر ركن القهوة")).toBeTruthy();
  });

  it("falls back to the overview for an unknown tab instead of rendering nothing", async () => {
    renderDashboard("/agency?tab=does-not-exist");

    await waitFor(() => {
      expect(screen.getByText("عملاء الوكالة")).toBeTruthy();
    });
    expect(screen.getByRole("tab", { name: /نظرة عامة/ }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("switches to clients tab and filters clients", async () => {
    renderDashboard();

    fireEvent.click(screen.getByRole("tab", { name: /العملاء/ }));

    await waitFor(() => {
      expect(screen.getByText("براند قمة الأناقة")).toBeTruthy();
      expect(screen.getByText("متجر ركن القهوة")).toBeTruthy();
    });

    const searchInput = screen.getByPlaceholderText(/البحث بالاسم أو الحساب الإعلاني/i);
    fireEvent.change(searchInput, { target: { value: "قمة" } });

    await waitFor(() => {
      expect(screen.getByText("براند قمة الأناقة")).toBeTruthy();
      expect(screen.queryByText("متجر ركن القهوة")).toBeNull();
    });
  });

  it("shows invoice totals, status filters and partial-payment capture", async () => {
    renderDashboard("/agency?tab=invoices");

    await waitFor(() => {
      expect(screen.getByText("إجمالي المستحقات")).toBeTruthy();
      expect(screen.getByText("تم تحصيله")).toBeTruthy();
      expect(screen.getByText("بانتظار التحصيل")).toBeTruthy();
    });

    // Partial payment is visible as its own filter and status.
    expect(screen.getByRole("tab", { name: /دفعة جزئية/ })).toBeTruthy();

    // Expand the unpaid invoice and record a partial payment.
    fireEvent.click(screen.getByText("متجر ركن القهوة"));
    const amountInput = await screen.findByLabelText("تسجيل دفعة جزئية");
    fireEvent.change(amountInput, { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "إضافة دفعة" }));

    await waitFor(() => {
      expect(patchMock).toHaveBeenCalled();
    });
    expect(patchMock.mock.calls[0][0]).toContain("/agency/clients/cl-2/invoices/");
    expect((patchMock.mock.calls[0] as any)[1]).toEqual({ paidAmount: 2500 });
  });

  it("filters approvals by status and exposes the client portal link", async () => {
    renderDashboard("/agency?tab=approvals");

    await waitFor(() => {
      expect(screen.getByText("ريلز الجمعة البيضاء")).toBeTruthy();
    });

    // Row detail (ad copy + actions) is revealed on demand, never all at once.
    fireEvent.click(screen.getByText("ريلز الجمعة البيضاء"));
    await waitFor(() => {
      expect(screen.getByText("خصومات حصرية تصل إلى 50%")).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: /بوابة العميل/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /معتمد/ }));
    await waitFor(() => {
      expect(screen.queryByText("ريلز الجمعة البيضاء")).toBeNull();
    });
  });

  it("renders proposals with a working public link host", async () => {
    renderDashboard("/agency?tab=proposals");

    await waitFor(() => {
      expect(screen.getByText("أكاديمية القمة")).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: "فتح الخطة" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /خطة جديدة/ })).toBeTruthy();
  });

  it("builds the activity log from clients, approvals, proposals and invoices", async () => {
    renderDashboard("/agency?tab=activity");

    await waitFor(() => {
      expect(screen.getByText("سجل النشاط")).toBeTruthy();
    });

    await waitFor(() => {
      expect(screen.getByText(/أُضيف عميل — براند قمة الأناقة/)).toBeTruthy();
      expect(screen.getByText(/العميل فتح الخطة — أكاديمية القمة/)).toBeTruthy();
      expect(screen.getByText(/تحصيل فاتورة — براند قمة الأناقة/)).toBeTruthy();
      expect(screen.getByText(/طلب موافقة — ريلز الجمعة البيضاء/)).toBeTruthy();
    });
  });

  it("marks suite tools that need an app as locked with an activation path", async () => {
    renderDashboard("/agency?tab=suite");

    await waitFor(() => {
      expect(screen.getByText("إعلانات فيسبوك")).toBeTruthy();
    });
    // unified-inbox is installed in the mocked suiteStatus → not locked.
    expect(screen.queryByRole("button", { name: "تفعيل" })).toBeTruthy();
    expect(screen.getByText("الأرباح والخسائر")).toBeTruthy();
  });

  it("filters clients by status and expands a row for its actions", async () => {
    renderDashboard("/agency?tab=clients");

    await waitFor(() => {
      expect(screen.getByText("براند قمة الأناقة")).toBeTruthy();
    });

    // Both fixtures are active, so the paused filter must empty the list.
    fireEvent.click(screen.getByRole("tab", { name: "متوقف" }));
    await waitFor(() => {
      expect(screen.queryByText("براند قمة الأناقة")).toBeNull();
      expect(screen.getByText(/لا يوجد عملاء مطابقون/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", { name: "الكل" }));
    await waitFor(() => {
      expect(screen.getByText("براند قمة الأناقة")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("براند قمة الأناقة"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /تسجيل الأداء/ })).toBeTruthy();
      expect(screen.getByRole("button", { name: /الفاتورة/ })).toBeTruthy();
    });
  });

  it("opens the new client dialog from the header", async () => {
    renderDashboard();

    fireEvent.click(screen.getByRole("button", { name: /عميل جديد/ }));

    await waitFor(() => {
      expect(screen.getByText("إضافة عميل وكالة جديد")).toBeTruthy();
    });
  });
});
