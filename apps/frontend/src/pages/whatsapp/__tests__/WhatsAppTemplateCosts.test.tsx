import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { apiClient } from "@/services/apiClient";
import WhatsAppTemplateCosts from "../WhatsAppTemplateCosts";

jest.mock("@/services/apiClient", () => ({
  apiClient: { get: jest.fn() },
}));
jest.mock("../components/WhatsAppPageShell", () => ({
  WhatsAppPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const mockGet = apiClient.get as jest.Mock;

function makeResponse(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    range: { startDate: "2026-12-03", endDate: "2027-01-01", days: 30 },
    timezone: "Africa/Cairo",
    currency: "USD",
    accounts: [{ id: "account-1", name: "Swan", phoneNumber: "201000000000", isDefault: true }],
    selectedAccountId: "account-1",
    selectedAccountName: "Swan",
    summary: { totalCost: 1.23, totalDelivered: 20, totalSent: 25, templateCount: 1 },
    templates: [
      {
        id: "meta-1",
        name: "order_update",
        localName: "تحديث الطلب",
        language: "ar",
        category: "UTILITY",
        status: "APPROVED",
        sent: 25,
        delivered: 20,
        cost: 1.23,
        costPerDelivered: 0.0615,
      },
    ],
    warnings: [],
    limits: { earliestDate: "2026-10-04", latestDate: "2027-01-01" },
    reconciliation: {
      pricingTemplateCost: 1.24,
      pricingTemplateVolume: 20,
      pricingTotalCost: 1.34,
      difference: 0.01,
    },
    ...overrides,
  };
}

describe("WhatsAppTemplateCosts", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: makeResponse() });
  });

  test("loads the 30-day preset, applies the server range and renders per-template cost", async () => {
    render(<WhatsAppTemplateCosts />);

    expect(await screen.findByTestId("template-costs-total")).toHaveTextContent("1.23");
    expect(screen.getByTestId("template-costs-total")).toHaveTextContent("USD");
    expect(screen.getByTestId("template-costs-table")).toHaveTextContent("تحديث الطلب");
    expect(within(screen.getByTestId("template-costs-table")).getByText("20")).toBeInTheDocument();
    expect(screen.getByTestId("template-costs-start")).toHaveValue("2026-12-03");
    expect(screen.getByTestId("template-costs-end")).toHaveValue("2027-01-01");
    expect(screen.getByTestId("template-costs-start")).toHaveAttribute("min", "2026-10-04");
    const reconciliation = screen.getByTestId("template-costs-reconciliation");
    expect(reconciliation).toHaveTextContent("1.24");
    expect(reconciliation).toHaveTextContent("+0.01");
    expect(reconciliation).toHaveTextContent("1.34");
    expect(mockGet).toHaveBeenCalledWith("/whatsapp-notifications/template-costs", {
      params: { days: 30 },
    });
  });

  test("preset button requests a server-side day range for the selected account", async () => {
    render(<WhatsAppTemplateCosts />);
    await screen.findByTestId("template-costs-total");

    fireEvent.click(screen.getByRole("button", { name: "7 أيام" }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet.mock.calls[1][1]).toEqual({
      params: { days: 7, sessionId: "account-1" },
    });
  });

  test("custom date inputs submit an explicit range", async () => {
    render(<WhatsAppTemplateCosts />);
    await screen.findByTestId("template-costs-total");

    fireEvent.change(screen.getByTestId("template-costs-start"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByTestId("template-costs-end"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByTestId("template-costs-apply"));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet.mock.calls[1][1]).toEqual({
      params: { startDate: "2026-12-01", endDate: "2026-12-10", sessionId: "account-1" },
    });
  });

  test("filters update the visible rows and summary without another request", async () => {
    mockGet.mockResolvedValue({
      data: makeResponse({
        summary: { totalCost: 1.23, totalDelivered: 20, totalSent: 25, templateCount: 2 },
        templates: [
          ...makeResponse().templates,
          {
            id: "meta-2",
            name: "zero_cost_template",
            localName: "قالب بدون تكلفة",
            language: "ar",
            category: "MARKETING",
            status: "PAUSED",
            sent: 0,
            delivered: 0,
            cost: 0,
            costPerDelivered: null,
          },
        ],
      }),
    });
    render(<WhatsAppTemplateCosts />);
    await screen.findByTestId("template-costs-total");

    expect(screen.getByTestId("template-costs-count")).toHaveTextContent("2 من 2");
    fireEvent.click(screen.getByTestId("template-costs-hide-zero"));

    expect(screen.getByTestId("template-costs-count")).toHaveTextContent("1 من 2");
    expect(screen.queryByText("قالب بدون تكلفة")).not.toBeInTheDocument();
    expect(screen.getByTestId("template-costs-total")).toHaveTextContent("1.23");

    fireEvent.change(screen.getByTestId("template-costs-search"), { target: { value: "غير موجود" } });
    expect(screen.getByTestId("template-costs-count")).toHaveTextContent("0 من 2");
    expect(screen.getByText("لا توجد قوالب مطابقة للفلاتر.")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  test("shows the account selector for multiple WABAs and reloads on account change", async () => {
    mockGet.mockImplementation((_url, config) => Promise.resolve({
      data: makeResponse({
        accounts: [
          { id: "account-1", name: "Swan", phoneNumber: "201000000000", isDefault: true },
          { id: "account-2", name: "Swan Second", phoneNumber: "201000000001", isDefault: false },
        ],
        selectedAccountId: config.params.sessionId || "account-1",
      }),
    }));
    render(<WhatsAppTemplateCosts />);
    await screen.findByTestId("template-costs-total");

    const accountSelect = screen.getByTestId("template-costs-account");
    expect(accountSelect).toBeInTheDocument();
    fireEvent.change(accountSelect, { target: { value: "account-2" } });

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet.mock.calls[1][1]).toEqual({
      params: { sessionId: "account-2", days: 30 },
    });
  });

  test("shows both backend errors and historical-data warnings", async () => {
    mockGet.mockRejectedValueOnce({
      response: { data: { error: "تحليلات القوالب غير مفعّلة لهذا الحساب في Meta." } },
    });
    const { unmount } = render(<WhatsAppTemplateCosts />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "تحليلات القوالب غير مفعّلة لهذا الحساب في Meta.",
    );
    unmount();

    mockGet.mockResolvedValue({ data: makeResponse({ warnings: ["بعض الأيام السابقة غير محفوظة."] }) });
    render(<WhatsAppTemplateCosts />);
    expect(await screen.findByText("بعض الأيام السابقة غير محفوظة.")).toBeInTheDocument();
  });
});
