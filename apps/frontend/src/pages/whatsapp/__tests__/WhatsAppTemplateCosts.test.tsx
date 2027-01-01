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

const response = {
  success: true,
  range: { startDate: "2026-12-01", endDate: "2026-12-30", days: 30 },
  currency: "USD",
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
};

function rangeDays(params: { startDate: string; endDate: string }) {
  return (
    Math.floor(
      (Date.parse(`${params.endDate}T00:00:00.000Z`) - Date.parse(`${params.startDate}T00:00:00.000Z`)) / 86400000,
    ) + 1
  );
}

describe("WhatsAppTemplateCosts", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: response });
  });

  test("loads costs for the default 30-day range and renders the Meta template cost", async () => {
    render(<WhatsAppTemplateCosts />);

    expect(await screen.findByTestId("template-costs-total")).toHaveTextContent("1.23");
    expect(screen.getByTestId("template-costs-total")).toHaveTextContent("USD");
    expect(screen.getByTestId("template-costs-table")).toHaveTextContent("تحديث الطلب");
    expect(
      within(screen.getByTestId("template-costs-table")).getByText("20"),
    ).toBeInTheDocument();

    expect(mockGet).toHaveBeenCalledWith("/whatsapp-notifications/template-costs", {
      params: {
        startDate: expect.any(String),
        endDate: expect.any(String),
      },
    });
    expect(rangeDays(mockGet.mock.calls[0][1].params)).toBe(30);
  });

  test("preset button requests exactly seven days", async () => {
    render(<WhatsAppTemplateCosts />);
    await screen.findByTestId("template-costs-total");

    fireEvent.click(screen.getByRole("button", { name: "7 أيام" }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(rangeDays(mockGet.mock.calls[1][1].params)).toBe(7);
  });

  test("shows the backend error message instead of an empty table", async () => {
    mockGet.mockRejectedValue({
      response: { data: { error: "تحليلات القوالب غير مفعّلة لهذا الحساب في Meta." } },
    });
    render(<WhatsAppTemplateCosts />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "تحليلات القوالب غير مفعّلة لهذا الحساب في Meta.",
    );
    expect(screen.queryByTestId("template-costs-table")).not.toBeInTheDocument();
  });
});
