/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
vi.mock("../../services/apiClient", () => ({ apiClient: { get, post, put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

import { AuthContext, useAuth } from "../../hooks/useAuthSimple";
import { CompanyContext, useCompany } from "../CompanyContext";
import { companyApi, RecordCompanyProvider, useCompanyApi } from "../RecordCompany";

const user = {
  id: "u1", role: "OWNER", companyId: "a", permissions: ["settings.manage"], canViewFinancials: true, company: { id: "a", name: "سوان" },
  companies: [{ id: "a", name: "سوان", role: "OWNER", activeApps: ["store"] }, { id: "b", name: "فلورا", role: "AGENT", activeApps: ["whatsapp-business"] }],
};
const mounts = vi.fn();
let api: ReturnType<typeof useCompanyApi>;
const Tool: React.FC = () => {
  const { user: seen } = useAuth();
  const { companyId } = useCompany();
  api = useCompanyApi();
  React.useEffect(() => { mounts(); }, []);
  return <p>{[seen?.companyId, companyId, seen?.role, seen?.company?.activeApps?.join() || "-", seen?.permissions?.join() || "-", String(seen?.canViewFinancials)].join(" | ")}</p>;
};
const page = (companyId?: string | null) => (
  <AuthContext.Provider value={{ user } as any}>
    <CompanyContext.Provider value={{ companyId: "a", company: user.company } as any}>
      <RecordCompanyProvider companyId={companyId}><Tool /></RecordCompanyProvider>
    </CompanyContext.Provider>
  </AuthContext.Provider>
);

beforeEach(() => {
  get.mockReset(); post.mockReset(); mounts.mockReset();
  get.mockResolvedValue({ data: { data: [{ id: "a", permissions: ["settings.manage"] }, { id: "b", permissions: ["inbox.view"] }] } });
});
afterEach(cleanup);

test("a tool sees the record's company with the role held there, and nothing of the open one", async () => {
  render(page("b"));
  // Before the permissions arrive it can do less, never more.
  expect(screen.getByText("b | b | AGENT | whatsapp-business | - | false")).toBeTruthy();
  await waitFor(() => screen.getByText("b | b | AGENT | whatsapp-business | inbox.view | false"));
});

test("the open company is left as it is", () => {
  render(page("a"));
  expect(screen.getByText("a | a | OWNER | - | settings.manage | true")).toBeTruthy();
  void api.post("/x", { n: 1 });
  expect(post).toHaveBeenCalledWith("/x", { n: 1 });
  expect(get).not.toHaveBeenCalled();
});

test("opening a record of another company does not rebuild the page, and what was started stays where it was", () => {
  const { rerender } = render(page("b"));
  const started = api;
  rerender(page(null));
  expect(mounts).toHaveBeenCalledTimes(1);
  void started.post("/conversations/1/messages", { text: "x" });
  expect(post).toHaveBeenCalledWith("/conversations/1/messages", { text: "x" }, { _companyId: "b" });
});

test("a company the person is not in changes nothing", () => {
  render(page("stranger"));
  expect(screen.getByText("a | a | OWNER | - | settings.manage | true")).toBeTruthy();
});

test("the client of a company is the same object each time", () => {
  expect(companyApi("b")).toBe(companyApi("b"));
});
