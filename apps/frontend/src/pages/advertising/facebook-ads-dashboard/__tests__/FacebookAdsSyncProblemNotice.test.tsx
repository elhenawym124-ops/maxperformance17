import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import FacebookAdsSyncProblemNotice from "../FacebookAdsSyncProblemNotice";

afterEach(cleanup);
const onSync = vi.fn();
const show = (problem: any, extra = {}) =>
  render(
    <MemoryRouter>
      <FacebookAdsSyncProblemNotice problem={problem} isEn={false} syncing={false} onSync={onSync} {...extra} />
    </MemoryRouter>,
  );

it("shows nothing for an account that syncs", () => {
  show(null);
  expect(screen.queryByRole("status")).toBeNull();
});

it.each(["LOGIN_EXPIRED", "NO_PERMISSION", "NOT_CONNECTED", "ACCOUNT_NOT_REACHED"])("%s leads to the connection page", (reason) => {
  show({ reason, at: "", message: "raw text" });
  expect(screen.getByRole("link", { name: "ربط فيسبوك" }).getAttribute("href")).toBe("/advertising/facebook-ads/connection");
  expect(screen.queryByText("raw text")).toBeNull();
});

it("offers another sync when Facebook did not answer", () => {
  show({ reason: "BUSY", at: "" });
  fireEvent.click(screen.getByRole("button", { name: "مزامنة" }));
  expect(onSync).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("link")).toBeNull();
});

it("shows Facebook's own words for a reason it does not know", () => {
  show({ reason: "SOMETHING_NEW", at: "" });
  expect(screen.getByText("لم تكتمل آخر مزامنة لهذا الحساب.")).toBeTruthy();
  cleanup();
  show({ reason: "OTHER", at: "", message: "Unsupported get request" });
  expect(screen.getByText("Unsupported get request")).toBeTruthy();
});
