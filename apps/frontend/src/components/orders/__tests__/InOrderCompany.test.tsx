/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ value: {} as any }));
vi.mock("../../../services/apiClient", () => ({ apiClient: { get } }));
vi.mock("../../../hooks/useAuthSimple", async () => {
  const { createContext, useContext } = await import("react");
  const AuthContext = createContext<any>(undefined);
  const current = () => useContext(AuthContext) ?? session.value;
  return { AuthContext, useAuth: current, useOptionalAuth: current };
});
vi.mock("../../../contexts/CompanyContext", async () => {
  const { createContext } = await import("react");
  return { CompanyContext: createContext(undefined) };
});

import { useCompanyApi } from "../../../services/companyApi";
import { InOrderCompany } from "../InOrderCompany";
import { inOrderCompany, orderKey, orderNumbersByCompany } from "../orderCompany";

const Details = () => {
  const api = useCompanyApi();
  React.useEffect(() => { void api.get("/orders-new/simple/1001"); }, [api]);
  return <p>details</p>;
};
const open = (address: string) =>
  render(<MemoryRouter initialEntries={[address]}><InOrderCompany notFound={<p>no order</p>}><Details /></InOrderCompany></MemoryRouter>);
const asked = () => get.mock.calls.filter(([url]) => url.startsWith("/orders-new")).map(([, config]) => config?._companyId ?? "open");

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: { data: [] } });
  session.value = { isLoading: false, user: { id: "u", companyId: "a", companies: [{ id: "a", name: "سوان" }, { id: "b", name: "فلورا" }] } };
});
afterEach(cleanup);

test("an order of another company is asked from that company only", async () => {
  open("/orders/1001?co=b");
  await waitFor(() => expect(asked()).toEqual(["b"]));
});

test("without a company, or with the open one, nothing changes", async () => {
  open("/orders/1001");
  open("/orders/1001?co=a");
  await waitFor(() => expect(asked()).toEqual(["open", "open"]));
});

test("nothing is asked while the person's companies are not known", () => {
  session.value = { isLoading: true, user: null };
  open("/orders/1001?co=b");
  expect(screen.queryByText("no order")).toBeNull();
  expect(asked()).toEqual([]);
});

test("a company the person is not in shows no order, never the open company's", () => {
  open("/orders/1001?co=z");
  expect(screen.getByText("no order")).toBeInTheDocument();
  expect(asked()).toEqual([]);
});

test("the same number in two companies stays two orders", () => {
  const keys = [{ companyId: "a", orderNumber: "1001" }, { companyId: "b", orderNumber: "1001" }, { orderNumber: "7" }].map(orderKey);
  expect(new Set(keys).size).toBe(3);
  expect([...orderNumbersByCompany(keys)]).toEqual([["a", ["1001"]], ["b", ["1001"]], ["", ["7"]]]);
  expect(inOrderCompany("/orders/1?edit=1", "b")).toBe("/orders/1?edit=1&co=b");
  expect(inOrderCompany("/orders/1", null)).toBe("/orders/1");
});
