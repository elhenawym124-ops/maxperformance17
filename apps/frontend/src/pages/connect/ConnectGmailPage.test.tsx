// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ConnectGmailPage from "./ConnectGmailPage";

afterEach(cleanup);

const open = (answer: object) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, connections: [], ...answer }) }));
  render(<MemoryRouter><ConnectGmailPage /></MemoryRouter>);
};

it("offers the button to a company that may link", async () => {
  open({ gmailAvailable: true });
  expect(await screen.findByRole("button", { name: "ربط Gmail" })).toBeTruthy();
});

it("says so, without a button, while linking is closed", async () => {
  open({ gmailAvailable: false });
  expect(await screen.findByText("ربط Gmail لسه مش متاح.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("still lets a linked company disconnect while linking is closed", async () => {
  open({ gmailAvailable: false, connections: [{ id: "1", provider: "email_smtp", config: { user: "a@example.com" } }] });
  expect(await screen.findByRole("button", { name: "فصل الإيميل" })).toBeTruthy();
});
