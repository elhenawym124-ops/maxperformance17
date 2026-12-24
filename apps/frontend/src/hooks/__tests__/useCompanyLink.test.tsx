// @vitest-environment jsdom
import React from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("../useAuthSimple", () => ({ useAuth: () => auth.current }));
const token = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("../../utils/tokenManager", () => ({ tokenManager: { getAccessToken: () => token.current } }));

import { useCompanyLink } from "../useCompanyLink";

const switchCompany = vi.fn();
const tokenOf = (companyId: string) => `h.${btoa(JSON.stringify({ companyId }))}.s`;
const App = () => {
  const { pathname, search } = useLocation();
  return useCompanyLink() ? <p>loading</p> : <p>{pathname + search}</p>;
};
const open = (url: string) => render(<MemoryRouter initialEntries={[url]}><App /></MemoryRouter>);

beforeEach(() => {
  switchCompany.mockReset();
  token.current = tokenOf("a");
  auth.current = { isAuthenticated: true, switchCompany, user: { companyId: "a", companies: [{ id: "b", name: "فلورا" }] } };
});
afterEach(cleanup);

it("opens the page only once the app is in the company of the link", async () => {
  let arrive = (_moved: boolean) => {};
  switchCompany.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  open("/whatsapp-inbox?conversationId=7&switchCompany=b");
  expect(screen.getByText("loading")).toBeTruthy();
  await act(async () => arrive(true));
  expect(await screen.findByText("/whatsapp-inbox?conversationId=7")).toBeTruthy();
  expect(switchCompany).toHaveBeenCalledTimes(1);
});

it("never opens the page in another company when the move is refused", async () => {
  switchCompany.mockResolvedValue(false);
  open("/orders/12?switchCompany=stranger");
  expect(await screen.findByText("/")).toBeTruthy();
  expect(switchCompany).toHaveBeenCalledTimes(1);
});

it("goes straight to the page when that company is already open", async () => {
  open("/orders/12?switchCompany=a");
  await waitFor(() => expect(screen.getByText("/orders/12")).toBeTruthy());
  expect(switchCompany).not.toHaveBeenCalled();
});

it("moves when only the saved user, written by another tab, is in that company", async () => {
  token.current = tokenOf("b");
  switchCompany.mockResolvedValue(true);
  open("/orders/12?switchCompany=a");
  expect(await screen.findByText("/orders/12")).toBeTruthy();
  expect(switchCompany).toHaveBeenCalledWith("a");
});

it("asks once even though the refusal re-renders the app before the page changes", async () => {
  const user = auth.current.user;
  const Page = () => {
    // As in the auth provider: every render hands out a new function, and a refusal renders again.
    const [, setSwitching] = React.useState(false);
    auth.current = {
      isAuthenticated: true,
      user,
      switchCompany: async (id: string) => {
        setSwitching(true);
        await switchCompany(id);
        setSwitching(false);
        return false;
      },
    };
    return <App />;
  };
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={["/orders/12?switchCompany=stranger"]}>
      <Page />
    </MemoryRouter>,
  );
  expect(await screen.findByText("/")).toBeTruthy();
  expect(switchCompany).toHaveBeenCalledTimes(1);
});

it("leaves the address alone for a visitor who is not signed in", () => {
  auth.current = { isAuthenticated: false, switchCompany, user: null };
  open("/auth/login?switchCompany=b");
  expect(screen.getByText("/auth/login?switchCompany=b")).toBeTruthy();
});
