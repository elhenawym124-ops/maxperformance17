/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("../../../services/apiClient", () => ({ apiClient: {} }));
vi.mock("../../../utils/tokenManager", () => ({ tokenManager: { getAccessToken: () => "t" } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { RecordCompanyContext } from "../../../services/companyApi";
import { useTaskGateModals } from "../components/task-table/useTaskGateModals";

const fetchMock = vi.fn();
const companies = () => fetchMock.mock.calls.map(([, init]) => init.headers["X-Company-Id"] ?? "open");

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => ({ ok: true, json: async () => ({ success: true, data: { id: "f", filePath: "/f" }, fileName: "f", filePath: "/f" }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(cleanup);

test("a delivery with a file goes to the task's company, every step of it", async () => {
  const { result } = renderHook(() => useTaskGateModals({ onReloadTasks: vi.fn() }));
  act(() => result.current.setDeliveryGateTask({ id: "t1", title: "x", companyId: "b" }));
  await act(() => result.current.handleDeliverySubmit({} as any, new File(["1"], "a.png")));
  // upload, link to the task, submit
  expect(companies()).toEqual(["b", "b", "b"]);
});

test("on the page of another company's task the page's company is used", async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => <RecordCompanyContext.Provider value="c">{children}</RecordCompanyContext.Provider>;
  const { result } = renderHook(() => useTaskGateModals({ onReloadTasks: vi.fn() }), { wrapper });
  await act(() => result.current.handleDirectApprove({ id: "t2" } as any));
  expect(companies()).toEqual(["c"]);
});

test("someone in one company names none", async () => {
  const { result } = renderHook(() => useTaskGateModals({ onReloadTasks: vi.fn() }));
  await act(() => result.current.handleDirectApprove({ id: "t3" } as any));
  expect(companies()).toEqual(["open"]);
});
