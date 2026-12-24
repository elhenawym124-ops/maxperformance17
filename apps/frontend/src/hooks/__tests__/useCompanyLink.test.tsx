// @vitest-environment jsdom
import React from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("../useAuthSimple", () => ({ useAuth: () => auth.current }));

import { useCompanyLink } from "../useCompanyLink";

const switchCompany = vi.fn();
const App = () => {
  const { pathname, search } = useLocation();
  return useCompanyLink() ? <p>loading</p> : <p>{pathname + search}</p>;
};
const open = (url: string) => render(<MemoryRouter initialEntries={[url]}><App /></MemoryRouter>);

beforeEach(() => {
  switchCompany.mockReset();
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
});

it("goes straight to the page when that company is already open", async () => {
  open("/orders/12?switchCompany=a");
  await waitFor(() => expect(screen.getByText("/orders/12")).toBeTruthy());
  expect(switchCompany).not.toHaveBeenCalled();
});

it("leaves the address alone for a visitor who is not signed in", () => {
  auth.current = { isAuthenticated: false, switchCompany, user: null };
  open("/auth/login?switchCompany=b");
  expect(screen.getByText("/auth/login?switchCompany=b")).toBeTruthy();
});
