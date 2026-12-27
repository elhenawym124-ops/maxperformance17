/** @vitest-environment jsdom */
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import CampaignsListSection from "../../../components/advertising/dashboard/CampaignsListSection";
import { CampaignProfitRow } from "../campaign-details/CampaignProfitRow";
import MissingCampaignsNotice from "../facebook-ads-dashboard/MissingCampaignsNotice";
import { useFacebookAdsDashboardData } from "../facebook-ads-dashboard/useFacebookAdsDashboardData";
import { facebookAdsService } from "../../../services/facebookAdsService";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "ar" }, t: (key: string) => key }) }));
afterEach(cleanup);

const campaign = (id: string, name: string) => ({ id, name, objective: "OUTCOME_SALES", status: "ACTIVE", effectiveStatus: "ACTIVE", facebookCampaignId: `fb-${id}`, budgetAmount: 100, budgetType: "DAILY" });
const orders = (campaignId: string, extra = {}) => ({
  campaignId, facebookCampaignId: `fb-${campaignId}`, placed: 10, delivered: 6, inTransit: 0, cancelled: 3, returned: 1,
  deliveredMargin: 1500, expectedMargin: 1500, isCostEstimated: false, ...extra,
});
const report = (campaigns: unknown[], extra = {}) => ({ currency: "EGP", deliveryRate: 0.72, campaigns, ...extra }) as any;
const performance = { spend: 600, purchases: 10, purchaseValue: 5000, roas: 8.3, impressions: 5000, clicks: 200, ctr: 4 };
const filters = { searchTerm: "", statusFilter: "ALL", objectiveFilter: "ALL", sourceFilter: "ALL", sortBy: "profit", datePreset: "last_30d" } as any;

const renderList = (campaignProfit: any) =>
  render(
    <MemoryRouter>
      <CampaignsListSection
        campaigns={[campaign("low", "خسرانة"), campaign("none", "من غير أوردرات"), campaign("top", "كسبانة")] as any}
        performanceSummary={{ campaigns: ["low", "none", "top"].map((id) => ({ id, performance })) } as any}
        campaignProfit={campaignProfit}
        selectedCurrency="EGP" selectedAdAccountId="1" selectedDateLabel="" filters={filters} defaultFilters={filters} updateFilters={() => {}}
      />
    </MemoryRouter>,
  );

it("lists each campaign's profit after delivery, best first", () => {
  renderList(report([orders("low", { deliveredMargin: 200, expectedMargin: 500, inTransit: 3 }), orders("top", { isCostEstimated: true })]));
  const [top, low, none] = screen.getAllByRole("article");
  expect(within(top).getAllByText(/≈ 900\.00/)[0]).toHaveClass("text-success");
  expect(within(top).getAllByText("اتسلّم 6 من 10").length).toBeGreaterThan(0);
  expect(within(low).getAllByText(/-400\.00/)[0]).toHaveClass("text-destructive");
  expect(within(low).getAllByText(/المتوقع \u200E-100/).length).toBeGreaterThan(0);
  expect(within(none).queryByText(/اتسلّم/)).toBeNull();
  // Meta's ROAS alone would advise scaling all three.
  expect(within(top).getAllByText("مرشح للتوسيع").length).toBeGreaterThan(0);
  expect(within(low).getAllByText("خسارة بعد التسليم").length).toBeGreaterThan(0);
  expect(within(low).queryByText("مرشح للتوسيع")).toBeNull();
});

it("shows no profit column when no order is tied to a campaign", () => {
  renderList(report([]));
  expect(screen.queryByText("الربح بعد التسليم")).toBeNull();
});

it("tells how many orders came from campaigns that are not here, and where to link their account", () => {
  const notice = (missing: any) =>
    render(<MemoryRouter><MissingCampaignsNotice missing={missing} isEn={false} /></MemoryRouter>);
  notice({ orders: 2338, campaigns: 9 });
  expect(screen.getByRole("status")).toHaveTextContent("مش موجودة في الحسابات المربوطة: 2,338 · عدد الحملات: 9");
  expect(screen.getByRole("link", { name: "ربط حساب" })).toHaveAttribute("href", "/advertising/facebook-ads/connection");
  cleanup();
  notice({ orders: 0, campaigns: 0 });
  notice(undefined);
  expect(screen.queryByRole("status")).toBeNull();
});

it("asks about the missing campaigns even when the company has no ad account linked", async () => {
  const profit = vi.spyOn(facebookAdsService, "getCampaignProfit").mockResolvedValue(report([], { missing: { orders: 40, campaigns: 1 } }));
  const dateRange = { startDate: "2026-12-01", endDate: "2026-12-27" };
  const { result } = renderHook(() =>
    useFacebookAdsDashboardData({ activeAdAccountId: "", selectedAdAccountId: "", contextLoading: false, requiresAdAccountSelection: true, isEn: false, dateRange }),
  );
  await waitFor(() => expect(result.current.campaignProfit?.missing.orders).toBe(40));
  expect(profit.mock.calls).toEqual([[dateRange]]);
  expect(result.current.loading).toBe(false);
  profit.mockRestore();
});

const renderRow = (profitReport: any, data = performance) =>
  render(<CampaignProfitRow campaign={campaign("top", "x") as any} insights={{ data } as any} report={profitReport} campaignCurrency="EGP" isEn />);

it("breaks the campaign's orders down on its own page", () => {
  renderRow(report([orders("top", { inTransit: 2, expectedMargin: 1900, isCostEstimated: true })]));
  expect(screen.getByText("Profit from delivered orders (estimated)").parentElement).toHaveTextContent("EGP 900.00");
  expect(screen.getByText(/Expected/)).toHaveTextContent("1,300.00");
  expect(screen.getByText("6 of 10")).toBeInTheDocument();
  expect(screen.getByText("Cost per delivered order").parentElement).toHaveTextContent("100.00");
  expect(screen.getByText("Store delivery 72%")).toBeInTheDocument();
});

it("says so when most of the sales are not tied to the campaign, or none are", () => {
  renderRow(report([orders("top")]), { ...performance, purchases: 50 });
  expect(screen.getByText("Profit from delivered orders").parentElement).toHaveTextContent("—");
  expect(screen.getByText("Sales tied 10 of 50")).toBeInTheDocument();
  cleanup();
  renderRow(report([]));
  expect(screen.getByText("No orders are tied to this campaign")).toBeInTheDocument();
});
