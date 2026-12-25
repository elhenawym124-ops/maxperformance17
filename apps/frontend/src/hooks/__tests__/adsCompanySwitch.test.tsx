/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useAdsCompanyReset } from "../useAdsCompanyReset";
import { useFacebookAdsAccountContext } from "../useFacebookAdsAccountContext";

const names: Record<string, string> = { a: "Alpha", b: "Beta" };
const auth = vi.hoisted(() => ({ companyId: "a", accounts: {} as Record<string, any[]>, count: 2 }));

vi.mock("../useAuthSimple", () => ({
  useAuth: () => ({
    user: {
      companyId: auth.companyId,
      company: { id: auth.companyId, name: names[auth.companyId] },
      companies: ["a", "b"].slice(0, auth.count).map((id) => ({ id, name: names[id] })),
    },
  }),
}));
vi.mock("../../services/facebookAdsService", () => ({
  facebookAdsService: { getAdAccounts: async () => auth.accounts[auth.companyId] },
}));

// One Meta login connected in both companies: each gets both clients' accounts, all marked active.
const shared = [
  { id: "act_1", account_id: "1", name: "Alpha", isActive: true },
  { id: "act_2", account_id: "2", name: "Beta", isActive: true },
];

const opened: string[] = [];
function Page() {
  const { selectedAdAccountId, loading, requestedAdAccountMissing } = useFacebookAdsAccountContext();
  opened.push(`${auth.companyId}:${selectedAdAccountId}`);
  return <p data-testid="page">{loading ? "loading" : `${selectedAdAccountId}${requestedAdAccountMissing ? " missing" : ""}`}</p>;
}
function Shell() {
  const ready = useAdsCompanyReset(auth.companyId);
  const { pathname, search } = useLocation();
  return (
    <>
      <p data-testid="address">{pathname + search}</p>
      {ready && <Page />}
    </>
  );
}
const open = (address: string) => {
  const tree = () => (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[address]}>
      <Shell />
    </MemoryRouter>
  );
  const view = render(tree());
  return (companyId: string) => {
    auth.companyId = companyId;
    act(() => view.rerender(tree()));
  };
};
const shows = (id: string, text: string) => waitFor(() => expect(screen.getByTestId(id).textContent).toBe(text));

beforeEach(() => {
  localStorage.clear();
  opened.length = 0;
  auth.companyId = "a";
  auth.count = 2;
  auth.accounts = { a: shared, b: shared };
});
afterEach(cleanup);

test("after a switch the next company opens its own account, never the one that was open", async () => {
  const switchTo = open("/advertising/facebook-ads?adAccountId=1");
  await shows("page", "1");
  switchTo("b");
  await shows("page", "2");
  await shows("address", "/advertising/facebook-ads?adAccountId=2");
  expect(opened.filter((entry) => entry === "b:1")).toEqual([]);
  switchTo("a");
  await shows("page", "1");
});

test("each company keeps the account chosen in it", async () => {
  localStorage.setItem("facebookAds.selectedAdAccountId:b", "1");
  open("/advertising/facebook-ads")("b");
  await shows("page", "1");
});

test("a campaign page gives way to the ads home of the next company", async () => {
  const switchTo = open("/advertising/facebook-ads/campaigns/77?adAccountId=1");
  await shows("page", "1");
  switchTo("b");
  await shows("address", "/advertising/facebook-ads?adAccountId=2");
});

test("creating pages stay open, without what the previous company left in the address", async () => {
  const switchTo = open("/advertising/facebook-ads/campaigns/create?adAccountId=1&productId=9");
  await shows("page", "1");
  switchTo("b");
  await shows("address", "/advertising/facebook-ads/campaigns/create?adAccountId=2");
});

test("a link to an account is followed when no switch happened", async () => {
  open("/advertising/facebook-ads?adAccountId=2");
  await shows("page", "2");
});

test("the choice saved before is kept for one company, and ignored for someone with several", async () => {
  localStorage.setItem("facebookAds.selectedAdAccountId", "2");
  auth.count = 1;
  open("/advertising/facebook-ads");
  await shows("page", "2");
  cleanup();
  localStorage.clear();
  localStorage.setItem("facebookAds.selectedAdAccountId", "2");
  auth.count = 2;
  open("/advertising/facebook-ads");
  await shows("page", "1");
});

test("other pages keep their address", async () => {
  const switchTo = open("/orders?status=new");
  switchTo("b");
  await waitFor(() => expect(screen.getByTestId("address").textContent).toContain("status=new"));
});
