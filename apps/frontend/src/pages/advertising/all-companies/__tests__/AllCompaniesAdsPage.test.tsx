/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AllCompaniesAdsPage from "../AllCompaniesAdsPage";
import { attentionOf, isQuiet, toRows, type AdsAccount } from "../adsAccounts";

const auth = vi.hoisted(() => ({ companies: [] as Array<{ id: string; name: string }> }));
const get = vi.hoisted(() => vi.fn());
vi.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { companyId: "a", company: { id: "a", name: "Alpha" }, companies: auth.companies } }),
}));
vi.mock("../../../../services/apiClient", () => ({ apiClient: { get } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "ar" } }) }));

const a = { id: "a", name: "Alpha" };
const b = { id: "b", name: "Beta" };
const c = { id: "c", name: "Gamma" };
const performance = (spend: number, extra = {}) => ({ spend, purchases: 0, purchaseValue: 0, roas: 0, primaryResult: 0, primaryResultType: "CLICK", costPerResult: 0, ...extra }) as any;
const account = (accountId: string, extra: Partial<AdsAccount> = {}): AdsAccount => ({
  accountId, name: `Account ${accountId}`, currency: "EGP", isActive: true, failed: false, isUsable: true, performance: performance(100), activeCampaigns: 2, campaignsWithIssues: [], capLeft: null, prepaid: null, ...extra,
});
const failed = (accountId: string): AdsAccount => ({ accountId, name: `Account ${accountId}`, currency: "EGP", isActive: true, failed: true });

beforeEach(() => {
  auth.companies = [a, b, c];
  get.mockReset();
});
afterEach(cleanup);

test("what stops the ads now comes first, then what may, then the highest spend", () => {
  const rows = toRows(
    [{ company: a, accounts: [
      account("small", { performance: performance(10) }),
      account("big", { performance: performance(900) }),
      account("idle", { performance: performance(0) }),
      failed("failed"),
      account("low", { capLeft: 80 }),
      account("issues", { campaignsWithIssues: ["X"] }),
      account("reached", { capLeft: 0 }),
      account("disabled", { isUsable: false }),
    ] }],
    "today",
  );
  expect(rows.map((row) => row.accountId)).toEqual(["disabled", "reached", "issues", "low", "failed", "idle", "big", "small"]);
});

test("a cap is low when it lasts less than a day at the pace of the period", () => {
  const week = account("1", { performance: performance(700), capLeft: 150 });
  expect(attentionOf(week, "last_7d")).toBeNull();
  expect(attentionOf(week, "today")).toBe("capLow");
  expect(attentionOf({ ...week, capLeft: 100 }, "last_7d")).toBe("capLow");
});

test("an account is quiet only when nothing runs, nothing was spent and nothing is wrong", () => {
  const still = { activeCampaigns: 0, performance: performance(0) };
  expect(isQuiet(account("1", still), "today")).toBe(true);
  expect(isQuiet(account("1", { ...still, performance: performance(5) }), "today")).toBe(false);
  expect(isQuiet(account("1", { ...still, isUsable: false }), "today")).toBe(false);
  expect(isQuiet(failed("1"), "today")).toBe(false);
});

test("an account connected in two companies is shown once, under the one that uses it", () => {
  const rows = toRows([
    { company: a, accounts: [account("1", { isActive: false }), failed("2")] },
    { company: b, accounts: [account("1"), account("2")] },
  ], "today");
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row.companies.map(({ id }) => id))).toEqual([["b", "a"], ["b", "a"]]);
  expect(rows.every((row) => !row.failed)).toBe(true);
});

const answer = (accounts: AdsAccount[]) => ({ data: { data: { connected: accounts.length > 0, accounts } } });
const show = (address = "/advertising/all-companies") =>
  render(<MemoryRouter initialEntries={[address]}><AllCompaniesAdsPage /></MemoryRouter>);

test("asks each company on its own, and a row opens the ads of its company on that account", async () => {
  get.mockImplementation(async (_url, { _companyId }) => answer(_companyId === "c" ? [] : [account(`${_companyId}1`)]));
  show();
  const row = (await screen.findByText("Account b1")).closest("a")!;
  expect(row.getAttribute("href")).toBe("/advertising/facebook-ads?adAccountId=b1&switchCompany=b");
  expect(within(row).getByText("Beta")).toBeTruthy();
  expect(get.mock.calls.map(([url, config]) => [url, config._companyId, config.params.period])).toEqual(
    ["a", "b", "c"].map((id) => ["/facebook-ads/overview", id, "today"]),
  );
  expect(screen.getByText("من غير حسابات إعلانية:").parentElement!.textContent).toContain("Gamma");
});

test("names the companies that failed, says nothing of those that refuse, and keeps the others", async () => {
  get.mockImplementation(async (_url, { _companyId }) => {
    if (_companyId === "a") return answer([account("a1")]);
    throw { response: { status: _companyId === "b" ? 500 : 403 } };
  });
  show();
  await screen.findByText("Account a1");
  expect(screen.getByText("تعذر التحميل من:").parentElement!.textContent).toContain("Beta");
  expect(document.body.textContent).not.toContain("Gamma");
});

test("an account Meta did not answer for shows no figures", async () => {
  auth.companies = [];
  get.mockResolvedValue(answer([failed("1")]));
  show();
  const row = (await screen.findByText("تعذرت القراءة من Meta")).closest("a")!;
  expect(row.textContent).not.toMatch(/0|—/);
  expect(get.mock.calls[0]![1]).not.toHaveProperty("_companyId");
});

test("shows results, what is left and quiet accounts apart", async () => {
  auth.companies = [];
  get.mockResolvedValue(answer([
    account("1", { performance: performance(150, { purchases: 5, purchaseValue: 750, roas: 5, primaryResult: 5, primaryResultType: "PURCHASE", costPerResult: 30 }), capLeft: 800 }),
    account("2", { prepaid: "الرصيد المتاح (350 ج.م)" }),
    account("3", { activeCampaigns: 0, performance: performance(0) }),
  ]));
  show();
  const row = (await screen.findByText("Account 1")).closest("a")!;
  for (const text of ["150", "30", "5x", "800"]) expect(within(row).getAllByText(text).length).toBeGreaterThan(0);
  expect(screen.getByText("350 ج.م").parentElement!.textContent).toContain("رصيد مدفوع مقدماً");
  expect(screen.queryByText("Account 3")).toBeNull();
  fireEvent.click(screen.getByText("حسابات من غير حملات شغالة (1)"));
  expect(screen.getByText("Account 3")).toBeTruthy();
});

test("changing the period asks again, and refresh skips the kept answer", async () => {
  auth.companies = [];
  get.mockResolvedValue(answer([account("1")]));
  show("/advertising/all-companies?period=nonsense");
  await screen.findByText("Account 1");
  expect(get.mock.calls[0]![1].params).toEqual({ period: "today" });
  fireEvent.click(screen.getByText("أمس"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(get.mock.calls[1]![1].params).toEqual({ period: "yesterday" });
  await waitFor(() => expect((screen.getByLabelText("تحديث") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByLabelText("تحديث"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
  expect(get.mock.calls[2]![1].params).toEqual({ period: "yesterday", refresh: true });
});
