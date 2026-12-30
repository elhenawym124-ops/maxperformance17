/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("../../../services/apiClient", () => ({ apiClient: { get, post: vi.fn(async () => ({ data: {} })), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock("../../useAuthSimple", async () => {
  const { createContext } = await import("react");
  return { AuthContext: createContext(undefined), useAuth: () => ({ user: { id: "u", companyId: "a" } }), useOptionalAuth: () => undefined };
});
vi.mock("../../../contexts/CompanyContext", async () => {
  const { createContext } = await import("react");
  return { CompanyContext: createContext(undefined), useCompany: () => ({ companyId: "a" }) };
});

import { useInboxConversations } from "../useInboxConversations";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 30, 12, 0) - minute * 60_000).toISOString();
const chat = (id: string, minute: number) => ({ id, customerId: `c-${id}`, customerName: id, lastMessage: "x", lastMessageTime: at(minute), status: "active" });
/** Company a is busy, its first page ends at minute 2; b is quiet, its chats are older. */
const PAGES: Record<string, object[][]> = {
  a: [[chat("a1", 1), chat("a2", 2)], [chat("a3", 30)]],
  b: [[chat("b1", 10), chat("b2", 20)]],
};
const companies = [{ id: "a", name: "سوان" }, { id: "b", name: "فلورا" }];

beforeEach(() => {
  localStorage.clear();
  get.mockReset().mockImplementation(async (_url: string, config: any) => {
    const pages = PAGES[config._companyId];
    const page = config.params.page;
    return { data: { data: pages[page - 1], pagination: { hasNextPage: page < pages.length }, counts: { total: 1, unreplied: 1 } } };
  });
});
afterEach(cleanup);

test("a chat that waited for another company's next page is there when its turn comes", async () => {
  const { result } = renderHook(() => useInboxConversations(companies, "a"));
  await act(async () => { await result.current.loadConversations(1, false, "all"); });
  // b's chats are older than what is still to come from a, so they are not shown out of order.
  await waitFor(() => expect(result.current.conversations.map(({ id }) => id)).toEqual(["a1", "a2"]));
  await act(async () => { await result.current.loadMoreConversations(); });
  await waitFor(() => expect(result.current.conversations.map(({ id }) => id)).toEqual(["a1", "a2", "b1", "b2", "a3"]));
  expect(result.current.hasMoreConversations).toBe(false);
  expect(result.current.conversations.find(({ id }) => id === "b1")).toMatchObject({ companyId: "b", companyName: "فلورا" });
});
