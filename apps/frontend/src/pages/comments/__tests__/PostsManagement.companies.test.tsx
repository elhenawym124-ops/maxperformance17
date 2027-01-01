/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = vi.hoisted(() => ({ companies: [] as Array<{ id: string; name: string }> }));
const calls = vi.hoisted(() => [] as Array<{ method: string; url: string; company?: string }>);
const answer = vi.hoisted(() => ({ of: (_company: string | undefined, _url: string): any => ({}) }));
vi.mock("../../../hooks/useAuthSimple", async () => {
  const { createContext } = await import("react");
  return { AuthContext: createContext(undefined), useOptionalAuth: () => undefined, useAuth: () => ({ user: { companyId: "a", company: { id: "a", name: "سوان" }, companies: auth.companies } }) };
});
vi.mock("../../../services/apiClient", () => {
  const send = (method: string) => async (url: string, second?: any, third?: any) => {
    const config = method === "get" || method === "delete" ? second : third;
    calls.push({ method, url, company: config?._companyId });
    const data = answer.of(config?._companyId, url);
    if (data instanceof Error) throw data;
    return { data };
  };
  return { apiClient: { get: send("get"), post: send("post"), put: send("put"), patch: send("patch"), delete: send("delete") } };
});
// The real one hands out the same function until the language changes.
const i18n = vi.hoisted(() => ({ t: (key: string, options?: any) => (options?.names ? `${key} ${options.names}` : key), i18n: { language: "ar" } }));
vi.mock("react-i18next", () => ({ useTranslation: () => i18n }));
vi.mock("../../../hooks/useSocket", () => ({
  useSocket: () => ({ socket: null, isConnected: false, on: () => {}, off: () => {} }),
}));

import PostsManagement from "../PostsManagement";

const page = (pageId: string, pageName: string) => ({ pageId, pageName, totalPosts: 1, pendingComments: 1, totalComments: 2 });
const show = () => render(<MemoryRouter><PostsManagement /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  calls.length = 0;
  auth.companies = [{ id: "a", name: "سوان" }, { id: "b", name: "فلورا" }];
  answer.of = (company, url) => {
    if (url.endsWith("facebook-pages")) return { data: [company === "b" ? page("p2", "صفحة فلورا") : page("p1", "صفحة سوان")] };
    if (url.includes("p2")) return { data: [{ postId: "post2", message: "بوست فلورا", pendingComments: 1, totalComments: 1 }] };
    return { data: [] };
  };
});
afterEach(cleanup);

test("lists the pages of every company, and works on a page in its own company", async () => {
  show();
  fireEvent.click((await screen.findAllByText("صفحة فلورا"))[0]);
  expect(await screen.findByText("بوست فلورا")).toBeTruthy();
  const aboutFlora = calls.filter(({ url }) => url.includes("p2"));
  expect(aboutFlora.length).toBeGreaterThan(0);
  expect(aboutFlora.every(({ company }) => company === "b")).toBe(true);
  expect(calls.filter(({ url }) => url.includes("p1")).every(({ company }) => company === "a")).toBe(true);
  expect([...document.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toContain("/posts/post2/comments?co=b");
});

test("one company picked shows its pages only", async () => {
  show();
  await screen.findAllByText("صفحة سوان");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "b" } });
  await waitFor(() => expect(screen.queryByText("صفحة سوان")).toBeNull());
  expect(screen.getAllByText("صفحة فلورا").length).toBeGreaterThan(0);
});

test("a company that could not be read is named, the others stay", async () => {
  const normal = answer.of;
  answer.of = (company, url) => (company === "b" && url.endsWith("facebook-pages") ? new Error("down") : normal(company, url));
  show();
  expect(await screen.findByText(/companiesMissing فلورا/)).toBeTruthy();
  expect(screen.getAllByText("صفحة سوان").length).toBeGreaterThan(0);
});

test("someone in one company asks as before and sees no company", async () => {
  auth.companies = [{ id: "a", name: "سوان" }];
  show();
  await screen.findAllByText("صفحة سوان");
  expect(calls.every(({ company }) => company === undefined)).toBe(true);
  expect(screen.queryByRole("combobox")).toBeNull();
});
