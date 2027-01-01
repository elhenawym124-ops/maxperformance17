import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExitsMonthlyCancels } from "../components/ExitsMonthlyCancels";
import { fetchMonthlyCancels } from "../preparationExitsApi";

jest.mock("../preparationExitsApi", () => ({ fetchMonthlyCancels: jest.fn() }));

const none = { asked: 0, changed: 0, postponed: 0, kept: 0, cancelled: 0, reasons: [] };
const show = (data: unknown) => {
  (fetchMonthlyCancels as jest.Mock).mockResolvedValue(data);
  const t = ((key: string, o?: { month: string }) => (o ? `${key}:${o.month}` : key)) as any;
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ExitsMonthlyCancels t={t} lang="ar" companyId="c1" month="2027-01" />
    </QueryClientProvider>,
  );
};

describe("ExitsMonthlyCancels", () => {
  it("shows the month, the parts that are not zero, and why", async () => {
    show({
      month: "2027-01",
      preparation: {
        total: 5, stopped: 4, rejected: 1, waiting: 0, shippedAnyway: 0,
        reasons: [{ label: "الطرد اتسلّم لشركة الشحن", count: 1 }],
      },
      whatsapp: none,
    });
    await waitFor(() => screen.getByText("preparationExits.monthly.inPreparation:يناير"));
    expect(screen.getByText("preparationExits.monthly.stopped")).toBeTruthy();
    expect(screen.getByText("الطرد اتسلّم لشركة الشحن")).toBeTruthy();
    expect(screen.queryByText("preparationExits.monthly.waiting")).toBeNull();
    expect(screen.queryByText(/monthly\.whatsapp/)).toBeNull();
  });

  it("takes no room in a month without cancels", async () => {
    const { container } = show({
      month: "2027-01",
      preparation: { total: 0, stopped: 0, rejected: 0, waiting: 0, shippedAnyway: 0, reasons: [] },
      whatsapp: none,
    });
    await waitFor(() => expect(fetchMonthlyCancels).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
