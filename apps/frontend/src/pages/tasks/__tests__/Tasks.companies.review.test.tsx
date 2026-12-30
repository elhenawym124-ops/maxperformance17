/* @vitest-environment jsdom */
import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { fetchAllCompanyTasksForExport } from "../tasks-page/companyTasks";
import { useTasksPageController } from "../tasks-page/useTasksPageController";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("../../../services/apiClient", () => ({ apiClient: {} }));
vi.mock("../../../hooks/useCurrency", () => ({ useCurrency: () => ({ formatPrice: String }) }));
vi.mock("../../../hooks/useDateFormat", () => ({ useDateFormat: () => ({ formatDate: String }) }));
vi.mock("../../../utils/tokenManager", () => ({ tokenManager: { getAccessToken: () => "t" } }));
const user = { id: "u", role: "OWNER", companyId: "a", companies: [{ id: "a", name: "A", role: "OWNER" }, { id: "b", name: "B", role: "OWNER" }] };
vi.mock("../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user }) }));

const a = { id: "a", name: "A" }, b = { id: "b", name: "B" };
const all = { mine: [a, b], shown: [a, b], openId: "a", scope: "all", setScope: vi.fn(), feed: null } as any;
const one = { ...all, mine: [], shown: [], scope: "" };
const wrapper = ({ children }: { children: React.ReactNode }) => <MemoryRouter initialEntries={["/tasks"]}>{children}</MemoryRouter>;
const calls: Array<{ url: string; method: string; co?: string }> = [];
const total = 30;

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any = {}) => {
    const co = init.headers?.["X-Company-Id"];
    calls.push({ url: String(url), method: init.method || "GET", co });
    if (/tasks\?.*page=/.test(url)) {
      const limit = Number(new URL(url, "http://x").searchParams.get("limit"));
      const data = Array.from({ length: Math.min(limit, total) }, (_, i) => ({ id: `${co ?? "a"}${i}`, companyId: co ?? "a", title: "x", status: "PENDING", priority: "LOW", createdBy: "z", createdAt: new Date(2026, 0, 60 - i).toISOString() }));
      return { ok: true, status: 200, json: async () => ({ success: true, data, pagination: { total, totalPages: 9 } }) };
    }
    return { ok: true, status: 200, json: async () => ({ success: true, data: [] }) };
  }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("tasks ticked on an earlier page still go to their own company", async () => {
  const { result } = renderHook(() => useTasksPageController(false, all), { wrapper });
  await waitFor(() => expect(result.current.safeTasks.length).toBeGreaterThan(1));
  const picked = result.current.safeTasks.find((t: any) => t.companyId === "b")!;
  act(() => result.current.handleSelectTask(picked.id));
  act(() => result.current.setCurrentPage(2));
  await waitFor(() => expect(result.current.safeTasks.some((t: any) => t.id === picked.id)).toBe(false));
  await act(() => result.current.handleBulkStatusChange("in_progress"));
  expect(calls.filter((c) => c.method === "PUT").map((c) => c.co)).toEqual(["b"]);
});

it.each([["one company", one], ["all companies", all]])("an unfinished new task is kept when its window is closed: %s", async (_name, work) => {
  const { result } = renderHook(() => useTasksPageController(false, work), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.openCreateTaskModal());
  act(() => result.current.setNewTask((d: any) => ({ ...d, title: "draft" })));
  act(() => result.current.setShowCreateTaskModal(false));
  act(() => result.current.openCreateTaskModal());
  expect(result.current.newTask.title).toBe("draft");
});

it("one company: the server's companyId adds nothing to links and requests", async () => {
  const { result } = renderHook(() => useTasksPageController(false, one), { wrapper });
  await waitFor(() => expect(result.current.safeTasks.length).toBeGreaterThan(0));
  expect(result.current.safeTasks[0].companyId).toBeUndefined();
  await act(() => result.current.updateTaskStatus(result.current.safeTasks[0].id, "in_progress"));
  expect(calls.every((c) => c.co === undefined)).toBe(true);
});

it("a ready plan is not put in the open company while several are shown", async () => {
  const { result } = renderHook(() => useTasksPageController(false, all), { wrapper });
  await act(() => result.current.handleApplyPresetTemplate({ title: "p", tasks: [] } as any));
  expect(calls.some((c) => c.method === "POST")).toBe(false);
  expect(toast.error).toHaveBeenCalled();
});

it("an export that misses a company fails instead of being short", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: any) => init.headers["X-Company-Id"] === "b"
    ? { ok: false, status: 500, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => ({ success: true, data: [] }) }));
  await expect(fetchAllCompanyTasksForExport({ targets: [a, b], buildPath: () => "tasks", companyTotals: {}, fallbackTotal: 1, sortBy: "createdAt", sortOrder: "desc", token: "t" })).rejects.toThrow();
});
