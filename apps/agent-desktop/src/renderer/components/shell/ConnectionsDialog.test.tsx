import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ConnectionsDialog } from "./ConnectionsDialog";

it("links Gmail with one button that opens the browser", async () => {
  const openExternal = vi.fn();
  Object.assign(window, {
    electronAPI: { os: { openExternal }, control: { listConnections: async () => ({ success: true, connections: [] }) } },
  });
  render(<ConnectionsDialog open serverUrl="https://maxp.online/" onClose={() => {}} />);
  await userEvent.selectOptions(screen.getByRole("combobox"), "email_smtp");
  expect(screen.queryByLabelText("كلمة مرور الإيميل")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "ربط Gmail" }));
  expect(openExternal).toHaveBeenCalledWith("https://maxp.online/connect/gmail");
});

it("links another mail server with its email and password, and shows the email only", async () => {
  const saveConnection = vi.fn(async () => ({
    success: true,
    connection: {
      id: "c1",
      provider: "email_smtp",
      label: "Shop",
      config: { host: "mail.example.com", user: "shop@example.com", passEncrypted: "••••••" },
    },
  }));
  Object.assign(window, {
    electronAPI: { control: { listConnections: async () => ({ success: true, connections: [] }), saveConnection } },
  });
  render(<ConnectionsDialog open serverUrl="https://maxp.online" onClose={() => {}} />);

  await userEvent.selectOptions(screen.getByRole("combobox"), "email_smtp");
  await userEvent.click(screen.getByRole("button", { name: "إيميل غير Gmail" }));
  await userEvent.type(screen.getByLabelText("خادم SMTP"), "mail.example.com");
  await userEvent.click(screen.getByRole("button", { name: "ربط" }));
  expect(saveConnection).not.toHaveBeenCalled();

  await userEvent.type(screen.getByLabelText("إيميل الشركة"), "shop@example.com");
  const password = screen.getByLabelText("كلمة مرور الإيميل");
  expect(password).toHaveAttribute("type", "password");
  await userEvent.type(password, "abcd efgh");
  await userEvent.click(screen.getByRole("button", { name: "ربط" }));

  expect(saveConnection).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "email_smtp",
      config: { host: "mail.example.com", user: "shop@example.com", pass: "abcd efgh" },
    }),
  );
  expect(await screen.findByText("shop@example.com")).toBeInTheDocument();
  expect(screen.queryByLabelText("كلمة مرور الإيميل")).toHaveValue("");
});
