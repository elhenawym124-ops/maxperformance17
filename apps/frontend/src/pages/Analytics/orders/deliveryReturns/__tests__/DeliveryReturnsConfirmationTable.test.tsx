// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { DeliveryReturnsConfirmationTable } from "../DeliveryReturnsConfirmationTable";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, opts?: string | { defaultValue?: string }) =>
      typeof opts === "string" ? opts : (opts?.defaultValue ?? _key),
  }),
}));

vi.mock("../../../../../hooks/useReportCurrency", () => ({
  useReportCurrency: () => ({
    formatPrice: (n: number) => `${n} EGP`,
  }),
}));

afterEach(() => {
  cleanup();
});

describe("DeliveryReturnsConfirmationTable", () => {
  it("orders rows by fixed key order, hides zero-order rows, and shows — when nothing is finished", () => {
    render(
      <DeliveryReturnsConfirmationTable
        search=""
        rows={[
          {
            key: "UNCONFIRMED",
            totalOrders: 5,
            cancelledBeforeShipping: 1,
            awaitingShipping: 2,
            totalShipped: 2,
            delivered: 0,
            returned: 0,
            inTransit: 2,
            deliveryRate: 0,
            returnRate: 0,
            codCollected: 0,
            lostShipping: 0,
          },
          {
            key: "AI_AGENT",
            totalOrders: 0,
            cancelledBeforeShipping: 0,
            awaitingShipping: 0,
            totalShipped: 0,
            delivered: 0,
            returned: 0,
            inTransit: 0,
            deliveryRate: 0,
            returnRate: 0,
            codCollected: 0,
            lostShipping: 0,
          },
          {
            key: "CUSTOMER_WHATSAPP",
            totalOrders: 10,
            cancelledBeforeShipping: 0,
            awaitingShipping: 0,
            totalShipped: 10,
            delivered: 8,
            returned: 2,
            inTransit: 0,
            deliveryRate: 80,
            returnRate: 20,
            codCollected: 4000,
            lostShipping: 120,
          },
        ]}
        summary={{
          awaitingConfirmation: 7,
          cancelledBeforeConfirmation: 3,
        }}
      />,
    );

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);

    expect(within(rows[0]).getByText("العميل أكد من واتساب")).toBeInTheDocument();
    expect(within(rows[0]).getByText("80%")).toBeInTheDocument();
    expect(within(rows[0]).getByText("20%")).toBeInTheDocument();
    expect(within(rows[0]).getByText("4000 EGP")).toBeInTheDocument();
    expect(within(rows[0]).getByText("120 EGP")).toBeInTheDocument();

    expect(within(rows[1]).getByText("بدون تأكيد")).toBeInTheDocument();
    expect(within(rows[1]).getAllByText("—")).toHaveLength(2);
    expect(within(rows[1]).queryByText("0%")).not.toBeInTheDocument();

    expect(screen.queryByText("وكيل الذكاء الاصطناعي")).not.toBeInTheDocument();
    expect(screen.getByText(/لسه ما اتأكدش/)).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText(/اتلغى قبل التأكيد/)).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("handles missing summary gracefully", () => {
    render(<DeliveryReturnsConfirmationTable rows={[]} search="" />);
    expect(screen.getByText(/لسه ما اتأكدش/)).toBeInTheDocument();
    expect(screen.getByText(/اتلغى قبل التأكيد/)).toBeInTheDocument();
    expect(screen.getAllByText("0")).toHaveLength(2);
  });
});
